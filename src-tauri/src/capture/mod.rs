pub mod devices;
pub mod marks;
pub mod mic_meter;
pub mod mjpeg;
pub mod postprocess;

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::capture::devices::{
    choose_camera_mode, discover_dshow_devices, find_cpal_input_device, probe_dshow_video_options,
    probe_encoder, resolve_sidecar_path, CREATE_NO_WINDOW,
};
use crate::capture::marks::{parse_out_time_us, MarkTracker, ProgressClock};
use crate::capture::mic_meter::{start_mic_meter_stream, MicMeterHandle};
use crate::capture::mjpeg::MjpegSplitter;
use crate::capture::postprocess::{
    build_waveform_peaks, extract_audio_wav, probe_media_duration_ms,
};
use crate::commands::{DevicesResponse, MicLevelSample, SavingStageEvent};
use crate::config_files::append_app_log;
use crate::error::{AppError, AppResult};
use crate::settings::AppSettings;

pub fn should_trigger_cap(current_ms: i64, max_ms: i64, already_triggered: bool) -> bool {
    !already_triggered && max_ms > 0 && current_ms >= max_ms
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStartedEvent {
    pub t0_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStoppedEvent {
    pub reason: String,
    pub duration_ms: i64,
    pub error: Option<String>,
}

struct PreviewProcess {
    child: Child,
    stdin: Option<ChildStdin>,
    reader_thread: Option<JoinHandle<()>>,
}

impl PreviewProcess {
    fn stop(mut self) {
        if let Some(mut stdin) = self.stdin.take() {
            let _ = stdin.write_all(b"q\n");
            let _ = stdin.flush();
        }
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            match self.child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if Instant::now() < deadline => {
                    thread::sleep(Duration::from_millis(40));
                }
                _ => {
                    let _ = self.child.kill();
                    let _ = self.child.wait();
                    break;
                }
            }
        }
        if let Some(handle) = self.reader_thread.take() {
            let _ = handle.join();
        }
    }
}

pub struct RecordingFinished {
    pub session_id: String,
    pub recording_file: String,
    pub duration_ms: i64,
    pub intro_mark_ms: Option<i64>,
    pub conclusion_mark_ms: Option<i64>,
    pub marks_invalid: bool,
    pub camera_name: String,
    pub mic_name: String,
    pub encoder: String,
}

struct ActiveRecording {
    session_id: String,
    session_dir: PathBuf,
    recording_mp4: PathBuf,
    camera_name: String,
    mic_name: String,
    encoder: String,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    stopping_by_user: Arc<AtomicBool>,
    clock: Arc<Mutex<ProgressClock>>,
    marks: Arc<Mutex<MarkTracker>>,
    stdout_thread: Option<JoinHandle<()>>,
    stderr_thread: Option<JoinHandle<()>>,
}

struct CaptureInner {
    preview: Option<PreviewProcess>,
    recording: Option<ActiveRecording>,
    mic_meter: Option<MicMeterHandle>,
}

pub struct CaptureManager {
    inner: Arc<Mutex<CaptureInner>>,
}

impl Default for CaptureManager {
    fn default() -> Self {
        Self::new()
    }
}

impl CaptureManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(CaptureInner {
                preview: None,
                recording: None,
                mic_meter: None,
            })),
        }
    }

    pub fn list_devices(&self, settings: &AppSettings) -> AppResult<DevicesResponse> {
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (cameras, mics) = discover_dshow_devices(&ffmpeg)?;
        let camera_fallback_notice = settings.camera_name.as_ref().and_then(|saved| {
            if !saved.is_empty() && !cameras.iter().any(|c| c.name == *saved) {
                Some(format!(
                    "Saved camera \"{saved}\" is unavailable. Using the first available camera."
                ))
            } else {
                None
            }
        });
        let mic_fallback_notice = settings.mic_name.as_ref().and_then(|saved| {
            if !saved.is_empty() && !mics.iter().any(|m| m.name == *saved) {
                Some(format!(
                    "Saved microphone \"{saved}\" is unavailable. Using the first available microphone."
                ))
            } else {
                None
            }
        });
        let selected_mic = resolve_selected_device(settings.mic_name.as_deref(), &mics);
        let (_, mic_meter_fallback) = find_cpal_input_device(selected_mic.as_deref());

        Ok(DevicesResponse {
            cameras,
            mics,
            mic_meter_fallback,
            camera_fallback_notice,
            mic_fallback_notice,
        })
    }

    pub fn probe_encoder(&self) -> AppResult<String> {
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        Ok(probe_encoder(&ffmpeg))
    }

    pub fn start_mic_meter(
        &self,
        settings: &AppSettings,
        channel: Channel<MicLevelSample>,
    ) -> AppResult<()> {
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (_, mics) = discover_dshow_devices(&ffmpeg)?;
        let selected_mic = resolve_selected_device(settings.mic_name.as_deref(), &mics);

        let mut guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        if let Some(prev) = guard.mic_meter.take() {
            prev.stop();
        }
        let handle = start_mic_meter_stream(selected_mic, channel)?;
        guard.mic_meter = Some(handle);
        Ok(())
    }

    pub fn stop_mic_meter(&self) -> AppResult<()> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        if let Some(prev) = guard.mic_meter.take() {
            prev.stop();
        }
        Ok(())
    }

    pub fn start_preview(
        &self,
        settings: &AppSettings,
        channel: Channel<InvokeResponseBody>,
    ) -> AppResult<()> {
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (cameras, _) = discover_dshow_devices(&ffmpeg)?;
        let camera = resolve_selected_device(settings.camera_name.as_deref(), &cameras)
            .ok_or_else(|| AppError::capture("No camera found"))?;

        let mut guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        if guard.recording.is_some() {
            return Err(AppError::capture(
                "Cannot start preview while a recording is active",
            ));
        }
        if let Some(prev) = guard.preview.take() {
            prev.stop();
        }

        let input_spec = format!("video={camera}");
        let mut child = Command::new(&ffmpeg)
            .creation_flags(CREATE_NO_WINDOW)
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "dshow",
                "-i",
                &input_spec,
                "-vf",
                "scale=640:-2,fps=15",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "-q:v",
                "6",
                "pipe:1",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| AppError::capture(format!("Failed to start camera preview: {e}")))?;

        let stdin = child.stdin.take();
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AppError::capture("Preview stdout unavailable"))?;

        let reader_thread = spawn_mjpeg_reader(stdout, channel);
        guard.preview = Some(PreviewProcess {
            child,
            stdin,
            reader_thread: Some(reader_thread),
        });
        Ok(())
    }

    pub fn stop_preview(&self) -> AppResult<()> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        if let Some(prev) = guard.preview.take() {
            prev.stop();
        }
        Ok(())
    }

    pub fn start_recording(
        &self,
        app: AppHandle,
        sessions_root: &Path,
        logs_dir: &Path,
        settings: &AppSettings,
        max_recording_seconds: u32,
        channel: Channel<InvokeResponseBody>,
    ) -> AppResult<()> {
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (cameras, mics) = discover_dshow_devices(&ffmpeg)?;
        let camera = resolve_selected_device(settings.camera_name.as_deref(), &cameras)
            .ok_or_else(|| AppError::capture("No camera found"))?;
        let mic = resolve_selected_device(settings.mic_name.as_deref(), &mics)
            .ok_or_else(|| AppError::capture("No microphone found"))?;

        let mut guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;

        if guard.recording.is_some() {
            return Err(AppError::capture("Recording is already running"));
        }
        let had_preview = guard.preview.is_some();
        if let Some(prev) = guard.preview.take() {
            prev.stop();
        }
        if let Some(meter) = guard.mic_meter.take() {
            meter.stop();
        }
        if had_preview {
            thread::sleep(Duration::from_millis(200));
        }

        let session_id = Uuid::new_v4().to_string();
        let session_dir = sessions_root.join(&session_id);
        fs::create_dir_all(&session_dir)?;
        let recording_mp4 = session_dir.join("recording.mp4");

        let encoder = settings
            .encoder
            .clone()
            .unwrap_or_else(|| probe_encoder(&ffmpeg));
        let (target_w, target_h) = if settings.resolution == "1080p" {
            (1920_u32, 1080_u32)
        } else {
            (1280_u32, 720_u32)
        };
        let target_fps = settings.fps.max(15);
        let modes = probe_dshow_video_options(&ffmpeg, &camera);
        let negotiated_mode = choose_camera_mode(&modes, target_w, target_h, target_fps);
        let input_spec = format!("video={camera}:audio={mic}");

        let mut cmd = Command::new(&ffmpeg);
        cmd.creation_flags(CREATE_NO_WINDOW).args([
            "-hide_banner",
            "-loglevel",
            "warning",
            "-f",
            "dshow",
            "-rtbufsize",
            "256M",
            "-audio_buffer_size",
            "50",
        ]);
        if let Some((w, h, fps)) = negotiated_mode {
            let video_size = format!("{w}x{h}");
            let fps_str = fps.to_string();
            cmd.args(["-video_size", &video_size, "-framerate", &fps_str]);
        }
        cmd.args([
            "-i",
            &input_spec,
            "-progress",
            "pipe:2",
            "-map",
            "0:v",
            "-map",
            "0:a",
        ]);

        if encoder == "h264_nvenc" {
            cmd.args(["-c:v", "h264_nvenc", "-preset", "p4", "-b:v", "4M", "-g", "30"]);
        } else {
            cmd.args(["-c:v", "libx264", "-preset", "veryfast", "-b:v", "4M", "-g", "30"]);
        }

        cmd.args([
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-b:a",
            "128k",
            "-movflags",
            "+frag_keyframe+empty_moov+default_base_moof",
            "-frag_duration",
            "1000000",
        ])
        .arg(&recording_mp4)
        .args([
            "-map",
            "0:v",
            "-an",
            "-vf",
            "scale=640:-2,fps=15",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "-q:v",
            "6",
            "pipe:1",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| AppError::capture(format!("Failed to start recording: {e}")))?;

        let stdin = Arc::new(Mutex::new(child.stdin.take()));
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AppError::capture("Recording stdout unavailable"))?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| AppError::capture("Recording stderr unavailable"))?;

        let child_arc = Arc::new(Mutex::new(child));
        let stopping_by_user = Arc::new(AtomicBool::new(false));
        let clock = Arc::new(Mutex::new(ProgressClock::new()));
        let marks = Arc::new(Mutex::new(MarkTracker::default()));

        let stdout_thread = spawn_mjpeg_reader(stdout, channel);

        let clock_bg = Arc::clone(&clock);
        let stopping_bg = Arc::clone(&stopping_by_user);
        let stdin_bg = Arc::clone(&stdin);
        let inner_bg = Arc::clone(&self.inner);
        let session_id_bg = session_id.clone();
        let logs_dir_bg = logs_dir.to_path_buf();
        let max_ms = i64::from(max_recording_seconds) * 1000;

        let stderr_thread = thread::spawn(move || {
            let reader = BufReader::new(stderr);
            let mut cap_triggered = false;
            let mut started = false;
            let mut error_lines: Vec<String> = Vec::new();
            for line in reader.lines().map_while(Result::ok) {
                if let Some(us) = parse_out_time_us(&line) {
                    let now = Instant::now();
                    let (emit_t0, current_ms) = if let Ok(mut guard) = clock_bg.lock() {
                        let first = guard.update_at(us, now);
                        (first, guard.last_out_time_ms())
                    } else {
                        (false, 0)
                    };
                    if emit_t0 {
                        started = true;
                        let _ = app.emit(
                            "recording://started",
                            RecordingStartedEvent { t0_ms: current_ms },
                        );
                    }
                    if should_trigger_cap(current_ms, max_ms, cap_triggered) {
                        cap_triggered = true;
                        stopping_bg.store(true, Ordering::SeqCst);
                        if let Ok(mut stdin_guard) = stdin_bg.lock() {
                            if let Some(mut s) = stdin_guard.take() {
                                let _ = s.write_all(b"q\n");
                                let _ = s.flush();
                            }
                        }
                        let _ = app.emit(
                            "recording://stopped",
                            RecordingStoppedEvent {
                                reason: "cap".to_string(),
                                duration_ms: current_ms,
                                error: None,
                            },
                        );
                    }
                } else {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() && !is_ffmpeg_progress_line(trimmed) {
                        if error_lines.len() >= 12 {
                            error_lines.remove(0);
                        }
                        error_lines.push(trimmed.to_string());
                    }
                }
            }
            if !stopping_bg.load(Ordering::SeqCst) {
                if !started {
                    let summary = error_lines
                        .last()
                        .cloned()
                        .unwrap_or_else(|| {
                            "Camera or microphone failed to start recording.".to_string()
                        });
                    let detail = if error_lines.is_empty() {
                        summary.clone()
                    } else {
                        error_lines.join(" | ")
                    };
                    append_app_log(&logs_dir_bg, &format!("recording startup failed: {detail}"));

                    let removed = if let Ok(mut guard) = inner_bg.lock() {
                        if guard
                            .recording
                            .as_ref()
                            .is_some_and(|rec| rec.session_id == session_id_bg)
                        {
                            let mut failed = guard.recording.take();
                            if let Some(ref mut rec) = failed {
                                rec.stderr_thread = None;
                            }
                            failed
                        } else {
                            None
                        }
                    } else {
                        None
                    };
                    if let Some(mut failed) = removed {
                        if let Ok(mut child) = failed.child.lock() {
                            let _ = child.wait();
                        }
                        if let Some(handle) = failed.stdout_thread.take() {
                            let _ = handle.join();
                        }
                        let is_empty = fs::metadata(&failed.recording_mp4)
                            .map(|m| m.len() == 0)
                            .unwrap_or(true);
                        if is_empty {
                            let _ = fs::remove_dir_all(&failed.session_dir);
                        }
                    }

                    let _ = app.emit(
                        "recording://stopped",
                        RecordingStoppedEvent {
                            reason: "failed".to_string(),
                            duration_ms: 0,
                            error: Some(summary),
                        },
                    );
                } else {
                    let dur = clock_bg
                        .lock()
                        .map(|g| g.last_out_time_ms())
                        .unwrap_or(0);
                    let _ = app.emit(
                        "recording://stopped",
                        RecordingStoppedEvent {
                            reason: "disconnected".to_string(),
                            duration_ms: dur,
                            error: None,
                        },
                    );
                }
            }
        });

        guard.recording = Some(ActiveRecording {
            session_id,
            session_dir,
            recording_mp4,
            camera_name: camera,
            mic_name: mic,
            encoder,
            child: child_arc,
            stdin,
            stopping_by_user,
            clock,
            marks,
            stdout_thread: Some(stdout_thread),
            stderr_thread: Some(stderr_thread),
        });
        Ok(())
    }

    pub fn mark_hotkey(&self, kind: &str) -> AppResult<i64> {
        let guard = self
            .inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        let active = guard
            .recording
            .as_ref()
            .ok_or_else(|| AppError::capture("No active recording"))?;
        let now = Instant::now();
        let mark_ms = active
            .clock
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?
            .current_ms_at(now);
        let mut marks = active
            .marks
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))?;
        marks
            .record(kind, mark_ms)
            .ok_or_else(|| AppError::invalid_input(format!("Unknown mark kind: {kind}")))
    }

    pub fn stop_recording(
        &self,
        on_stage: Channel<SavingStageEvent>,
    ) -> AppResult<RecordingFinished> {
        let mut active = {
            let mut guard = self
                .inner
                .lock()
                .map_err(|e| AppError::capture(e.to_string()))?;
            guard
                .recording
                .take()
                .ok_or_else(|| AppError::capture("No active recording"))?
        };

        let _ = on_stage.send(SavingStageEvent {
            stage: "finalising".to_string(),
        });

        active.stopping_by_user.store(true, Ordering::SeqCst);
        if let Ok(mut stdin_guard) = active.stdin.lock() {
            if let Some(mut stdin) = stdin_guard.take() {
                let _ = stdin.write_all(b"q\n");
                let _ = stdin.flush();
            }
        }

        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let done = {
                let mut child = active
                    .child
                    .lock()
                    .map_err(|e| AppError::capture(e.to_string()))?;
                matches!(child.try_wait(), Ok(Some(_)))
            };
            if done {
                break;
            }
            if Instant::now() >= deadline {
                if let Ok(mut child) = active.child.lock() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
                break;
            }
            thread::sleep(Duration::from_millis(50));
        }

        if let Some(handle) = active.stdout_thread.take() {
            let _ = handle.join();
        }
        if let Some(handle) = active.stderr_thread.take() {
            let _ = handle.join();
        }

        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let duration_ms = probe_media_duration_ms(&ffmpeg, &active.recording_mp4).or_else(|_| {
            let fallback = active
                .clock
                .lock()
                .map(|c| c.last_out_time_ms())
                .unwrap_or(0);
            if fallback > 0 {
                Ok(fallback)
            } else {
                Err(AppError::capture("Recording file is empty or unreadable"))
            }
        })?;

        let _ = on_stage.send(SavingStageEvent {
            stage: "extracting_audio".to_string(),
        });
        let audio_wav = active.session_dir.join("audio.wav");
        extract_audio_wav(&ffmpeg, &active.recording_mp4, &audio_wav)?;

        let _ = on_stage.send(SavingStageEvent {
            stage: "building_waveform".to_string(),
        });
        let peaks = build_waveform_peaks(&audio_wav, 2000)?;
        let peaks_json = serde_json::to_string(&peaks)?;
        fs::write(active.session_dir.join("peaks.json"), peaks_json)?;

        let _ = on_stage.send(SavingStageEvent {
            stage: "done".to_string(),
        });

        let (intro_mark_ms, conclusion_mark_ms, marks_invalid) = active
            .marks
            .lock()
            .map(|m| (m.intro_ms, m.conclusion_ms, m.is_invalid()))
            .unwrap_or((None, None, false));

        Ok(RecordingFinished {
            session_id: active.session_id.clone(),
            recording_file: format!("sessions/{}/recording.mp4", active.session_id),
            duration_ms,
            intro_mark_ms,
            conclusion_mark_ms,
            marks_invalid,
            camera_name: active.camera_name,
            mic_name: active.mic_name,
            encoder: active.encoder,
        })
    }

    pub fn shutdown_all(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(prev) = guard.preview.take() {
                prev.stop();
            }
            if let Some(meter) = guard.mic_meter.take() {
                meter.stop();
            }
            if let Some(active) = guard.recording.take() {
                active.stopping_by_user.store(true, Ordering::SeqCst);
                if let Ok(mut stdin_guard) = active.stdin.lock() {
                    if let Some(mut stdin) = stdin_guard.take() {
                        let _ = stdin.write_all(b"q\n");
                        let _ = stdin.flush();
                    }
                }
            }
        }
    }
}

fn is_ffmpeg_progress_line(line: &str) -> bool {
    const PREFIXES: [&str; 10] = [
        "frame=",
        "fps=",
        "stream_",
        "bitrate=",
        "total_size=",
        "out_time",
        "dup_frames=",
        "drop_frames=",
        "speed=",
        "progress=",
    ];
    PREFIXES.iter().any(|prefix| line.starts_with(prefix))
}

fn resolve_selected_device(
    saved: Option<&str>,
    available: &[crate::commands::DeviceInfo],
) -> Option<String> {
    if let Some(name) = saved {
        if let Some(found) = available.iter().find(|d| d.name == name) {
            return Some(found.name.clone());
        }
    }
    available.first().map(|d| d.name.clone())
}

fn spawn_mjpeg_reader(
    mut stdout: std::process::ChildStdout,
    channel: Channel<InvokeResponseBody>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        let mut splitter = MjpegSplitter::new();
        let mut buf = [0u8; 32 * 1024];
        loop {
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    for frame in splitter.push(&buf[..n]) {
                        if channel.send(InvokeResponseBody::Raw(frame)).is_err() {
                            return;
                        }
                    }
                }
                Err(_) => break,
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rust_cap_triggers_once_at_exact_boundary() {
        assert!(!should_trigger_cap(19_999, 20_000, false));
        assert!(should_trigger_cap(20_000, 20_000, false));
        assert!(should_trigger_cap(20_500, 20_000, false));
        assert!(!should_trigger_cap(20_500, 20_000, true));
        assert!(!should_trigger_cap(5_000, 0, false));
    }

    #[test]
    fn rust_cap_stops_real_ffmpeg_process_via_q() {
        let Ok(ffmpeg) = resolve_sidecar_path("ffmpeg") else {
            return;
        };
        let tmp = tempfile::tempdir().unwrap();
        let out_mp4 = tmp.path().join("cap_test.mp4");
        let mut child = Command::new(&ffmpeg)
            .creation_flags(CREATE_NO_WINDOW)
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-re",
                "-f",
                "lavfi",
                "-i",
                "color=black:s=320x240:r=15:d=30",
                "-progress",
                "pipe:2",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-movflags",
                "+frag_keyframe+empty_moov+default_base_moof",
            ])
            .arg(&out_mp4)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();

        let mut stdin = child.stdin.take();
        let stderr = child.stderr.take().unwrap();
        let reader = BufReader::new(stderr);
        let max_ms = 2_000_i64;
        let mut triggered = false;
        let mut stopped_at_ms = 0_i64;

        for line in reader.lines().map_while(Result::ok) {
            if let Some(us) = parse_out_time_us(&line) {
                let current_ms = us / 1000;
                if should_trigger_cap(current_ms, max_ms, triggered) {
                    triggered = true;
                    stopped_at_ms = current_ms;
                    if let Some(mut s) = stdin.take() {
                        let _ = s.write_all(b"q\n");
                        let _ = s.flush();
                    }
                }
            }
        }
        let status = child.wait().unwrap();
        assert!(triggered);
        assert!(stopped_at_ms >= max_ms);
        assert!(stopped_at_ms < 8_000);
        assert!(status.success());
        let dur_ms = probe_media_duration_ms(&ffmpeg, &out_mp4).unwrap();
        assert!((1_500..=6_000).contains(&dur_ms));
    }
}
