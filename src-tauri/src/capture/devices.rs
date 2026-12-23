use std::io::{self, Read};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use cpal::traits::HostTrait;

use crate::commands::DeviceInfo;
use crate::error::{AppError, AppResult};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const DEVICE_PROBE_TIMEOUT: Duration = Duration::from_secs(8);

pub fn output_with_timeout(cmd: &mut Command, timeout: Duration) -> io::Result<Output> {
    fn drain(pipe: Option<impl Read + Send + 'static>) -> thread::JoinHandle<Vec<u8>> {
        thread::spawn(move || {
            let mut bytes = Vec::new();
            if let Some(mut pipe) = pipe {
                let _ = pipe.read_to_end(&mut bytes);
            }
            bytes
        })
    }

    let mut child = cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let stdout = drain(child.stdout.take());
    let stderr = drain(child.stderr.take());
    let deadline = Instant::now() + timeout;
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "the camera or microphone driver did not respond",
            ));
        }
        thread::sleep(Duration::from_millis(20));
    };
    Ok(Output {
        status,
        stdout: stdout.join().unwrap_or_default(),
        stderr: stderr.join().unwrap_or_default(),
    })
}

#[derive(Debug, Clone, PartialEq)]
pub struct VideoMode {
    pub width: u32,
    pub height: u32,
    pub min_fps: f64,
    pub max_fps: f64,
}

pub fn sidecar_candidates(exe_dir: &Path, base_name: &str) -> Vec<PathBuf> {
    let target_name = format!("{base_name}-x86_64-pc-windows-msvc.exe");
    let plain_name = format!("{base_name}.exe");
    let mut candidates = vec![
        exe_dir.join(&plain_name),
        exe_dir.join(&target_name),
        exe_dir.join("binaries").join(&target_name),
    ];
    if cfg!(test) {
        if let Some(parent) = exe_dir.parent() {
            candidates.push(parent.join(&plain_name));
            candidates.push(parent.join(&target_name));
        }
    }
    candidates
}

pub fn resolve_sidecar_path(base_name: &str) -> AppResult<PathBuf> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            for candidate in sidecar_candidates(exe_dir, base_name) {
                if candidate.is_file() {
                    return Ok(candidate);
                }
            }
        }
    }

    Err(AppError::capture(format!(
        "Bundled {base_name} executable not found next to the application binary."
    )))
}

pub fn parse_dshow_devices(stderr: &str) -> (Vec<DeviceInfo>, Vec<DeviceInfo>) {
    let mut cameras: Vec<DeviceInfo> = Vec::new();
    let mut mics: Vec<DeviceInfo> = Vec::new();
    let mut last_kind: Option<&str> = None;

    for raw_line in stderr.lines() {
        let line = raw_line.trim();
        if line.contains("Alternative name") {
            if let Some(alt) = extract_quoted(line) {
                match last_kind {
                    Some("video") => {
                        if let Some(last) = cameras.last_mut() {
                            last.alt_name = Some(alt);
                        }
                    }
                    Some("audio") => {
                        if let Some(last) = mics.last_mut() {
                            last.alt_name = Some(alt);
                        }
                    }
                    _ => {}
                }
            }
            continue;
        }

        if line.ends_with("(video)") {
            if let Some(name) = extract_quoted(line) {
                cameras.push(DeviceInfo {
                    name,
                    alt_name: None,
                });
                last_kind = Some("video");
            }
        } else if line.ends_with("(audio)") {
            if let Some(name) = extract_quoted(line) {
                mics.push(DeviceInfo {
                    name,
                    alt_name: None,
                });
                last_kind = Some("audio");
            }
        }
    }

    (cameras, mics)
}

fn extract_quoted(line: &str) -> Option<String> {
    let start = line.find('"')? + 1;
    let rest = &line[start..];
    let end = rest.rfind('"')?;
    if end == 0 {
        return None;
    }
    Some(rest[..end].to_string())
}

pub fn discover_dshow_devices(ffmpeg: &Path) -> AppResult<(Vec<DeviceInfo>, Vec<DeviceInfo>)> {
    let mut cmd = Command::new(ffmpeg);
    cmd.creation_flags(CREATE_NO_WINDOW)
        .args(["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"]);
    let output = output_with_timeout(&mut cmd, DEVICE_PROBE_TIMEOUT)
        .map_err(|e| AppError::capture(format!("Could not list cameras and microphones: {e}")))?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    Ok(parse_dshow_devices(&stderr))
}

fn parse_dimensions(token: &str) -> Option<(u32, u32)> {
    let (w_str, h_str) = token.split_once('x')?;
    let w = w_str.parse::<u32>().ok()?;
    let h = h_str.parse::<u32>().ok()?;
    if w > 0 && h > 0 {
        Some((w, h))
    } else {
        None
    }
}

pub fn parse_dshow_video_options(stderr: &str) -> Vec<VideoMode> {
    let mut modes = Vec::new();
    for raw_line in stderr.lines() {
        let line = raw_line.trim();
        if !line.contains("min s=") || !line.contains("max s=") {
            continue;
        }
        let tokens: Vec<&str> = line.split_whitespace().collect();
        let mut min_size: Option<(u32, u32)> = None;
        let mut max_size: Option<(u32, u32)> = None;
        let mut min_fps: Option<f64> = None;
        let mut max_fps: Option<f64> = None;

        for idx in 0..tokens.len() {
            if tokens[idx] == "min" && idx + 1 < tokens.len() {
                if let Some(dim) = tokens[idx + 1].strip_prefix("s=") {
                    min_size = parse_dimensions(dim);
                }
                if idx + 2 < tokens.len() {
                    if let Some(fps_str) = tokens[idx + 2].strip_prefix("fps=") {
                        min_fps = fps_str.parse::<f64>().ok();
                    }
                }
            } else if tokens[idx] == "max" && idx + 1 < tokens.len() {
                if let Some(dim) = tokens[idx + 1].strip_prefix("s=") {
                    max_size = parse_dimensions(dim);
                }
                if idx + 2 < tokens.len() {
                    if let Some(fps_str) = tokens[idx + 2].strip_prefix("fps=") {
                        max_fps = fps_str.parse::<f64>().ok();
                    }
                }
            }
        }

        if let (Some((_min_w, _min_h)), Some((w, h)), Some(lo), Some(hi)) =
            (min_size, max_size, min_fps, max_fps)
        {
            if lo.is_finite() && hi.is_finite() && hi > 0.0 {
                modes.push(VideoMode {
                    width: w,
                    height: h,
                    min_fps: lo.min(hi),
                    max_fps: hi.max(lo),
                });
            }
        }
    }
    modes
}

fn best_fps_for_mode(mode: &VideoMode, requested_fps: u32) -> f64 {
    f64::from(requested_fps.max(1)).clamp(mode.min_fps, mode.max_fps)
}

pub fn choose_camera_mode(
    modes: &[VideoMode],
    requested_w: u32,
    requested_h: u32,
    requested_fps: u32,
) -> Option<(u32, u32, f64)> {
    if modes.is_empty() {
        return None;
    }

    let requested = f64::from(requested_fps);
    let pick_best = |candidates: Vec<&VideoMode>| -> Option<(u32, u32, f64)> {
        candidates
            .into_iter()
            .map(|m| (m, best_fps_for_mode(m, requested_fps)))
            .min_by(|(_, a), (_, b)| (a - requested).abs().total_cmp(&(b - requested).abs()))
            .map(|(m, fps)| (m.width, m.height, fps))
    };

    let exact: Vec<&VideoMode> = modes
        .iter()
        .filter(|m| m.width == requested_w && m.height == requested_h)
        .collect();
    if !exact.is_empty() {
        return pick_best(exact);
    }

    let fitting: Vec<&VideoMode> = modes
        .iter()
        .filter(|m| m.width <= requested_w && m.height <= requested_h)
        .collect();
    if !fitting.is_empty() {
        let max_area = fitting
            .iter()
            .map(|m| u64::from(m.width) * u64::from(m.height))
            .max()
            .unwrap_or(0);
        let best_fitting: Vec<&VideoMode> = fitting
            .into_iter()
            .filter(|m| u64::from(m.width) * u64::from(m.height) == max_area)
            .collect();
        return pick_best(best_fitting);
    }

    let min_area = modes
        .iter()
        .map(|m| u64::from(m.width) * u64::from(m.height))
        .min()
        .unwrap_or(0);
    let smallest: Vec<&VideoMode> = modes
        .iter()
        .filter(|m| u64::from(m.width) * u64::from(m.height) == min_area)
        .collect();
    pick_best(smallest)
}

pub fn probe_dshow_video_options(ffmpeg: &Path, camera_name: &str) -> Vec<VideoMode> {
    let input_spec = format!("video={camera_name}");
    let mut cmd = Command::new(ffmpeg);
    cmd.creation_flags(CREATE_NO_WINDOW).args([
        "-hide_banner",
        "-list_options",
        "true",
        "-f",
        "dshow",
        "-i",
        &input_spec,
    ]);
    match output_with_timeout(&mut cmd, DEVICE_PROBE_TIMEOUT) {
        Ok(out) => {
            let stderr = String::from_utf8_lossy(&out.stderr);
            parse_dshow_video_options(&stderr)
        }
        Err(_) => Vec::new(),
    }
}

pub fn probe_encoder(ffmpeg: &Path) -> String {
    let mut cmd = Command::new(ffmpeg);
    cmd.creation_flags(CREATE_NO_WINDOW).args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=black:s=640x360:d=1",
        "-c:v",
        "h264_nvenc",
        "-f",
        "null",
        "-",
    ]);
    match output_with_timeout(&mut cmd, DEVICE_PROBE_TIMEOUT) {
        Ok(out) if out.status.success() => "h264_nvenc".to_string(),
        _ => "libx264".to_string(),
    }
}

pub fn find_cpal_input_device(dshow_mic_name: Option<&str>) -> (Option<cpal::Device>, bool) {
    let host = cpal::default_host();
    if let Some(target_raw) = dshow_mic_name {
        let target = target_raw.trim().to_lowercase();
        if !target.is_empty() {
            if let Ok(devices) = host.input_devices() {
                for dev in devices {
                    let name = dev.to_string();
                    if name.trim().to_lowercase() == target {
                        return (Some(dev), false);
                    }
                }
            }
            if let Ok(devices) = host.input_devices() {
                for dev in devices {
                    let name = dev.to_string();
                    let lower = name.trim().to_lowercase();
                    if lower.contains(&target) || target.contains(&lower) {
                        return (Some(dev), false);
                    }
                }
            }
            return (host.default_input_device(), true);
        }
    }
    (host.default_input_device(), false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ffmpeg9_dshow_device_list() {
        let sample = r#"
[in#0 @ 000002ac1dbeb840] "Integrated Camera" (video)
[in#0 @ 000002ac1dbeb840]   Alternative name "@device_pnp_\\?\usb#vid_13d3&pid_56ff"
[in#0 @ 000002ac1dbeb840] "Microphone Array (Realtek(R) Audio)" (audio)
[in#0 @ 000002ac1dbeb840]   Alternative name "@device_cm_mic1"
[in#0 @ 000002ac1dbeb840] "Headset (realme Buds Air8)" (audio)
[in#0 @ 000002ac1dbeb840]   Alternative name "@device_cm_mic2"
Error opening input file dummy.
"#;
        let (cams, mics) = parse_dshow_devices(sample);
        assert_eq!(cams.len(), 1);
        assert_eq!(cams[0].name, "Integrated Camera");
        assert_eq!(
            cams[0].alt_name.as_deref(),
            Some(r"@device_pnp_\\?\usb#vid_13d3&pid_56ff")
        );
        assert_eq!(mics.len(), 2);
        assert_eq!(mics[0].name, "Microphone Array (Realtek(R) Audio)");
        assert_eq!(mics[1].name, "Headset (realme Buds Air8)");
    }

    #[test]
    fn sidecar_candidates_stay_relative_to_exe_dir() {
        let exe_dir = Path::new(r"C:\Program Files\TestApp");
        let list = sidecar_candidates(exe_dir, "ffmpeg");
        assert!(list.iter().any(|p| p == &exe_dir.join("ffmpeg.exe")));
        assert!(list
            .iter()
            .any(|p| p == &exe_dir.join("ffmpeg-x86_64-pc-windows-msvc.exe")));
        assert!(!list.iter().any(|p| p.to_string_lossy().contains("src-tauri")));
    }

    #[test]
    fn parses_dshow_video_options_and_negotiates_fallback() {
        let sample = r#"
[in#0 @ 000001bbf72b1a80] DirectShow video device options (from video devices)
[in#0 @ 000001bbf72b1a80]  Pin "Capture" (alternative pin name "Capture")
[in#0 @ 000001bbf72b1a80]   pixel_format=yuyv422  min s=1280x720 fps=10 max s=1280x720 fps=30
[in#0 @ 000001bbf72b1a80]   pixel_format=yuyv422  min s=960x540 fps=20 max s=960x540 fps=30
[in#0 @ 000001bbf72b1a80]   vcodec=mjpeg  min s=640x480 fps=15.0001 max s=640x480 fps=29.97
"#;
        let modes = parse_dshow_video_options(sample);
        assert_eq!(modes.len(), 3);
        assert_eq!(
            modes[0],
            VideoMode {
                width: 1280,
                height: 720,
                min_fps: 10.0,
                max_fps: 30.0
            }
        );
        assert_eq!(modes[2].width, 640);
        assert_eq!(modes[2].height, 480);

        // Requesting 1080p on a 720p-max camera falls back to 1280x720 @ 30fps.
        assert_eq!(choose_camera_mode(&modes, 1920, 1080, 30), Some((1280, 720, 30.0)));
        // Exact match works.
        assert_eq!(choose_camera_mode(&modes, 960, 540, 24), Some((960, 540, 24.0)));
        // FPS clamps when requested fps exceeds mode max.
        assert_eq!(choose_camera_mode(&modes, 640, 480, 60), Some((640, 480, 29.97)));
        // Empty modes returns None so DirectShow uses camera defaults.
        assert_eq!(choose_camera_mode(&[], 1920, 1080, 30), None);
    }

    #[test]
    fn ntsc_rates_are_passed_exactly_as_the_camera_reports_them() {
        let mode = VideoMode { width: 1280, height: 720, min_fps: 29.97, max_fps: 29.97 };
        let chosen = choose_camera_mode(&[mode], 1280, 720, 30).unwrap();
        assert_eq!(format!("{}", chosen.2), "29.97");
    }

    #[test]
    fn a_hung_probe_is_killed_at_the_timeout() {
        let ffmpeg = resolve_sidecar_path("ffmpeg").unwrap();
        let mut cmd = Command::new(ffmpeg);
        cmd.creation_flags(CREATE_NO_WINDOW)
            .args(["-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", "64x64", "-i", "pipe:0"])
            .args(["-f", "null", "-"])
            .stdin(Stdio::piped());
        let started = Instant::now();
        let err = output_with_timeout(&mut cmd, Duration::from_millis(500)).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::TimedOut);
        assert!(started.elapsed() < Duration::from_secs(4));
    }
}
