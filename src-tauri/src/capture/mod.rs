pub mod devices;
pub mod marks;
pub mod mic_meter;
pub mod mjpeg;
pub mod postprocess;

use std::ffi::OsString;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStderr, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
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
    build_waveform_peaks, ensure_audio_wav, probe_media_duration_ms,
};
use crate::commands::{DevicesResponse, MicLevelSample, SavingStageEvent};
use crate::config_files::append_app_log;
use crate::error::{AppError, AppResult};
use crate::settings::AppSettings;

const PREVIEW_STARTUP_TIMEOUT: Duration = Duration::from_secs(10);
const RECORDING_STARTUP_TIMEOUT: Duration = Duration::from_secs(12);
const RECORDING_STOP_TIMEOUT: Duration = Duration::from_secs(10);
const EXIT_STOP_TIMEOUT: Duration = Duration::from_secs(5);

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
    ops: Mutex<()>,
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
            ops: Mutex::new(()),
        }
    }

    fn lock_ops(&self) -> MutexGuard<'_, ()> {
        self.ops.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn lock_inner(&self) -> AppResult<MutexGuard<'_, CaptureInner>> {
        self.inner
            .lock()
            .map_err(|e| AppError::capture(e.to_string()))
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
        let _ops = self.lock_ops();
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (_, mics) = discover_dshow_devices(&ffmpeg)?;
        let selected_mic = resolve_selected_device(settings.mic_name.as_deref(), &mics);

        let previous = self.lock_inner()?.mic_meter.take();
        if let Some(prev) = previous {
            prev.stop();
        }
        let handle = start_mic_meter_stream(selected_mic, channel)?;
        self.lock_inner()?.mic_meter = Some(handle);
        Ok(())
    }

    pub fn stop_mic_meter(&self) -> AppResult<()> {
        let _ops = self.lock_ops();
        let previous = self.lock_inner()?.mic_meter.take();
        if let Some(prev) = previous {
            prev.stop();
        }
        Ok(())
    }

    pub fn start_preview(
        &self,
        settings: &AppSettings,
        channel: Channel<InvokeResponseBody>,
    ) -> AppResult<()> {
        let _ops = self.lock_ops();
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (cameras, _) = discover_dshow_devices(&ffmpeg)?;
        let camera = resolve_selected_device(settings.camera_name.as_deref(), &cameras)
            .ok_or_else(|| AppError::capture("No camera found"))?;

        let previous = {
            let mut guard = self.lock_inner()?;
            if guard.recording.is_some() {
                return Err(AppError::capture(
                    "Cannot start preview while a recording is active",
                ));
            }
            guard.preview.take()
        };
        if let Some(prev) = previous {
            prev.stop();
        }

        let input_spec = format!("video={camera}");
        let mut cmd = Command::new(&ffmpeg);
        cmd.creation_flags(CREATE_NO_WINDOW).args([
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
        ]);
        let preview = spawn_preview(cmd, channel, PREVIEW_STARTUP_TIMEOUT)?;
        self.lock_inner()?.preview = Some(preview);
        Ok(())
    }

    pub fn stop_preview(&self) -> AppResult<()> {
        let _ops = self.lock_ops();
        let previous = self.lock_inner()?.preview.take();
        if let Some(prev) = previous {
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
        let _ops = self.lock_ops();
        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let (cameras, mics) = discover_dshow_devices(&ffmpeg)?;
        let camera = resolve_selected_device(settings.camera_name.as_deref(), &cameras)
            .ok_or_else(|| AppError::capture("No camera found"))?;
        let mic = resolve_selected_device(settings.mic_name.as_deref(), &mics)
            .ok_or_else(|| AppError::capture("No microphone found"))?;

        let (preview, meter) = {
            let mut guard = self.lock_inner()?;
            if guard.recording.is_some() {
                return Err(AppError::capture("Recording is already running"));
            }
            (guard.preview.take(), guard.mic_meter.take())
        };
        let had_preview = preview.is_some();
        if let Some(prev) = preview {
            prev.stop();
        }
        if let Some(meter) = meter {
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
        cmd.args(["-i", &input_spec, "-progress", "pipe:2"])
            .args(recording_output_args(&encoder, &recording_mp4))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut guard = self.lock_inner()?;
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

        let stdout_thread = spawn_mjpeg_reader(stdout, channel, None);

        let monitor = RecordingMonitor {
            inner: Arc::clone(&self.inner),
            session_id: session_id.clone(),
            child: Arc::clone(&child_arc),
            stdin: Arc::clone(&stdin),
            stopping: Arc::clone(&stopping_by_user),
            clock: Arc::clone(&clock),
            logs_dir: logs_dir.to_path_buf(),
            max_ms: i64::from(max_recording_seconds) * 1000,
            startup_timeout: RECORDING_STARTUP_TIMEOUT,
        };
        let stderr_thread = thread::spawn(move || {
            monitor.run(stderr, |signal| match signal {
                RecordingSignal::Started(event) => {
                    let _ = app.emit("recording://started", event);
                }
                RecordingSignal::Stopped(event) => {
                    let _ = app.emit("recording://stopped", event);
                }
            });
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

    pub fn is_recording(&self) -> bool {
        self.inner
            .lock()
            .map(|guard| guard.recording.is_some())
            .unwrap_or(false)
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
        let ops = self.lock_ops();
        let mut active = self
            .lock_inner()?
            .recording
            .take()
            .ok_or_else(|| AppError::capture("No active recording"))?;

        let _ = on_stage.send(SavingStageEvent {
            stage: "finalising".to_string(),
        });

        request_quit(&active.stopping_by_user, &active.stdin);
        wait_or_kill(&active.child, RECORDING_STOP_TIMEOUT);
        drop(ops);

        if let Some(handle) = active.stdout_thread.take() {
            let _ = handle.join();
        }
        if let Some(handle) = active.stderr_thread.take() {
            let _ = handle.join();
        }

        let ffmpeg = resolve_sidecar_path("ffmpeg")?;
        let fallback_ms = active
            .clock
            .lock()
            .map(|c| c.last_out_time_ms())
            .unwrap_or(0);
        let duration_ms = finalize_take(
            &ffmpeg,
            &active.session_dir,
            &active.recording_mp4,
            fallback_ms,
            |stage| {
                let _ = on_stage.send(SavingStageEvent {
                    stage: stage.to_string(),
                });
            },
        )?;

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
        let _ops = self.lock_ops();
        let (preview, meter, recording) = match self.inner.lock() {
            Ok(mut guard) => (
                guard.preview.take(),
                guard.mic_meter.take(),
                guard.recording.take(),
            ),
            Err(_) => return,
        };
        if let Some(prev) = preview {
            prev.stop();
        }
        if let Some(meter) = meter {
            meter.stop();
        }
        if let Some(active) = recording {
            request_quit(&active.stopping_by_user, &active.stdin);
            wait_or_kill(&active.child, EXIT_STOP_TIMEOUT);
        }
    }
}

fn recording_output_args(encoder: &str, recording_mp4: &Path) -> Vec<OsString> {
    let video: &[&str] = if encoder == "h264_nvenc" {
        &["-c:v", "h264_nvenc", "-preset", "p4", "-b:v", "4M", "-g", "30"]
    } else {
        &["-c:v", "libx264", "-preset", "veryfast", "-b:v", "4M", "-g", "30"]
    };
    let mut args: Vec<&str> = vec![
        "-filter_complex",
        "[0:v]split=2[take][small];[small]scale=640:-2,fps=15[preview]",
        "-map",
        "[take]",
        "-map",
        "0:a",
    ];
    args.extend_from_slice(video);
    args.extend_from_slice(&[
        "-pix_fmt",
        "yuv420p",
        "-af",
        "aresample=async=1:first_pts=0",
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
    ]);
    let mut args: Vec<OsString> = args.into_iter().map(OsString::from).collect();
    args.push(recording_mp4.into());
    args.extend(
        [
            "-map", "[preview]", "-an", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "6", "pipe:1",
        ]
        .map(OsString::from),
    );
    args
}

fn request_quit(stopping: &AtomicBool, stdin: &Mutex<Option<ChildStdin>>) {
    stopping.store(true, Ordering::SeqCst);
    if let Ok(mut stdin_guard) = stdin.lock() {
        if let Some(mut stdin) = stdin_guard.take() {
            let _ = stdin.write_all(b"q\n");
            let _ = stdin.flush();
        }
    }
}

fn wait_or_kill(child: &Mutex<Child>, timeout: Duration) {
    let deadline = Instant::now() + timeout;
    loop {
        let Ok(mut child) = child.lock() else {
            return;
        };
        if matches!(child.try_wait(), Ok(Some(_))) {
            return;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return;
        }
        drop(child);
        thread::sleep(Duration::from_millis(40));
    }
}

fn spawn_preview(
    mut cmd: Command,
    channel: Channel<InvokeResponseBody>,
    timeout: Duration,
) -> AppResult<PreviewProcess> {
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| AppError::capture(format!("Failed to start camera preview: {e}")))?;

    let stdin = child.stdin.take();
    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(AppError::capture("Preview pipes unavailable"));
    };

    let first_error = Arc::new(Mutex::new(None::<String>));
    let first_error_bg = Arc::clone(&first_error);
    let stderr_thread = thread::spawn(move || {
        for_each_line(stderr, |line| {
            if let Ok(mut first) = first_error_bg.lock() {
                first.get_or_insert_with(|| line.to_string());
            }
        });
    });

    let (frame_tx, frame_rx) = mpsc::channel();
    let reader_thread = spawn_mjpeg_reader(stdout, channel, Some(frame_tx));
    let failure = frame_rx.recv_timeout(timeout).err();
    let preview = PreviewProcess {
        child,
        stdin,
        reader_thread: Some(reader_thread),
    };
    let Some(failure) = failure else {
        return Ok(preview);
    };

    let mut preview = preview;
    let _ = preview.child.kill();
    preview.stop();
    let _ = stderr_thread.join();
    let reason = match failure {
        RecvTimeoutError::Timeout => "the camera sent no video".to_string(),
        RecvTimeoutError::Disconnected => first_error
            .lock()
            .ok()
            .and_then(|first| first.clone())
            .unwrap_or_else(|| "the camera closed without sending video".to_string()),
    };
    Err(AppError::capture(format!(
        "Camera preview could not start: {reason}. Close other apps that use the camera, then try again."
    )))
}

fn for_each_line(source: impl Read, mut on_line: impl FnMut(&str)) {
    let mut reader = BufReader::new(source);
    let mut bytes = Vec::new();
    loop {
        bytes.clear();
        match reader.read_until(b'\n', &mut bytes) {
            Ok(0) | Err(_) => return,
            Ok(_) => {
                let line = String::from_utf8_lossy(&bytes);
                let line = line.trim();
                if !line.is_empty() {
                    on_line(line);
                }
            }
        }
    }
}

enum RecordingSignal {
    Started(RecordingStartedEvent),
    Stopped(RecordingStoppedEvent),
}

struct RecordingMonitor {
    inner: Arc<Mutex<CaptureInner>>,
    session_id: String,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    stopping: Arc<AtomicBool>,
    clock: Arc<Mutex<ProgressClock>>,
    logs_dir: PathBuf,
    max_ms: i64,
    startup_timeout: Duration,
}

impl RecordingMonitor {
    fn run(self, stderr: ChildStderr, emit: impl Fn(RecordingSignal)) {
        let (started_tx, started_rx) = mpsc::channel::<()>();
        let timed_out = Arc::new(AtomicBool::new(false));
        let watchdog = {
            let child = Arc::clone(&self.child);
            let stopping = Arc::clone(&self.stopping);
            let timed_out = Arc::clone(&timed_out);
            let timeout = self.startup_timeout;
            thread::spawn(move || {
                if started_rx.recv_timeout(timeout) == Err(RecvTimeoutError::Timeout)
                    && !stopping.load(Ordering::SeqCst)
                {
                    timed_out.store(true, Ordering::SeqCst);
                    if let Ok(mut child) = child.lock() {
                        let _ = child.kill();
                    }
                }
            })
        };

        let mut cap_triggered = false;
        let mut started = false;
        let mut error_lines: Vec<String> = Vec::new();
        for_each_line(stderr, |line| {
            if let Some(us) = parse_out_time_us(line) {
                let now = Instant::now();
                let (emit_t0, current_ms) = if let Ok(mut guard) = self.clock.lock() {
                    let first = guard.update_at(us, now);
                    (first, guard.last_out_time_ms())
                } else {
                    (false, 0)
                };
                if emit_t0 {
                    started = true;
                    let _ = started_tx.send(());
                    emit(RecordingSignal::Started(RecordingStartedEvent {
                        t0_ms: current_ms,
                    }));
                }
                if should_trigger_cap(current_ms, self.max_ms, cap_triggered) {
                    cap_triggered = true;
                    request_quit(&self.stopping, &self.stdin);
                    emit(RecordingSignal::Stopped(RecordingStoppedEvent {
                        reason: "cap".to_string(),
                        duration_ms: current_ms,
                        error: None,
                    }));
                }
            } else if !is_ffmpeg_progress_line(line) {
                if error_lines.len() >= 12 {
                    error_lines.remove(0);
                }
                error_lines.push(line.to_string());
            }
        });
        drop(started_tx);
        let _ = watchdog.join();

        if self.stopping.load(Ordering::SeqCst) {
            return;
        }
        if started {
            append_app_log(
                &self.logs_dir,
                &format!("recording ended unexpectedly: {}", error_lines.join(" | ")),
            );
            let duration_ms = self
                .clock
                .lock()
                .map(|g| g.last_out_time_ms())
                .unwrap_or(0);
            emit(RecordingSignal::Stopped(RecordingStoppedEvent {
                reason: "disconnected".to_string(),
                duration_ms,
                error: None,
            }));
            return;
        }

        let summary = if timed_out.load(Ordering::SeqCst) {
            format!(
                "The camera or microphone sent nothing for {} seconds. Close other apps that use them, reconnect the device, then try again.",
                self.startup_timeout.as_secs()
            )
        } else {
            error_lines
                .last()
                .cloned()
                .unwrap_or_else(|| "Camera or microphone failed to start recording.".to_string())
        };
        let detail = if error_lines.is_empty() {
            summary.clone()
        } else {
            error_lines.join(" | ")
        };
        append_app_log(&self.logs_dir, &format!("recording startup failed: {detail}"));
        self.discard_failed_recording();
        emit(RecordingSignal::Stopped(RecordingStoppedEvent {
            reason: "failed".to_string(),
            duration_ms: 0,
            error: Some(summary),
        }));
    }

    fn discard_failed_recording(&self) {
        let removed = match self.inner.lock() {
            Ok(mut guard)
                if guard
                    .recording
                    .as_ref()
                    .is_some_and(|rec| rec.session_id == self.session_id) =>
            {
                guard.recording.take()
            }
            _ => None,
        };
        let Some(mut failed) = removed else {
            return;
        };
        failed.stderr_thread = None;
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
}

fn finalize_take(
    ffmpeg: &Path,
    session_dir: &Path,
    recording_mp4: &Path,
    fallback_ms: i64,
    mut on_stage: impl FnMut(&str),
) -> AppResult<i64> {
    let duration_ms = match probe_media_duration_ms(ffmpeg, recording_mp4) {
        Ok(ms) => ms,
        Err(_) if fallback_ms > 0 => fallback_ms,
        Err(_) => return Err(AppError::capture("Recording file is empty or unreadable")),
    };

    on_stage("extracting_audio");
    if ensure_audio_wav(ffmpeg, session_dir).is_ok() {
        on_stage("building_waveform");
        let audio_wav = session_dir.join("audio.wav");
        if let Ok(peaks) = build_waveform_peaks(&audio_wav, 2000) {
            if let Ok(json) = serde_json::to_string(&peaks) {
                let _ = fs::write(session_dir.join("peaks.json"), json);
            }
        }
    }
    on_stage("done");
    Ok(duration_ms)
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
    mut first_frame: Option<Sender<()>>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        let mut connected = true;
        let mut splitter = MjpegSplitter::new();
        let mut buf = [0u8; 32 * 1024];
        loop {
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    for frame in splitter.push(&buf[..n]) {
                        if let Some(signal) = first_frame.take() {
                            let _ = signal.send(());
                        }
                        connected =
                            connected && channel.send(InvokeResponseBody::Raw(frame)).is_ok();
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
    fn recording_splits_one_video_stream_into_file_and_preview() {
        let args = recording_output_args("libx264", Path::new("take.mp4"));
        let text: Vec<String> = args.iter().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(text.iter().filter(|a| a.as_str() == "0:v").count(), 0);
        assert!(text.iter().any(|a| a.starts_with("[0:v]split=2")));

        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("take.mp4");
        let output = Command::new(resolve_sidecar_path("ffmpeg").unwrap())
            .args(["-hide_banner", "-loglevel", "error"])
            .args(["-f", "lavfi", "-i"])
            .arg("testsrc=size=320x240:rate=30:duration=2[out0];sine=duration=2[out1]")
            .args(recording_output_args("libx264", &file))
            .output()
            .unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        assert!(fs::metadata(&file).unwrap().len() > 0);
        assert!(output.stdout.starts_with(&[0xff, 0xd8]));
    }

    #[test]
    fn a_hole_in_the_microphone_stream_is_filled_with_silence() {
        let ffmpeg = resolve_sidecar_path("ffmpeg").unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("take.mp4");
        let recorded = Command::new(&ffmpeg)
            .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"])
            .arg("testsrc=size=320x240:rate=30:duration=3[out0];sine=duration=2,asetpts='if(gt(N,0),PTS+1/TB,PTS)'[out1]")
            .args(recording_output_args("libx264", &file))
            .output()
            .unwrap();
        assert!(recorded.status.success(), "{}", String::from_utf8_lossy(&recorded.stderr));
        let decoded = Command::new(&ffmpeg)
            .args(["-v", "error", "-i"])
            .arg(&file)
            .args(["-map", "0:a", "-f", "s16le", "-ar", "48000", "-ac", "1", "pipe:1"])
            .output()
            .unwrap();
        let seconds = decoded.stdout.len() as f64 / 2.0 / 48000.0;
        assert!(seconds > 2.9, "only {seconds} seconds of sound for a 3 second take");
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

    fn test_ffmpeg(args: &[&str]) -> Child {
        Command::new(resolve_sidecar_path("ffmpeg").unwrap())
            .creation_flags(CREATE_NO_WINDOW)
            .args(["-hide_banner", "-loglevel", "error"])
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap()
    }

    fn wait_within(child: &mut Child, limit: Duration) -> bool {
        let deadline = Instant::now() + limit;
        while Instant::now() < deadline {
            if child.try_wait().unwrap().is_some() {
                return true;
            }
            thread::sleep(Duration::from_millis(20));
        }
        let _ = child.kill();
        let _ = child.wait();
        false
    }

    #[test]
    fn losing_the_webview_does_not_break_the_ffmpeg_pipe() {
        let mut child = test_ffmpeg(&[
            "-f", "lavfi", "-i", "testsrc=s=640x360:r=15:d=4",
            "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
        ]);
        let channel = Channel::new(|_| Err(tauri::Error::WebviewNotFound));
        let reader = spawn_mjpeg_reader(child.stdout.take().unwrap(), channel, None);
        assert!(wait_within(&mut child, Duration::from_secs(8)), "ffmpeg stalled");
        assert!(child.wait().unwrap().success(), "ffmpeg died on a broken pipe");
        reader.join().unwrap();
    }

    const STALLED: [&str; 8] = ["-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", "64x64", "-i", "pipe:0"];

    fn preview_command(input: &[&str]) -> Command {
        let mut cmd = Command::new(resolve_sidecar_path("ffmpeg").unwrap());
        cmd.creation_flags(CREATE_NO_WINDOW)
            .args(["-hide_banner", "-loglevel", "error"])
            .args(input)
            .args(["-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"]);
        cmd
    }

    fn start_test_preview(input: &[&str], timeout: Duration) -> AppResult<PreviewProcess> {
        spawn_preview(preview_command(input), Channel::new(|_| Ok(())), timeout)
    }

    #[test]
    fn preview_starts_once_a_frame_arrives() {
        let preview = start_test_preview(
            &["-re", "-f", "lavfi", "-i", "testsrc=s=320x240:r=15:d=30"],
            Duration::from_secs(8),
        )
        .unwrap();
        preview.stop();
    }

    #[test]
    fn preview_that_dies_at_once_reports_why() {
        let err = start_test_preview(&["-i", "no-such-camera.mp4"], Duration::from_secs(8))
            .err()
            .unwrap();
        assert!(err.to_string().contains("No such file"), "{err}");
    }

    #[test]
    fn preview_without_frames_is_given_up_on() {
        let started = Instant::now();
        let err = start_test_preview(&STALLED, Duration::from_millis(600))
            .err()
            .unwrap();
        assert!(err.to_string().contains("sent no video"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(6));
    }

    #[test]
    fn recording_that_never_produces_a_frame_fails_and_cleans_up() {
        let tmp = tempfile::tempdir().unwrap();
        let session_dir = tmp.path().join("session");
        fs::create_dir_all(&session_dir).unwrap();
        let manager = CaptureManager::new();
        let mut child = test_ffmpeg(&[&STALLED[..], &["-progress", "pipe:2", "-f", "null", "-"]].concat());
        let stderr = child.stderr.take().unwrap();
        let stdin = Arc::new(Mutex::new(child.stdin.take()));
        let child = Arc::new(Mutex::new(child));
        let stopping = Arc::new(AtomicBool::new(false));
        let clock = Arc::new(Mutex::new(ProgressClock::new()));
        manager.inner.lock().unwrap().recording = Some(ActiveRecording {
            session_id: "s".to_string(),
            session_dir: session_dir.clone(),
            recording_mp4: session_dir.join("recording.mp4"),
            camera_name: String::new(),
            mic_name: String::new(),
            encoder: String::new(),
            child: Arc::clone(&child),
            stdin: Arc::clone(&stdin),
            stopping_by_user: Arc::clone(&stopping),
            clock: Arc::clone(&clock),
            marks: Arc::default(),
            stdout_thread: None,
            stderr_thread: None,
        });
        let monitor = RecordingMonitor {
            inner: Arc::clone(&manager.inner),
            session_id: "s".to_string(),
            child: Arc::clone(&child),
            stdin,
            stopping,
            clock,
            logs_dir: tmp.path().to_path_buf(),
            max_ms: 0,
            startup_timeout: Duration::from_secs(1),
        };

        let (events_tx, events_rx) = mpsc::channel();
        let thread = thread::spawn(move || {
            monitor.run(stderr, |signal| {
                if let RecordingSignal::Stopped(event) = signal {
                    let _ = events_tx.send(event);
                }
            });
        });

        let event = events_rx.recv_timeout(Duration::from_secs(8));
        if event.is_err() {
            let _ = child.lock().unwrap().kill();
        }
        let event = event.expect("no failure reported");
        thread.join().unwrap();
        assert_eq!(event.reason, "failed");
        assert!(event.error.unwrap().contains("sent nothing for 1 seconds"));
        assert!(manager.inner.lock().unwrap().recording.is_none());
        assert!(!session_dir.exists());
        assert!(child.lock().unwrap().try_wait().unwrap().is_some());
    }

    #[test]
    fn a_stuck_ffmpeg_does_not_survive_shutdown() {
        let child = Mutex::new(test_ffmpeg(&[&STALLED[..], &["-f", "null", "-"]].concat()));
        wait_or_kill(&child, Duration::from_millis(300));
        assert!(child.lock().unwrap().try_wait().unwrap().is_some());
    }

    #[test]
    fn a_take_without_extractable_audio_is_still_saved() {
        let ffmpeg = resolve_sidecar_path("ffmpeg").unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let mp4 = tmp.path().join("recording.mp4");
        let status = Command::new(&ffmpeg)
            .creation_flags(CREATE_NO_WINDOW)
            .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"])
            .arg("testsrc=s=160x120:r=15:d=2")
            .arg(&mp4)
            .status()
            .unwrap();
        assert!(status.success());

        let mut stages = Vec::new();
        let ms = finalize_take(&ffmpeg, tmp.path(), &mp4, 0, |s| stages.push(s.to_string())).unwrap();
        assert!((1_500..=2_500).contains(&ms), "{ms}");
        assert_eq!(stages.last().map(String::as_str), Some("done"));
    }

    #[test]
    fn stops_wait_for_a_start_in_flight_but_marks_do_not() {
        let manager = Arc::new(CaptureManager::new());
        let starting = manager.lock_ops();

        assert!(manager.mark_hotkey("intro").is_err());

        let (done_tx, done_rx) = mpsc::channel();
        let stopper = Arc::clone(&manager);
        let thread = thread::spawn(move || {
            stopper.stop_preview().unwrap();
            stopper.stop_mic_meter().unwrap();
            let _ = stopper.stop_recording(Channel::new(|_| Ok(())));
            done_tx.send(()).unwrap();
        });
        assert!(done_rx.recv_timeout(Duration::from_millis(200)).is_err());
        drop(starting);
        done_rx.recv_timeout(Duration::from_secs(5)).unwrap();
        thread.join().unwrap();
    }
}
