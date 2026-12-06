use std::collections::BTreeMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::asr::{AsrManager, AsrSelfTestResult};
use crate::capture::CaptureManager;
use crate::config_files::{load_configs, AppConfigs, DataDirs};
use crate::db::{
    delete_session_row, enqueue_job, get_reviews, get_session_row, insert_session,
    latest_job_for_session, list_session_summaries, mark_session_exported, overall_self_score,
    save_focus_check as db_save_focus_check, save_review_pass, set_next_focus as db_set_next_focus,
    JobInfo, NewSessionInput, ReviewRecord, SessionSummaryRow,
};
use crate::error::{AppError, AppResult};
use crate::jobs::{load_session_results, JobQueue, SessionResults};
use crate::progress::load_progress_data;
use crate::report::{build_and_write_report, copy_text_to_windows_clipboard};
use crate::settings::{apply_settings_patch, load_settings, AppSettings, SettingsPatch};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub dirs: DataDirs,
    pub capture: CaptureManager,
    pub asr: AsrManager,
    pub jobs: JobQueue,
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
    let (gpu_name, driver_version) = AsrManager::detect_nvidia_gpu();
    Ok(AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: state.dirs.root.to_string_lossy().to_string(),
        config_dir: state.dirs.config.to_string_lossy().to_string(),
        encoder: settings.encoder.unwrap_or_else(|| "libx264".to_string()),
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
pub async fn stop_recording(
    app: AppHandle,
    input: RecordingStopInput,
    on_stage: Channel<SavingStageEvent>,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let finished = state.capture.stop_recording(on_stage)?;
        let session_id = {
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
            row.id
        };
        state.jobs.wake();
        Ok(session_id)
    })
    .await
    .map_err(|e| AppError::capture(e.to_string()))?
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
pub fn get_results(state: State<'_, AppState>, id: String) -> AppResult<SessionResults> {
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let row = get_session_row(&conn, &id)?;
    if row.transcript_revealed_at.is_none() {
        return Err(AppError::locked("Complete Pass 3 to reveal results"));
    }
    let settings = load_settings(&conn)?;
    let session_dir = state.session_dir(&id);
    load_session_results(&conn, &session_dir, &id, &settings.asr_device)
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
pub fn retry_processing(state: State<'_, AppState>, id: String) -> AppResult<()> {
    {
        let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        let _ = get_session_row(&conn, &id)?;
        enqueue_job(&conn, &id)?;
    }
    state.jobs.wake();
    Ok(())
}

#[tauri::command]
pub fn build_report(state: State<'_, AppState>, id: String) -> AppResult<String> {
    let configs = state.load_configs()?;
    let session_dir = state.session_dir(&id);
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    build_and_write_report(&conn, &session_dir, &id, &configs)
}

#[tauri::command]
pub async fn save_report_as(app: AppHandle, id: String) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let configs = state.load_configs()?;
        let session_dir = state.session_dir(&id);
        let (report_md, session_number) = {
            let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
            let row = get_session_row(&conn, &id)?;
            let md = build_and_write_report(&conn, &session_dir, &id, &configs)?;
            (md, row.session_number)
        };

        let file_name = format!("speakmirror-session-{session_number}.md");
        let chosen = app
            .dialog()
            .file()
            .set_title("Save speech session report")
            .set_file_name(&file_name)
            .add_filter("Markdown", &["md"])
            .blocking_save_file();

        let Some(file_path) = chosen else {
            return Ok(None);
        };
        let path_buf = file_path
            .into_path()
            .map_err(|e| AppError::io(e.to_string()))?;
        std::fs::write(&path_buf, report_md)?;
        {
            let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
            mark_session_exported(&conn, &id)?;
        }
        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| AppError::io(e.to_string()))?
}

#[tauri::command]
pub fn copy_report(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let configs = state.load_configs()?;
    let session_dir = state.session_dir(&id);
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    let report_md = build_and_write_report(&conn, &session_dir, &id, &configs)?;
    copy_text_to_windows_clipboard(&report_md)?;
    mark_session_exported(&conn, &id)?;
    Ok(())
}

#[tauri::command]
pub fn get_progress(state: State<'_, AppState>) -> AppResult<ProgressData> {
    let configs = state.load_configs()?;
    let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
    load_progress_data(&conn, &configs.checklists, None)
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
pub async fn asr_status(app: AppHandle) -> AppResult<AsrStatus> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        state.asr.status(&state.dirs)
    })
    .await
    .map_err(|e| AppError::asr(e.to_string()))?
}

#[tauri::command]
pub async fn asr_setup(
    app: AppHandle,
    on_event: Channel<AsrSetupEvent>,
) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let settings = {
            let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
            load_settings(&conn)?
        };
        let _ = state.asr.run_setup(
            &state.dirs,
            &settings.asr_model,
            &settings.asr_device,
            &on_event,
        )?;
        {
            let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
            let _ = apply_settings_patch(
                &conn,
                SettingsPatch {
                    setup_completed: Some(true),
                    setup_skipped: Some(false),
                    ..Default::default()
                },
            )?;
        }
        if let Ok(status) = state.asr.status(&state.dirs) {
            let _ = app.emit("asr://status", status);
        }
        state.jobs.wake();
        Ok(())
    })
    .await
    .map_err(|e| AppError::asr(e.to_string()))?
}

#[tauri::command]
pub async fn asr_self_test(app: AppHandle) -> AppResult<AsrSelfTestResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let settings = {
            let conn = state.db.lock().map_err(|e| AppError::db(e.to_string()))?;
            load_settings(&conn)?
        };
        state
            .asr
            .self_test(&state.dirs, &settings.asr_model, &settings.asr_device)
    })
    .await
    .map_err(|e| AppError::asr(e.to_string()))?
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
