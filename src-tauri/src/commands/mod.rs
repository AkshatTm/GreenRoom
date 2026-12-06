use std::collections::BTreeMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, State};

use crate::capture::CaptureManager;
use crate::config_files::{load_configs, AppConfigs, DataDirs};
use crate::db::{
    delete_session_row, enqueue_job, get_reviews, get_session_row, insert_session,
    latest_job_for_session, latest_next_focus, list_session_summaries, overall_self_score,
    save_focus_check as db_save_focus_check, save_review_pass, set_next_focus as db_set_next_focus,
    JobInfo, NewSessionInput, ReviewRecord, SessionSummaryRow,
};
use crate::error::{AppError, AppResult};
use crate::settings::{apply_settings_patch, load_settings, AppSettings, SettingsPatch};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub dirs: DataDirs,
    pub capture: CaptureManager,
}

impl AppState {
    pub fn load_configs(&self) -> AppResult<AppConfigs> {
        load_configs(&self.dirs.config)
    }

    pub fn session_dir(&self, id: &str) -> PathBuf {
        self.dirs.sessions.join(id)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub data_dir: String,
    pub config_dir: String,
    pub encoder: String,
    pub setup_completed: bool,
    pub setup_skipped: bool,
    pub gpu_name: Option<String>,
    pub driver_version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub name: String,
    pub alt_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevicesResponse {
    pub cameras: Vec<DeviceInfo>,
    pub mics: Vec<DeviceInfo>,
    pub mic_meter_fallback: bool,
    pub camera_fallback_notice: Option<String>,
    pub mic_fallback_notice: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MicLevelSample {
    pub dbfs: f64,
    pub rms: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStopInput {
    pub topic: String,
    pub topic_category: String,
    pub research_notes: String,
    pub research_seconds: u32,
    pub target_seconds: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavingStageEvent {
    pub stage: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetail {
    pub id: String,
    pub session_number: i64,
    pub created_at: String,
    pub local_date: String,
    pub topic: String,
    pub topic_category: String,
    pub research_seconds: u32,
    pub target_seconds: u32,
    pub research_notes: String,
    pub recording_file: String,
    pub recording_abs_path: String,
    pub peaks: Vec<[f32; 2]>,
    pub recording_duration_ms: i64,
    pub intro_mark_ms: Option<i64>,
    pub conclusion_mark_ms: Option<i64>,
    pub marks_invalid: bool,
    pub camera_name: String,
    pub mic_name: String,
    pub encoder: String,
    pub status: String,
    pub previous_focus: Option<String>,
    pub focus_done: Option<String>,
    pub focus_note: Option<String>,
    pub next_focus: Option<String>,
    pub transcript_revealed_at: Option<String>,
    pub reviews: Vec<ReviewRecord>,
    pub overall_self_score: Option<i32>,
    pub job: Option<JobInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressPoint {
    pub session_number: i64,
    pub local_date: String,
    pub um_uh_per_min: Option<f64>,
    pub candidate_fillers_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub long_pause_count: Option<i64>,
    pub self_score: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressData {
    pub streak_days: i64,
    pub sessions_this_week: i64,
    pub latest_focus: Option<String>,
    pub points: Vec<ProgressPoint>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrStatus {
    pub env_ready: bool,
    pub model_ready: bool,
    pub worker_running: bool,
    pub model_loaded: bool,
    pub device: Option<String>,
    pub gpu_name: Option<String>,
    pub driver_version: Option<String>,
    pub model: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrSetupEvent {
    pub step: String,
    pub status: String,
    pub progress: Option<f64>,
    pub message: String,
    pub size_label: Option<String>,
}

fn detect_nvidia_gpu() -> (Option<String>, Option<String>) {
    let output = Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,driver_version",
            "--format=csv,noheader",
        ])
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

fn build_session_detail(state: &AppState, id: &str) -> AppResult<SessionDetail> {
    let configs = state.load_configs()?;
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let row = get_session_row(&conn, id)?;
    let reviews = get_reviews(&conn, id)?;
    let score = overall_self_score(&reviews, &configs.checklists);
    let job = latest_job_for_session(&conn, id)?;
    let session_dir = state.session_dir(id);
    let recording_abs_path = state
        .dirs
        .root
        .join(&row.recording_file)
        .to_string_lossy()
        .to_string();
    let peaks: Vec<[f32; 2]> = std::fs::read_to_string(session_dir.join("peaks.json"))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();

    Ok(SessionDetail {
        id: row.id,
        session_number: row.session_number,
        created_at: row.created_at,
        local_date: row.local_date,
        topic: row.topic,
        topic_category: row.topic_category,
        research_seconds: row.research_seconds,
        target_seconds: row.target_seconds,
        research_notes: row.research_notes,
        recording_file: row.recording_file,
        recording_abs_path,
        peaks,
        recording_duration_ms: row.recording_duration_ms,
        intro_mark_ms: row.intro_mark_ms,
        conclusion_mark_ms: row.conclusion_mark_ms,
        marks_invalid: row.marks_invalid,
        camera_name: row.camera_name,
        mic_name: row.mic_name,
        encoder: row.encoder,
        status: row.status,
        previous_focus: row.previous_focus,
        focus_done: row.focus_done,
        focus_note: row.focus_note,
        next_focus: row.next_focus,
        transcript_revealed_at: row.transcript_revealed_at,
        reviews,
        overall_self_score: score,
        job,
    })
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> AppResult<AppInfo> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let settings = load_settings(&conn)?;
    let (gpu_name, driver_version) = detect_nvidia_gpu();
    Ok(AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: state.dirs.root.to_string_lossy().to_string(),
        config_dir: state.dirs.config.to_string_lossy().to_string(),
        encoder: settings
            .encoder
            .unwrap_or_else(|| "libx264".to_string()),
        setup_completed: settings.setup_completed,
        setup_skipped: settings.setup_skipped,
        gpu_name,
        driver_version,
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    load_settings(&conn)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, patch: SettingsPatch) -> AppResult<AppSettings> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    apply_settings_patch(&conn, patch)
}

#[tauri::command]
pub fn list_devices(state: State<'_, AppState>) -> AppResult<DevicesResponse> {
    let settings = {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        load_settings(&conn)?
    };
    state.capture.list_devices(&settings)
}

#[tauri::command]
pub fn reprobe_encoder(state: State<'_, AppState>) -> AppResult<String> {
    let encoder = state.capture.probe_encoder()?;
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let _ = apply_settings_patch(
        &conn,
        SettingsPatch {
            encoder: Some(Some(encoder.clone())),
            ..Default::default()
        },
    )?;
    Ok(encoder)
}

#[tauri::command]
pub fn start_preview(
    state: State<'_, AppState>,
    on_frame: Channel<tauri::ipc::InvokeResponseBody>,
) -> AppResult<()> {
    let settings = {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        load_settings(&conn)?
    };
    state.capture.start_preview(&settings, on_frame)
}

#[tauri::command]
pub fn stop_preview(state: State<'_, AppState>) -> AppResult<()> {
    state.capture.stop_preview()
}

#[tauri::command]
pub fn start_mic_meter(
    state: State<'_, AppState>,
    on_level: Channel<MicLevelSample>,
) -> AppResult<()> {
    let settings = {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        load_settings(&conn)?
    };
    state.capture.start_mic_meter(&settings, on_level)
}

#[tauri::command]
pub fn stop_mic_meter(state: State<'_, AppState>) -> AppResult<()> {
    state.capture.stop_mic_meter()
}

#[tauri::command]
pub fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    on_frame: Channel<tauri::ipc::InvokeResponseBody>,
) -> AppResult<()> {
    let configs = state.load_configs()?;
    let settings = {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        load_settings(&conn)?
    };
    state.capture.start_recording(
        app,
        &state.dirs.sessions,
        &settings,
        configs.thresholds.max_recording_seconds,
        on_frame,
    )
}

#[tauri::command]
pub fn mark_hotkey(state: State<'_, AppState>, kind: String) -> AppResult<i64> {
    state.capture.mark_hotkey(&kind)
}

#[tauri::command]
pub fn stop_recording(
    state: State<'_, AppState>,
    input: RecordingStopInput,
    on_stage: Channel<SavingStageEvent>,
) -> AppResult<String> {
    let finished = state.capture.stop_recording(on_stage)?;
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let row = insert_session(
        &conn,
        NewSessionInput {
            id: Some(finished.session_id),
            local_date: None,
            topic: input.topic,
            topic_category: input.topic_category,
            research_seconds: input.research_seconds,
            target_seconds: input.target_seconds,
            research_notes: input.research_notes,
            recording_file: finished.recording_file,
            recording_duration_ms: finished.duration_ms,
            intro_mark_ms: finished.intro_mark_ms,
            conclusion_mark_ms: finished.conclusion_mark_ms,
            marks_invalid: finished.marks_invalid,
            camera_name: finished.camera_name,
            mic_name: finished.mic_name,
            encoder: finished.encoder,
        },
    )?;
    enqueue_job(&conn, &row.id)?;
    Ok(row.id)
}

#[tauri::command]
pub fn list_sessions(state: State<'_, AppState>) -> AppResult<Vec<SessionSummaryRow>> {
    let configs = state.load_configs()?;
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    list_session_summaries(&conn, &configs.checklists)
}

#[tauri::command]
pub fn get_session(state: State<'_, AppState>, id: String) -> AppResult<SessionDetail> {
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn save_review(
    state: State<'_, AppState>,
    id: String,
    pass: String,
    ratings: BTreeMap<String, i32>,
    notes: String,
) -> AppResult<SessionDetail> {
    let configs = state.load_configs()?;
    {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        save_review_pass(&conn, &id, &pass, &ratings, &notes, &configs.checklists)?;
    }
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn save_focus_check(
    state: State<'_, AppState>,
    id: String,
    done: String,
    note: String,
) -> AppResult<SessionDetail> {
    {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        db_save_focus_check(&conn, &id, &done, &note)?;
    }
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn get_results(state: State<'_, AppState>, id: String) -> AppResult<serde_json::Value> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let row = get_session_row(&conn, &id)?;
    if row.transcript_revealed_at.is_none() {
        return Err(AppError::locked("Complete Pass 3 to reveal results"));
    }
    Err(AppError::new("not_ready", "Transcription not finished yet"))
}

#[tauri::command]
pub fn set_next_focus(
    state: State<'_, AppState>,
    id: String,
    text: String,
) -> AppResult<SessionDetail> {
    {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        db_set_next_focus(&conn, &id, &text)?;
    }
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn retry_processing(_id: String) -> AppResult<()> {
    Ok(())
}

#[tauri::command]
pub fn build_report(_id: String) -> AppResult<String> {
    Err(AppError::new("not_ready", "Report builder arrives in Phase 5"))
}

#[tauri::command]
pub fn save_report_as(_id: String) -> AppResult<Option<String>> {
    Err(AppError::new("not_ready", "Report export arrives in Phase 5"))
}

#[tauri::command]
pub fn copy_report(_id: String) -> AppResult<()> {
    Err(AppError::new("not_ready", "Report copy arrives in Phase 5"))
}

#[tauri::command]
pub fn get_progress(state: State<'_, AppState>) -> AppResult<ProgressData> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let latest_focus = latest_next_focus(&conn)?;
    Ok(ProgressData {
        streak_days: 0,
        sessions_this_week: 0,
        latest_focus,
        points: Vec::new(),
    })
}

#[tauri::command]
pub fn delete_session(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let session_dir = state.session_dir(&id);
    if session_dir.exists() {
        trash::delete(&session_dir).map_err(|e| AppError::io(e.to_string()))?;
    }
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    delete_session_row(&conn, &id)?;
    Ok(())
}

#[tauri::command]
pub fn asr_status() -> AppResult<AsrStatus> {
    let (gpu_name, driver_version) = detect_nvidia_gpu();
    Ok(AsrStatus {
        env_ready: false,
        model_ready: false,
        worker_running: false,
        model_loaded: false,
        device: None,
        gpu_name,
        driver_version,
        model: None,
        last_error: None,
    })
}

#[tauri::command]
pub fn asr_setup(_on_event: Channel<AsrSetupEvent>) -> AppResult<()> {
    Err(AppError::asr("ASR setup arrives in Phase 4"))
}

#[tauri::command]
pub fn asr_self_test() -> AppResult<serde_json::Value> {
    Err(AppError::asr("ASR self-test arrives in Phase 4"))
}

fn open_in_explorer(path: &std::path::Path) -> AppResult<()> {
    Command::new("explorer")
        .arg(path)
        .spawn()
        .map_err(AppError::io)?;
    Ok(())
}

#[tauri::command]
pub fn open_data_folder(state: State<'_, AppState>) -> AppResult<()> {
    open_in_explorer(&state.dirs.root)
}

#[tauri::command]
pub fn open_config_folder(state: State<'_, AppState>) -> AppResult<()> {
    open_in_explorer(&state.dirs.config)
}

#[tauri::command]
pub fn open_session_folder(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let dir = state.session_dir(&id);
    if !dir.exists() {
        return Err(AppError::not_found("Session folder does not exist"));
    }
    open_in_explorer(&dir)
}

#[tauri::command]
pub fn open_windows_privacy_settings(kind: String) -> AppResult<()> {
    let uri = match kind.as_str() {
        "camera" => "ms-settings:privacy-webcam",
        "microphone" => "ms-settings:privacy-microphone",
        _ => return Err(AppError::invalid_input("Unknown privacy setting kind")),
    };
    Command::new("cmd")
        .args(["/C", "start", "", uri])
        .spawn()
        .map_err(AppError::io)?;
    Ok(())
}
