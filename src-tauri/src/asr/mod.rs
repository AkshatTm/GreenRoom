use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError, TryLockError};
use std::thread;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use uuid::Uuid;

use crate::capture::devices::{resolve_sidecar_path, CREATE_NO_WINDOW};
use crate::commands::{AsrSetupEvent, AsrStatus};
use crate::config_files::DataDirs;
use crate::error::{AppError, AppResult};
use crate::metrics::{TranscriptSegment, WordTiming};

const ASR_PYPROJECT: &str = include_str!("../../../asr/pyproject.toml");
const ASR_UV_LOCK: &str = include_str!("../../../asr/uv.lock");
const ASR_PYTHON_VERSION: &str = include_str!("../../../asr/.python-version");
const ASR_INIT_PY: &str = include_str!("../../../asr/greenroom_asr/__init__.py");
const ASR_BACKEND_PY: &str = include_str!("../../../asr/greenroom_asr/backend.py");
const ASR_PROTOCOL_PY: &str = include_str!("../../../asr/greenroom_asr/protocol.py");
const ASR_WORKER_PY: &str = include_str!("../../../asr/greenroom_asr/worker.py");
const SELFTEST_WAV: &[u8] = include_bytes!("../../resources/selftest.wav");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrSelfTestResult {
    pub passed: bool,
    pub device: String,
    pub model: String,
    pub dtype: String,
    pub seconds: f64,
    pub words: Vec<WordTiming>,
    pub transcript_text: String,
}

#[derive(Debug, Clone)]
pub struct TranscriptionOutput {
    pub words: Vec<WordTiming>,
    pub segments: Vec<TranscriptSegment>,
    pub device: String,
    pub model: String,
    pub dtype: String,
    pub seconds: f64,
}

#[derive(Debug, Deserialize)]
struct WorkerMessage {
    #[serde(rename = "type")]
    msg_type: String,
    device: Option<String>,
    gpu: Option<String>,
    model_loaded: Option<bool>,
    model: Option<String>,
    dtype: Option<String>,
    seconds: Option<f64>,
    stage: Option<String>,
    elapsed_s: Option<f64>,
    words: Option<Vec<WordTiming>>,
    segments: Option<Vec<TranscriptSegment>>,
    code: Option<String>,
    message: Option<String>,
}

pub fn uv_env_vars(dirs: &DataDirs) -> Vec<(String, String)> {
    vec![
        (
            "UV_CACHE_DIR".to_string(),
            dirs.uv_cache.to_string_lossy().to_string(),
        ),
        (
            "UV_PYTHON_INSTALL_DIR".to_string(),
            dirs.uv_python.to_string_lossy().to_string(),
        ),
        ("UV_PYTHON_PREFERENCE".to_string(), "only-managed".to_string()),
        (
            "HF_HOME".to_string(),
            dirs.models.to_string_lossy().to_string(),
        ),
    ]
}

pub fn has_cached_models(dirs: &DataDirs) -> bool {
    let hub_dir = dirs.models.join("hub");
    let Ok(entries) = fs::read_dir(&hub_dir) else {
        return false;
    };
    entries
        .flatten()
        .any(|entry| entry.file_name().to_string_lossy().starts_with("models--"))
}

pub fn worker_env_vars(dirs: &DataDirs, offline: bool) -> Vec<(String, String)> {
    let mut vars = vec![
        (
            "HF_HOME".to_string(),
            dirs.models.to_string_lossy().to_string(),
        ),
        ("PYTHONUNBUFFERED".to_string(), "1".to_string()),
    ];
    if offline {
        vars.push(("HF_HUB_OFFLINE".to_string(), "1".to_string()));
        vars.push(("TRANSFORMERS_OFFLINE".to_string(), "1".to_string()));
    }
    vars
}

struct WorkerProcess {
    child: Arc<Mutex<Child>>,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    loaded_model: Option<String>,
    loaded_device: Option<String>,
    offline: bool,
}

fn has_exited(child: &Mutex<Child>) -> bool {
    let mut child = child.lock().unwrap_or_else(PoisonError::into_inner);
    !matches!(child.try_wait(), Ok(None))
}

fn kill_child(child: &Mutex<Child>) {
    let mut child = child.lock().unwrap_or_else(PoisonError::into_inner);
    let _ = child.kill();
    let _ = child.wait();
}

impl WorkerProcess {
    fn shutdown(mut self) {
        let req = serde_json::json!({
            "id": Uuid::new_v4().to_string(),
            "type": "shutdown"
        });
        let _ = writeln!(self.stdin, "{req}");
        let _ = self.stdin.flush();
        kill_child(&self.child);
    }
}

pub struct AsrManager {
    worker: Mutex<Option<WorkerProcess>>,
    live_child: Mutex<Option<Arc<Mutex<Child>>>>,
    exiting: AtomicBool,
    last_error: Mutex<Option<String>>,
}

impl Default for AsrManager {
    fn default() -> Self {
        Self::new()
    }
}

impl AsrManager {
    pub fn new() -> Self {
        Self {
            worker: Mutex::new(None),
            live_child: Mutex::new(None),
            exiting: AtomicBool::new(false),
            last_error: Mutex::new(None),
        }
    }

    pub fn detect_nvidia_gpu() -> (Option<String>, Option<String>) {
        let output = Command::new("nvidia-smi")
            .creation_flags(CREATE_NO_WINDOW)
            .args(["--query-gpu=name,driver_version", "--format=csv,noheader"])
            .output();
        let Ok(out) = output else {
            return (None, None);
        };
        if !out.status.success() {
            return (None, None);
        }
        let text = String::from_utf8_lossy(&out.stdout);
        let Some(line) = text.lines().next() else {
            return (None, None);
        };
        let mut parts = line.split(',').map(|s| s.trim().to_string());
        (parts.next(), parts.next())
    }

    pub fn venv_python_path(dirs: &DataDirs) -> PathBuf {
        dirs.asr_env.join(".venv").join("Scripts").join("python.exe")
    }

    pub fn sync_worker_sources(dirs: &DataDirs) -> AppResult<()> {
        let pkg_dir = dirs.asr_env.join("greenroom_asr");
        fs::create_dir_all(&pkg_dir)?;
        fs::write(dirs.asr_env.join("pyproject.toml"), ASR_PYPROJECT)?;
        fs::write(dirs.asr_env.join("uv.lock"), ASR_UV_LOCK)?;
        fs::write(dirs.asr_env.join(".python-version"), ASR_PYTHON_VERSION)?;
        fs::write(pkg_dir.join("__init__.py"), ASR_INIT_PY)?;
        fs::write(pkg_dir.join("backend.py"), ASR_BACKEND_PY)?;
        fs::write(pkg_dir.join("protocol.py"), ASR_PROTOCOL_PY)?;
        fs::write(pkg_dir.join("worker.py"), ASR_WORKER_PY)?;
        Ok(())
    }

    pub fn ensure_selftest_wav(dirs: &DataDirs) -> AppResult<PathBuf> {
        let path = dirs.root.join("selftest.wav");
        if !path.is_file() {
            fs::write(&path, SELFTEST_WAV)?;
        }
        Ok(path)
    }

    pub fn append_log(dirs: &DataDirs, line: &str) {
        let log_path = dirs.logs.join("asr.log");
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
            let _ = writeln!(file, "[{}] {line}", Utc::now().to_rfc3339());
        }
    }

    pub fn status(&self, dirs: &DataDirs) -> AppResult<AsrStatus> {
        let env_ready = Self::venv_python_path(dirs).is_file();
        let model_ready = has_cached_models(dirs);
        let (gpu_name, driver_version) = Self::detect_nvidia_gpu();
        let last_error = self.last_error.lock().ok().and_then(|g| g.clone());

        let mut guard = match self.worker.try_lock() {
            Ok(guard) => guard,
            Err(TryLockError::WouldBlock) => {
                return Ok(AsrStatus {
                    env_ready,
                    model_ready,
                    worker_running: true,
                    model_loaded: model_ready,
                    device: Some(if gpu_name.is_some() { "cuda" } else { "cpu" }.to_string()),
                    gpu_name,
                    driver_version,
                    model: None,
                    last_error,
                });
            }
            Err(TryLockError::Poisoned(e)) => return Err(AppError::asr(e.to_string())),
        };

        if let Some(ref mut proc) = *guard {
            if has_exited(&proc.child) {
                *guard = None;
            } else {
                let req = serde_json::json!({
                    "id": Uuid::new_v4().to_string(),
                    "type": "ping"
                });
                if let Ok(resp) = send_and_wait(proc, &req, &mut |_, _| {}) {
                    return Ok(AsrStatus {
                        env_ready,
                        model_ready: model_ready || resp.model_loaded.unwrap_or(false),
                        worker_running: true,
                        model_loaded: resp.model_loaded.unwrap_or(false),
                        device: resp.device,
                        gpu_name: resp.gpu.or(gpu_name),
                        driver_version,
                        model: resp.model,
                        last_error,
                    });
                }
                *guard = None;
            }
        }

        Ok(AsrStatus {
            env_ready,
            model_ready,
            worker_running: false,
            model_loaded: false,
            device: if gpu_name.is_some() {
                Some("cuda".to_string())
            } else {
                Some("cpu".to_string())
            },
            gpu_name,
            driver_version,
            model: None,
            last_error,
        })
    }

    fn ensure_worker_locked<'a>(
        &self,
        guard: &'a mut Option<WorkerProcess>,
        dirs: &DataDirs,
        offline: bool,
    ) -> AppResult<&'a mut WorkerProcess> {
        let alive_matching = match guard.as_mut() {
            Some(proc) => proc.offline == offline && !has_exited(&proc.child),
            None => false,
        };
        if alive_matching {
            return Ok(guard.as_mut().unwrap());
        }
        if let Some(prev) = guard.take() {
            prev.shutdown();
        }

        Self::sync_worker_sources(dirs)?;
        let python = Self::venv_python_path(dirs);
        if !python.is_file() {
            return Err(AppError::asr(
                "Transcription environment is not set up yet. Open Setup to install it.",
            ));
        }

        let mut cmd = Command::new(&python);
        cmd.creation_flags(CREATE_NO_WINDOW)
            .current_dir(&dirs.asr_env);
        for (key, value) in worker_env_vars(dirs, offline) {
            cmd.env(key, value);
        }
        let mut child = cmd
            .args(["-m", "greenroom_asr.worker"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| AppError::asr(format!("Failed to start ASR worker: {e}")))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| AppError::asr("ASR worker stdin unavailable"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AppError::asr("ASR worker stdout unavailable"))?;
        let stderr = child.stderr.take();

        if let Some(err_stream) = stderr {
            let log_dirs = dirs.clone();
            thread::spawn(move || {
                let reader = BufReader::new(err_stream);
                for line in reader.lines().map_while(Result::ok) {
                    if !line.trim().is_empty() {
                        Self::append_log(&log_dirs, &format!("worker stderr: {line}"));
                    }
                }
            });
        }

        let child = self.register_child(child)?;
        *guard = Some(WorkerProcess {
            child,
            stdin,
            stdout: BufReader::new(stdout),
            loaded_model: None,
            loaded_device: None,
            offline,
        });
        Ok(guard.as_mut().unwrap())
    }

    pub fn load_model<F>(
        &self,
        dirs: &DataDirs,
        model: &str,
        device: &str,
        on_progress: F,
    ) -> AppResult<(String, String)>
    where
        F: FnMut(&str, f64),
    {
        self.load_model_with_mode(dirs, model, device, has_cached_models(dirs), on_progress)
    }

    fn load_model_with_mode<F>(
        &self,
        dirs: &DataDirs,
        model: &str,
        device: &str,
        offline: bool,
        mut on_progress: F,
    ) -> AppResult<(String, String)>
    where
        F: FnMut(&str, f64),
    {
        let mut guard = self
            .worker
            .lock()
            .map_err(|e| AppError::asr(e.to_string()))?;
        let proc = self.ensure_worker_locked(&mut guard, dirs, offline)?;
        let req = serde_json::json!({
            "id": Uuid::new_v4().to_string(),
            "type": "load",
            "model": model,
            "device": device
        });
        let resp = match send_and_wait(proc, &req, &mut on_progress) {
            Ok(msg) => msg,
            Err(err) => {
                if let Ok(mut e) = self.last_error.lock() {
                    *e = Some(err.to_string());
                }
                *guard = None;
                return Err(err);
            }
        };
        let actual_device = resp.device.unwrap_or_else(|| device.to_string());
        let actual_model = resp.model.unwrap_or_else(|| model.to_string());
        proc.loaded_device = Some(actual_device.clone());
        proc.loaded_model = Some(actual_model.clone());
        if let Ok(mut e) = self.last_error.lock() {
            *e = None;
        }
        Ok((actual_device, actual_model))
    }

    pub fn transcribe_wav<F>(
        &self,
        dirs: &DataDirs,
        model: &str,
        device: &str,
        wav_path: &Path,
        mut on_progress: F,
    ) -> AppResult<TranscriptionOutput>
    where
        F: FnMut(&str, f64),
    {
        let mut guard = self
            .worker
            .lock()
            .map_err(|e| AppError::asr(e.to_string()))?;
        let offline = has_cached_models(dirs);
        let proc = self.ensure_worker_locked(&mut guard, dirs, offline)?;
        if proc.loaded_model.as_deref() != Some(model)
            || proc.loaded_device.as_deref() != Some(device)
        {
            let load_req = serde_json::json!({
                "id": Uuid::new_v4().to_string(),
                "type": "load",
                "model": model,
                "device": device
            });
            let load_resp = match send_and_wait(proc, &load_req, &mut on_progress) {
                Ok(msg) => msg,
                Err(err) => {
                    *guard = None;
                    return Err(err);
                }
            };
            proc.loaded_device = load_resp.device.or_else(|| Some(device.to_string()));
            proc.loaded_model = load_resp.model.or_else(|| Some(model.to_string()));
        }

        let req = serde_json::json!({
            "id": Uuid::new_v4().to_string(),
            "type": "transcribe",
            "wav": wav_path.to_string_lossy().to_string(),
            "language": "en"
        });
        let resp = match send_and_wait(proc, &req, &mut on_progress) {
            Ok(msg) => msg,
            Err(err) => {
                if let Ok(mut e) = self.last_error.lock() {
                    *e = Some(err.to_string());
                }
                if err.code() != "bad_audio" {
                    *guard = None;
                }
                return Err(err);
            }
        };

        let out_device = resp.device.unwrap_or_else(|| device.to_string());
        let out_model = resp.model.unwrap_or_else(|| model.to_string());
        proc.loaded_device = Some(out_device.clone());
        proc.loaded_model = Some(out_model.clone());

        Ok(TranscriptionOutput {
            words: resp.words.unwrap_or_default(),
            segments: resp.segments.unwrap_or_default(),
            device: out_device,
            model: out_model,
            dtype: resp.dtype.unwrap_or_else(|| "float16".to_string()),
            seconds: resp.seconds.unwrap_or(0.0),
        })
    }

    pub fn self_test(
        &self,
        dirs: &DataDirs,
        model: &str,
        device: &str,
    ) -> AppResult<AsrSelfTestResult> {
        let wav = Self::ensure_selftest_wav(dirs)?;
        let output = self.transcribe_wav(dirs, model, device, &wav, |_, _| {})?;
        let transcript_text = output
            .words
            .iter()
            .map(|w| w.word.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        let passed = !output.words.is_empty();
        if !passed {
            return Err(AppError::asr(
                "Self-test returned no words with timestamps",
            ));
        }
        Ok(AsrSelfTestResult {
            passed,
            device: output.device,
            model: output.model,
            dtype: output.dtype,
            seconds: output.seconds,
            words: output.words,
            transcript_text,
        })
    }

    pub fn run_setup(
        &self,
        dirs: &DataDirs,
        model: &str,
        preferred_device: &str,
        on_event: &Channel<AsrSetupEvent>,
    ) -> AppResult<AsrSelfTestResult> {
        let (gpu_name, driver_version) = Self::detect_nvidia_gpu();
        let target_device = if preferred_device == "cuda" && gpu_name.is_some() {
            "cuda"
        } else {
            "cpu"
        };

        if let Some(ref gpu) = gpu_name {
            let drv = driver_version.as_deref().unwrap_or("unknown");
            let _ = on_event.send(AsrSetupEvent {
                step: "driver".to_string(),
                status: "done".to_string(),
                progress: Some(1.0),
                message: format!("{gpu} (driver {drv})"),
                size_label: None,
            });
        } else {
            let _ = on_event.send(AsrSetupEvent {
                step: "driver".to_string(),
                status: "warning".to_string(),
                progress: Some(1.0),
                message: "No NVIDIA GPU found — transcription will use the CPU (slow)".to_string(),
                size_label: None,
            });
        }

        let _ = on_event.send(AsrSetupEvent {
            step: "env".to_string(),
            status: "running".to_string(),
            progress: Some(0.15),
            message: "Syncing Python 3.11 and CUDA packages with uv…".to_string(),
            size_label: Some("~2.8 GB".to_string()),
        });

        Self::sync_worker_sources(dirs)?;
        let uv = resolve_sidecar_path("uv")?;
        let mut sync_cmd = Command::new(&uv);
        sync_cmd
            .creation_flags(CREATE_NO_WINDOW)
            .current_dir(&dirs.asr_env);
        for (key, value) in uv_env_vars(dirs) {
            sync_cmd.env(key, value);
        }
        let sync_out = sync_cmd
            .args(["sync", "--frozen", "--no-dev"])
            .output()
            .map_err(|e| AppError::asr(format!("Failed to run uv sync: {e}")))?;
        if !sync_out.status.success() {
            let stderr = String::from_utf8_lossy(&sync_out.stderr);
            Self::append_log(dirs, &format!("uv sync failed: {stderr}"));
            let _ = on_event.send(AsrSetupEvent {
                step: "env".to_string(),
                status: "error".to_string(),
                progress: None,
                message: format!("Environment setup failed: {stderr}"),
                size_label: None,
            });
            return Err(AppError::asr(format!("uv sync failed: {stderr}")));
        }

        let _ = on_event.send(AsrSetupEvent {
            step: "env".to_string(),
            status: "done".to_string(),
            progress: Some(1.0),
            message: "Python environment ready".to_string(),
            size_label: Some("~2.8 GB".to_string()),
        });

        let _ = on_event.send(AsrSetupEvent {
            step: "model".to_string(),
            status: "running".to_string(),
            progress: Some(0.25),
            message: format!("Downloading and loading CrisperWhisper 2.0 {model}…"),
            size_label: Some("~1.6 GB".to_string()),
        });

        let (actual_device, actual_model) =
            self.load_model_with_mode(dirs, model, target_device, false, |_, elapsed| {
                let est = (elapsed / 45.0).min(0.95);
                let _ = on_event.send(AsrSetupEvent {
                    step: "model".to_string(),
                    status: "running".to_string(),
                    progress: Some(est.max(0.25)),
                    message: format!("Loading CrisperWhisper 2.0 {model} ({elapsed:.0} s)…"),
                    size_label: Some("~1.6 GB".to_string()),
                });
            })?;

        self.shutdown();

        let _ = on_event.send(AsrSetupEvent {
            step: "model".to_string(),
            status: "done".to_string(),
            progress: Some(1.0),
            message: format!("CrisperWhisper 2.0 {actual_model} ready on {actual_device}"),
            size_label: Some("~1.6 GB".to_string()),
        });

        let _ = on_event.send(AsrSetupEvent {
            step: "selftest".to_string(),
            status: "running".to_string(),
            progress: Some(0.5),
            message: "Running self-test on bundled 5-second clip…".to_string(),
            size_label: None,
        });

        let test_res = self.self_test(dirs, &actual_model, &actual_device)?;
        let _ = on_event.send(AsrSetupEvent {
            step: "selftest".to_string(),
            status: "done".to_string(),
            progress: Some(1.0),
            message: format!(
                "Passed on {} ({}) in {:.1} s — \"{}\"",
                test_res.device, test_res.model, test_res.seconds, test_res.transcript_text
            ),
            size_label: None,
        });

        let _ = on_event.send(AsrSetupEvent {
            step: "done".to_string(),
            status: "done".to_string(),
            progress: Some(1.0),
            message: "Setup complete".to_string(),
            size_label: None,
        });

        Ok(test_res)
    }

    fn register_child(&self, child: Child) -> AppResult<Arc<Mutex<Child>>> {
        let child = Arc::new(Mutex::new(child));
        let mut live = self
            .live_child
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if self.is_exiting() {
            kill_child(&child);
            return Err(AppError::asr("Green Room is closing"));
        }
        *live = Some(Arc::clone(&child));
        Ok(child)
    }

    pub fn is_exiting(&self) -> bool {
        self.exiting.load(Ordering::SeqCst)
    }

    pub fn cancel_transcription(&self) {
        let live = self
            .live_child
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take();
        if let Some(child) = live {
            kill_child(&child);
        }
    }

    pub fn kill_for_exit(&self) {
        let live = {
            let mut live = self
                .live_child
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            self.exiting.store(true, Ordering::SeqCst);
            live.take()
        };
        if let Some(child) = live {
            kill_child(&child);
        }
    }

    pub fn release_if_idle(&self) {
        if let Ok(mut guard) = self.worker.try_lock() {
            if let Some(proc) = guard.take() {
                proc.shutdown();
            }
        }
    }

    pub fn shutdown(&self) {
        if let Ok(mut guard) = self.worker.lock() {
            if let Some(proc) = guard.take() {
                proc.shutdown();
            }
        }
    }
}

#[repr(C)]
struct MemoryStatus {
    length: u32,
    load: u32,
    total_physical: u64,
    rest: [u64; 6],
}

#[link(name = "kernel32")]
extern "system" {
    fn GlobalMemoryStatusEx(status: *mut MemoryStatus) -> i32;
}

pub fn total_memory_bytes() -> u64 {
    let mut status = MemoryStatus {
        length: std::mem::size_of::<MemoryStatus>() as u32,
        load: 0,
        total_physical: 0,
        rest: [0; 6],
    };
    if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
        return 0;
    }
    status.total_physical
}

pub fn default_transcription(total_bytes: u64) -> bool {
    total_bytes >= 11 * 1024 * 1024 * 1024
}

fn send_and_wait<F>(
    proc: &mut WorkerProcess,
    request: &serde_json::Value,
    on_progress: &mut F,
) -> AppResult<WorkerMessage>
where
    F: FnMut(&str, f64),
{
    let serialized = serde_json::to_string(request)?;
    writeln!(proc.stdin, "{serialized}").map_err(AppError::io)?;
    proc.stdin.flush().map_err(AppError::io)?;

    let mut line = String::new();
    loop {
        line.clear();
        let read = proc.stdout.read_line(&mut line).map_err(AppError::io)?;
        if read == 0 {
            return Err(AppError::asr("ASR worker exited unexpectedly"));
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let parsed: WorkerMessage = serde_json::from_str(trimmed)
            .map_err(|e| AppError::asr(format!("Invalid worker response: {e}")))?;
        match parsed.msg_type.as_str() {
            "progress" => {
                on_progress(
                    parsed.stage.as_deref().unwrap_or("transcribing"),
                    parsed.elapsed_s.unwrap_or(0.0),
                );
            }
            "error" => {
                let code = parsed.code.as_deref().unwrap_or("internal");
                let msg = parsed
                    .message
                    .unwrap_or_else(|| "ASR worker returned an error".to_string());
                let static_code = match code {
                    "oom" => "oom",
                    "model_missing" => "model_missing",
                    "bad_audio" => "bad_audio",
                    _ => "asr_error",
                };
                return Err(AppError::new(static_code, msg));
            }
            "pong" | "result" => return Ok(parsed),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config_files::ensure_data_dirs;
    use tempfile::tempdir;

    #[test]
    fn uv_env_vars_stay_inside_data_dir() {
        let tmp = tempdir().unwrap();
        let dirs = ensure_data_dirs(tmp.path()).unwrap();
        let vars: std::collections::BTreeMap<String, String> =
            uv_env_vars(&dirs).into_iter().collect();
        assert_eq!(
            vars.get("UV_CACHE_DIR").map(String::as_str),
            Some(dirs.uv_cache.to_string_lossy().as_ref())
        );
        assert_eq!(
            vars.get("UV_PYTHON_INSTALL_DIR").map(String::as_str),
            Some(dirs.uv_python.to_string_lossy().as_ref())
        );
        assert_eq!(
            vars.get("UV_PYTHON_PREFERENCE").map(String::as_str),
            Some("only-managed")
        );
        assert_eq!(
            vars.get("HF_HOME").map(String::as_str),
            Some(dirs.models.to_string_lossy().as_ref())
        );
    }

    #[test]
    fn worker_env_vars_toggle_offline_flags_and_detect_cached_models() {
        let tmp = tempdir().unwrap();
        let dirs = ensure_data_dirs(tmp.path()).unwrap();
        assert!(!has_cached_models(&dirs));
        let online: std::collections::BTreeMap<String, String> =
            worker_env_vars(&dirs, false).into_iter().collect();
        assert!(!online.contains_key("HF_HUB_OFFLINE"));
        assert!(!online.contains_key("TRANSFORMERS_OFFLINE"));

        fs::create_dir_all(dirs.models.join("hub").join("models--nyrahealth--CrisperWhisper"))
            .unwrap();
        assert!(has_cached_models(&dirs));
        let offline: std::collections::BTreeMap<String, String> =
            worker_env_vars(&dirs, true).into_iter().collect();
        assert_eq!(offline.get("HF_HUB_OFFLINE").map(String::as_str), Some("1"));
        assert_eq!(
            offline.get("TRANSFORMERS_OFFLINE").map(String::as_str),
            Some("1")
        );
    }

    fn silent_worker(manager: &AsrManager) -> WorkerProcess {
        let mut child = Command::new(resolve_sidecar_path("ffmpeg").unwrap())
            .creation_flags(CREATE_NO_WINDOW)
            .args(["-hide_banner", "-loglevel", "quiet", "-f", "rawvideo"])
            .args(["-pix_fmt", "yuv420p", "-s", "64x64", "-i", "pipe:0", "-f", "null", "-"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let stdin = child.stdin.take().unwrap();
        let stdout = BufReader::new(child.stdout.take().unwrap());
        WorkerProcess {
            child: manager.register_child(child).unwrap(),
            stdin,
            stdout,
            loaded_model: None,
            loaded_device: None,
            offline: false,
        }
    }

    #[test]
    fn closing_the_app_does_not_wait_for_a_transcription() {
        let manager = Arc::new(AsrManager::new());
        *manager.worker.lock().unwrap() = Some(silent_worker(&manager));
        let child = Arc::clone(&manager.worker.lock().unwrap().as_ref().unwrap().child);

        let (locked_tx, locked_rx) = std::sync::mpsc::channel();
        let busy = Arc::clone(&manager);
        let transcribing = thread::spawn(move || {
            let mut guard = busy.worker.lock().unwrap();
            locked_tx.send(()).unwrap();
            let request = serde_json::json!({ "type": "ping" });
            send_and_wait(guard.as_mut().unwrap(), &request, &mut |_, _| {}).is_err()
        });
        locked_rx.recv().unwrap();

        let (done_tx, done_rx) = std::sync::mpsc::channel();
        let closing = Arc::clone(&manager);
        thread::spawn(move || {
            closing.kill_for_exit();
            done_tx.send(()).unwrap();
        });
        let closed = done_rx.recv_timeout(std::time::Duration::from_secs(4));
        if closed.is_err() {
            kill_child(&child);
        }
        assert!(closed.is_ok());
        assert!(transcribing.join().unwrap());
        assert!(has_exited(&child));
        assert!(manager.is_exiting());
    }

    #[test]
    fn cancelling_a_transcription_leaves_the_manager_usable() {
        let manager = Arc::new(AsrManager::new());
        *manager.worker.lock().unwrap() = Some(silent_worker(&manager));
        let child = Arc::clone(&manager.worker.lock().unwrap().as_ref().unwrap().child);

        manager.cancel_transcription();
        assert!(has_exited(&child));
        assert!(!manager.is_exiting());

        let next = silent_worker(&manager);
        assert!(!has_exited(&next.child));
        manager.cancel_transcription();
        assert!(has_exited(&next.child));
    }

    #[test]
    fn status_answers_while_the_worker_is_busy() {
        let tmp = tempdir().unwrap();
        let dirs = ensure_data_dirs(tmp.path()).unwrap();
        let manager = Arc::new(AsrManager::new());
        let held = manager.worker.lock().unwrap();

        let (done_tx, done_rx) = std::sync::mpsc::channel();
        let asking = Arc::clone(&manager);
        thread::spawn(move || {
            let _ = done_tx.send(asking.status(&dirs));
        });
        let status = done_rx.recv_timeout(std::time::Duration::from_secs(5));
        drop(held);
        assert!(status.expect("status blocked").unwrap().worker_running);
    }
}
