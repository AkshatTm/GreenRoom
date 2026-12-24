use std::collections::BTreeMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::asr::{AsrManager, AsrSelfTestResult};
use crate::capture::CaptureManager;
use crate::config_files::{load_configs_with_logs, AppConfigs, DataDirs, RubricBundle, TOPIC_CATEGORIES};
use crate::db::{
    delete_session_row, enqueue_job, get_reviews, get_session_row, insert_session,
    latest_job_for_session, list_legacy_session_ids, list_session_summaries, mark_session_exported,
    overall_self_score, save_focus_check as db_save_focus_check, save_review_pass,
    set_next_focus as db_set_next_focus, JobInfo, NewSessionInput, ReviewRecord,
    SessionSummaryRow,
};
use crate::error::{AppError, AppResult};
use crate::jobs::{
    is_session_processing, load_session_results, retry_session, JobQueue, SessionResults,
};
use crate::migration::MigrationStatus;
use crate::pack::{write_evaluator_pack, PackExportResult};
use crate::progress::load_progress_data;
use crate::report::{build_and_write_report, copy_text_to_windows_clipboard};
use crate::settings::{apply_settings_patch, load_settings, AppSettings, SettingsPatch};
use crate::sync::{
    ensure_recorded_here, export_sessions, import_session, recording_abs_path, SyncSession,
};
use crate::topics::{
    active_cycle_and_used, consume_offered_skips, draw_topic as topics_draw_topic,
    get_topic_state as topics_get_topic_state, parse_plan_line, CategoryCoverage, TopicState,
};

pub struct AppState {
    pub db: Mutex<Option<Connection>>,
    pub dirs: DataDirs,
    pub capture: CaptureManager,
    pub asr: AsrManager,
    pub jobs: JobQueue,
    pub migration: Mutex<MigrationStatus>,
}

impl AppState {
    pub fn with_db<T, F>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&Connection) -> AppResult<T>,
    {
        let guard = self.db.lock().map_err(|e| AppError::db(e.to_string()))?;
        let conn = guard
            .as_ref()
            .ok_or_else(|| AppError::new("migrating", "Data migration is still in progress"))?;
        f(conn)
    }

    pub fn load_configs(&self) -> AppResult<AppConfigs> {
        load_configs_with_logs(&self.dirs.config, Some(&self.dirs.logs))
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
    pub config_fallback_notices: Vec<String>,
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
    #[serde(default)]
    pub topic_source: Option<String>,
    #[serde(default)]
    pub topic_id: Option<String>,
    #[serde(default)]
    pub custom_category: Option<String>,
    #[serde(default)]
    pub repeat_of_session_id: Option<String>,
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
    pub topic_id: Option<String>,
    pub topic_source: String,
    pub topic_cycle: Option<i64>,
    pub topic_skips: u32,
    pub repeat_of_session_id: Option<String>,
    pub scheme_version: u32,
    pub plan_line: Option<String>,
    pub stance: Option<String>,
    pub planned_techniques: Vec<String>,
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
    pub previous_focus_item_ids: Vec<String>,
    pub focus_done: Option<String>,
    pub focus_note: Option<String>,
    pub next_focus: Option<String>,
    pub next_focus_item_ids: Vec<String>,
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
    pub scheme_version: u32,
    pub um_uh_per_min: Option<f64>,
    pub candidate_fillers_per_min: Option<f64>,
    pub repeats_false_starts_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub long_pause_count: Option<i64>,
    pub self_score: Option<i32>,
    pub queen_pct: Option<f64>,
    pub prince_pct: Option<f64>,
    pub princess_pct: Option<f64>,
    pub timekeeper_total: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressData {
    pub streak_days: i64,
    pub sessions_this_week: i64,
    pub latest_focus: Option<String>,
    pub latest_focus_item_ids: Vec<String>,
    pub topic_cycle: i64,
    pub topics_done: usize,
    pub topics_total: usize,
    pub per_category: Vec<CategoryCoverage>,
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
    let (row, reviews, job) = state.with_db(|conn| {
        let row = get_session_row(conn, id)?;
        let reviews = get_reviews(conn, id)?;
        let job = latest_job_for_session(conn, id)?;
        Ok((row, reviews, job))
    })?;
    let score = overall_self_score(&reviews, &configs.checklists);
    let session_dir = state.session_dir(id);
    let recording_abs_path = recording_abs_path(&state.dirs.root, &row.recording_file);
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
        topic_id: row.topic_id,
        topic_source: row.topic_source,
        topic_cycle: row.topic_cycle,
        topic_skips: row.topic_skips,
        repeat_of_session_id: row.repeat_of_session_id,
        scheme_version: row.scheme_version,
        plan_line: row.plan_line,
        stance: row.stance,
        planned_techniques: row.planned_techniques,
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
        previous_focus_item_ids: row.previous_focus_item_ids,
        focus_done: row.focus_done,
        focus_note: row.focus_note,
        next_focus: row.next_focus,
        next_focus_item_ids: row.next_focus_item_ids,
        transcript_revealed_at: row.transcript_revealed_at,
        reviews,
        overall_self_score: score,
        job,
    })
}

fn effective_max_skips(settings: &AppSettings, configs: &AppConfigs) -> u32 {
    settings
        .max_topic_skips
        .unwrap_or(configs.thresholds.max_topic_skips)
}

#[tauri::command]
pub fn get_migration_status(state: State<'_, AppState>) -> AppResult<MigrationStatus> {
    let guard = state
        .migration
        .lock()
        .map_err(|e| AppError::io(e.to_string()))?;
    Ok(guard.clone())
}

#[tauri::command]
pub fn get_rubric(state: State<'_, AppState>) -> AppResult<RubricBundle> {
    let configs = state.load_configs()?;
    Ok(configs.to_rubric_bundle())
}

#[tauri::command]
pub fn get_topic_state(state: State<'_, AppState>) -> AppResult<TopicState> {
    let configs = state.load_configs()?;
    state.with_db(|conn| {
        let settings = load_settings(conn)?;
        let max_skips = effective_max_skips(&settings, &configs);
        topics_get_topic_state(conn, &configs.topics, max_skips)
    })
}

#[tauri::command]
pub fn draw_topic(
    state: State<'_, AppState>,
    category_filter: Option<String>,
    is_skip: bool,
) -> AppResult<TopicState> {
    let configs = state.load_configs()?;
    state.with_db(|conn| {
        let settings = load_settings(conn)?;
        let max_skips = effective_max_skips(&settings, &configs);
        topics_draw_topic(conn, &configs.topics, category_filter, is_skip, max_skips)
    })
}

#[tauri::command(async)]
pub fn app_info(state: State<'_, AppState>) -> AppResult<AppInfo> {
    let configs = state.load_configs()?;
    let settings = state.with_db(load_settings)?;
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
        config_fallback_notices: configs.fallback_notices,
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    state.with_db(load_settings)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, patch: SettingsPatch) -> AppResult<AppSettings> {
    state.with_db(|conn| apply_settings_patch(conn, patch))
}

#[tauri::command(async)]
pub fn list_devices(state: State<'_, AppState>) -> AppResult<DevicesResponse> {
    let settings = state.with_db(load_settings)?;
    state.capture.list_devices(&settings)
}

#[tauri::command(async)]
pub fn reprobe_encoder(state: State<'_, AppState>) -> AppResult<String> {
    let encoder = state.capture.probe_encoder()?;
    state.with_db(|conn| {
        let _ = apply_settings_patch(
            conn,
            SettingsPatch {
                encoder: Some(Some(encoder.clone())),
                ..Default::default()
            },
        )?;
        Ok(())
    })?;
    Ok(encoder)
}

#[tauri::command(async)]
pub fn start_preview(
    state: State<'_, AppState>,
    on_frame: Channel<tauri::ipc::InvokeResponseBody>,
) -> AppResult<()> {
    let settings = state.with_db(load_settings)?;
    state.capture.start_preview(&settings, on_frame)
}

#[tauri::command(async)]
pub fn stop_preview(state: State<'_, AppState>) -> AppResult<()> {
    state.capture.stop_preview()
}

#[tauri::command(async)]
pub fn start_mic_meter(
    state: State<'_, AppState>,
    on_level: Channel<MicLevelSample>,
) -> AppResult<()> {
    let settings = state.with_db(load_settings)?;
    state.capture.start_mic_meter(&settings, on_level)
}

#[tauri::command(async)]
pub fn stop_mic_meter(state: State<'_, AppState>) -> AppResult<()> {
    state.capture.stop_mic_meter()
}

#[tauri::command(async)]
pub fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    max_recording_seconds: Option<u32>,
    on_frame: Channel<tauri::ipc::InvokeResponseBody>,
) -> AppResult<()> {
    let configs = state.load_configs()?;
    let settings = state.with_db(load_settings)?;
    state.asr.release_if_idle();
    let effective_max = max_recording_seconds.unwrap_or(configs.thresholds.max_recording_seconds);
    state.capture.start_recording(
        app,
        &state.dirs.sessions,
        &state.dirs.logs,
        &settings,
        effective_max,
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
        let configs = state.load_configs()?;
        let finished = state.capture.stop_recording(on_stage)?;
        let parsed_plan = parse_plan_line(&input.research_notes);
        let source = input
            .topic_source
            .unwrap_or_else(|| {
                if input.topic_id.is_some() {
                    "bank".to_string()
                } else {
                    "custom".to_string()
                }
            });
        let category = if source == "custom" {
            let chosen = input
                .custom_category
                .as_deref()
                .unwrap_or(&input.topic_category)
                .trim();
            if !TOPIC_CATEGORIES.contains(&chosen) {
                return Err(AppError::invalid_input(
                    "Custom topic requires one of the 10 valid categories",
                ));
            }
            chosen.to_string()
        } else {
            input.topic_category.clone()
        };

        let session_id = state.with_db(|conn| {
            let topic_skips = consume_offered_skips(conn)?;
            let topic_cycle = if source == "bank" {
                let (cycle, _) = active_cycle_and_used(conn, &configs.topics)?;
                Some(cycle)
            } else {
                None
            };
            let topic_id = if source == "custom" {
                None
            } else {
                input.topic_id.clone()
            };
            let row = insert_session(
                conn,
                NewSessionInput {
                    id: Some(finished.session_id),
                    local_date: None,
                    topic: input.topic,
                    topic_category: category,
                    topic_id,
                    topic_source: source,
                    topic_cycle,
                    topic_skips,
                    repeat_of_session_id: input.repeat_of_session_id,
                    scheme_version: configs.checklists.scheme_version,
                    plan_line: parsed_plan.plan_line,
                    stance: parsed_plan.stance,
                    planned_techniques: parsed_plan.planned_techniques,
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
            if load_settings(conn)?.transcription == Some(false) {
                crate::db::mark_session_processed(conn, &row.id)?;
            } else {
                enqueue_job(conn, &row.id)?;
            }
            Ok(row.id)
        })?;
        state.jobs.wake();
        Ok(session_id)
    })
    .await
    .map_err(|e| AppError::capture(e.to_string()))?
}

#[tauri::command]
pub fn list_sessions(state: State<'_, AppState>) -> AppResult<Vec<SessionSummaryRow>> {
    let configs = state.load_configs()?;
    state.with_db(|conn| list_session_summaries(conn, &configs.checklists))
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
    red_flags: Option<Vec<String>>,
    notes: Option<BTreeMap<String, String>>,
) -> AppResult<SessionDetail> {
    let configs = state.load_configs()?;
    let flags = red_flags.unwrap_or_default();
    let notes_map = notes.unwrap_or_default();
    state.with_db(|conn| {
        save_review_pass(
            conn,
            &id,
            &pass,
            &ratings,
            &flags,
            &notes_map,
            &configs.checklists,
        )?;
        Ok(())
    })?;
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn save_focus_check(
    state: State<'_, AppState>,
    id: String,
    done: String,
    note: String,
) -> AppResult<SessionDetail> {
    state.with_db(|conn| db_save_focus_check(conn, &id, &done, &note))?;
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn get_results(state: State<'_, AppState>, id: String) -> AppResult<SessionResults> {
    let configs = state.load_configs()?;
    state.with_db(|conn| {
        let row = get_session_row(conn, &id)?;
        if row.transcript_revealed_at.is_none() {
            return Err(AppError::locked("Complete Pass 3 to reveal results"));
        }
        let settings = load_settings(conn)?;
        let session_dir = state.session_dir(&id);
        load_session_results(conn, &session_dir, &id, &settings.asr_device, &configs)
    })
}

#[tauri::command]
pub fn set_next_focus(
    state: State<'_, AppState>,
    id: String,
    text: String,
    item_ids: Option<Vec<String>>,
) -> AppResult<SessionDetail> {
    let configs = state.load_configs()?;
    let items = item_ids.unwrap_or_default();
    state.with_db(|conn| db_set_next_focus(conn, &id, &text, &items, &configs.checklists))?;
    build_session_detail(&state, &id)
}

#[tauri::command]
pub fn retry_processing(state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.with_db(|conn| retry_session(conn, &id))?;
    state.jobs.wake();
    Ok(())
}

#[tauri::command]
pub fn build_report(state: State<'_, AppState>, id: String) -> AppResult<String> {
    let configs = state.load_configs()?;
    let session_dir = state.session_dir(&id);
    state.with_db(|conn| build_and_write_report(conn, &session_dir, &id, &configs))
}

#[tauri::command]
pub async fn save_report_as(app: AppHandle, id: String) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let configs = state.load_configs()?;
        let session_dir = state.session_dir(&id);
        let (report_md, session_number, local_date, topic_id) = state.with_db(|conn| {
            let row = get_session_row(conn, &id)?;
            let md = build_and_write_report(conn, &session_dir, &id, &configs)?;
            Ok((md, row.session_number, row.local_date, row.topic_id))
        })?;

        let topic_slug = topic_id.as_deref().unwrap_or("custom");
        let file_name = format!("S{session_number:03}_{local_date}_{topic_slug}_report.md");
        let chosen = app
            .dialog()
            .file()
            .set_title("Save Green Room session report")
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
        state.with_db(|conn| mark_session_exported(conn, &id))?;
        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| AppError::io(e.to_string()))?
}

#[tauri::command]
pub async fn save_evaluator_pack(
    app: AppHandle,
    id: String,
) -> AppResult<Option<PackExportResult>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let configs = state.load_configs()?;
        let session_dir = state.session_dir(&id);
        let (session_row, report_md, settings) = state.with_db(|conn| {
            let row = get_session_row(conn, &id)?;
            ensure_recorded_here(&row.recording_file)?;
            let md = build_and_write_report(conn, &session_dir, &id, &configs)?;
            let settings = load_settings(conn)?;
            Ok((row, md, settings))
        })?;

        let mut dialog = app
            .dialog()
            .file()
            .set_title("Choose folder for Green Room evaluator pack");
        if let Some(ref last_folder) = settings.last_pack_folder {
            let p = PathBuf::from(last_folder);
            if p.is_dir() {
                dialog = dialog.set_directory(p);
            }
        }
        let Some(chosen) = dialog.blocking_pick_folder() else {
            return Ok(None);
        };
        let dest_dir = chosen
            .into_path()
            .map_err(|e| AppError::io(e.to_string()))?;

        let result = write_evaluator_pack(
            &session_row,
            &session_dir,
            &dest_dir,
            &report_md,
            settings.include_scheme_in_pack,
        )?;

        state.with_db(|conn| {
            mark_session_exported(conn, &id)?;
            let _ = apply_settings_patch(
                conn,
                SettingsPatch {
                    last_pack_folder: Some(Some(dest_dir.to_string_lossy().to_string())),
                    ..Default::default()
                },
            )?;
            Ok(())
        })?;

        Ok(Some(result))
    })
    .await
    .map_err(|e| AppError::io(e.to_string()))?
}

#[tauri::command]
pub fn copy_report(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let configs = state.load_configs()?;
    let session_dir = state.session_dir(&id);
    state.with_db(|conn| {
        let report_md = build_and_write_report(conn, &session_dir, &id, &configs)?;
        copy_text_to_windows_clipboard(&report_md)?;
        mark_session_exported(conn, &id)?;
        Ok(())
    })
}

#[tauri::command]
pub fn get_progress(state: State<'_, AppState>) -> AppResult<ProgressData> {
    let configs = state.load_configs()?;
    state.with_db(|conn| load_progress_data(conn, &configs, None))
}

fn retry_while_in_use<E>(mut attempt: impl FnMut() -> Result<(), E>) -> Result<(), E> {
    for _ in 0..10 {
        if attempt().is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    attempt()
}

fn remove_session(state: &AppState, id: &str) -> AppResult<()> {
    if state.with_db(|conn| is_session_processing(conn, id))? {
        state.asr.cancel_transcription();
    }
    let session_dir = state.session_dir(id);
    if session_dir.exists() {
        retry_while_in_use(|| trash::delete(&session_dir)).map_err(|e| {
            AppError::io(format!(
                "Windows could not move the recording to the Recycle Bin. Close any app that has it open and try again. ({e})"
            ))
        })?;
    }
    state.with_db(|conn| delete_session_row(conn, id))
}

#[tauri::command(async)]
pub fn delete_session(state: State<'_, AppState>, id: String) -> AppResult<()> {
    remove_session(&state, &id)
}

#[tauri::command(async)]
pub fn delete_legacy_sessions(state: State<'_, AppState>) -> AppResult<usize> {
    let legacy_ids = state.with_db(list_legacy_session_ids)?;
    let mut deleted = 0usize;
    for id in legacy_ids {
        remove_session(&state, &id)?;
        deleted += 1;
    }
    Ok(deleted)
}

#[tauri::command(async)]
pub fn sync_export(state: State<'_, AppState>) -> AppResult<Vec<SyncSession>> {
    state.with_db(export_sessions)
}

#[tauri::command(async)]
pub fn sync_import(state: State<'_, AppState>, session: SyncSession) -> AppResult<()> {
    state.with_db(|conn| import_session(conn, session))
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
        let settings = state.with_db(load_settings)?;
        let _ = state.asr.run_setup(
            &state.dirs,
            &settings.asr_model,
            &settings.asr_device,
            &on_event,
        )?;
        state.with_db(|conn| {
            let _ = apply_settings_patch(
                conn,
                SettingsPatch {
                    setup_completed: Some(true),
                    setup_skipped: Some(false),
                    ..Default::default()
                },
            )?;
            Ok(())
        })?;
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
        let settings = state.with_db(load_settings)?;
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
pub fn open_pack_folder(state: State<'_, AppState>) -> AppResult<()> {
    let settings = state.with_db(load_settings)?;
    let folder = settings
        .last_pack_folder
        .ok_or_else(|| AppError::not_found("No evaluator pack folder saved yet"))?;
    let path = std::path::PathBuf::from(folder);
    if !path.exists() {
        return Err(AppError::not_found("Evaluator pack folder does not exist"));
    }
    open_in_explorer(&path)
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

#[tauri::command(async)]
pub async fn google_sign_in(app: tauri::AppHandle, url: String) -> AppResult<String> {
    use tauri_plugin_opener::OpenerExt;
    tauri::async_runtime::spawn_blocking(move || {
        crate::oauth::sign_in(&url, |target| {
            app.opener()
                .open_url(target, None::<&str>)
                .map_err(|e| e.to_string())
        })
    })
    .await
    .map_err(|e| AppError::new("sign_in", e.to_string()))?
}

#[cfg(test)]
mod tests {
    #[test]
    fn deleting_waits_for_a_file_that_is_briefly_in_use() {
        let mut attempts = 0;
        let outcome = super::retry_while_in_use(|| {
            attempts += 1;
            if attempts < 3 { Err("in use") } else { Ok(()) }
        });
        assert_eq!(outcome, Ok(()));
        assert_eq!(attempts, 3);
    }

    #[test]
    fn a_take_from_another_device_can_be_deleted() {
        let tmp = tempfile::tempdir().unwrap();
        let conn = crate::db::open_memory_database().unwrap();
        let id = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
        conn.execute(
            "INSERT INTO sessions (
                id, session_number, created_at, local_date, topic, topic_category,
                recording_file, recording_duration_ms
             ) VALUES (?1, 1, '', '', 'Topic', 'Technology', '', 0)",
            [id],
        )
        .unwrap();
        let state = super::AppState {
            db: std::sync::Mutex::new(Some(conn)),
            dirs: crate::config_files::ensure_data_dirs(tmp.path()).unwrap(),
            capture: crate::capture::CaptureManager::new(),
            asr: crate::asr::AsrManager::new(),
            jobs: crate::jobs::JobQueue::new(),
            migration: std::sync::Mutex::new(Default::default()),
        };
        super::remove_session(&state, id).unwrap();
        assert!(state
            .with_db(|conn| crate::db::get_session_row(conn, id))
            .is_err());
    }

    #[test]
    fn commands_that_wait_on_processes_run_off_the_main_thread() {
        let source = include_str!("mod.rs").replace("\r\n", "\n");
        for name in [
            "app_info",
            "list_devices",
            "reprobe_encoder",
            "start_preview",
            "stop_preview",
            "start_mic_meter",
            "stop_mic_meter",
            "start_recording",
            "delete_session",
            "delete_legacy_sessions",
            "sync_export",
            "sync_import",
        ] {
            let declared = format!("#[tauri::command(async)]\npub fn {name}(");
            assert!(source.contains(&declared), "{name} runs on the main thread");
        }
    }
}
