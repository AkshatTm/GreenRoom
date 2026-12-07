use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use cpal::traits::HostTrait;

use crate::commands::DeviceInfo;
use crate::error::{AppError, AppResult};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"])
        .output()
        .map_err(AppError::io)?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    Ok(parse_dshow_devices(&stderr))
}

pub fn probe_encoder(ffmpeg: &Path) -> String {
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args([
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
        ])
        .output();
    match output {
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
}
