use std::time::Duration;
use std::fs;
use std::sync::Arc;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use crate::asr::AsrManager;
use crate::capture::devices::resolve_sidecar_path;
use crate::capture::postprocess::ensure_audio_wav;
use crate::commands::AppState;
use crate::config_files::AppConfigs;
use crate::db::{
    enqueue_job, get_reviews, get_session_row, mark_session_error, mark_session_processed,
    mark_session_processing,
};
use crate::error::{AppError, AppResult};
use crate::metrics::{
    build_transcript_segments, compute_metrics, MetricsInput, SessionMetrics, TranscriptSegment,
    WordTiming,
};
use crate::scoring::{compute_manual_pillar_pct, compute_scores, ComputedScores, ManualPillarPct};
use crate::settings::load_settings;
use crate::sync::ensure_recorded_here;

const IDLE_RELEASE: Duration = Duration::from_secs(120);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobUpdateEvent {
    pub session_id: String,
    pub state: String,
    pub progress: Option<f64>,
    pub eta_seconds: Option<f64>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredTranscript {
    pub words: Vec<WordTiming>,
    pub segments: Vec<TranscriptSegment>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionResults {
    pub metrics: SessionMetrics,
    pub computed: Option<ComputedScores>,
    pub manual_pct: Option<ManualPillarPct>,
    pub words: Vec<WordTiming>,
    pub segments: Vec<TranscriptSegment>,
    pub asr_device: String,
    pub asr_model: String,
    pub asr_dtype: String,
    pub asr_seconds: f64,
    pub audio_seconds: f64,
    pub cpu_fallback_notice: bool,
}

pub struct JobQueue {
    notify: Arc<Notify>,
}

impl Default for JobQueue {
    fn default() -> Self {
        Self::new()
    }
}

impl JobQueue {
    pub fn new() -> Self {
        Self {
            notify: Arc::new(Notify::new()),
        }
    }

    pub fn wake(&self) {
        self.notify.notify_one();
    }

    pub fn start_background(&self, app: AppHandle) {
        let notify = Arc::clone(&self.notify);
        tauri::async_runtime::spawn(async move {
            {
                let state = app.state::<AppState>();
                let _ = state.with_db(reset_interrupted_jobs);
            }
            loop {
                if app.state::<AppState>().capture.is_recording() {
                    tokio::time::sleep(Duration::from_secs(1)).await;
                    continue;
                }
                let next = {
                    let state = app.state::<AppState>();
                    state.with_db(pop_next_queued_job).ok().flatten()
                };
                if app.state::<AppState>().asr.is_exiting() {
                    break;
                }
                match next {
                    Some((job_id, session_id)) => {
                        let app_clone = app.clone();
                        let job_session = session_id.clone();
                        let outcome = tauri::async_runtime::spawn_blocking(move || {
                            process_single_job(&app_clone, job_id, &job_session);
                        })
                        .await;
                        if outcome.is_err() {
                            fail_job(&app, job_id, &session_id, "Processing stopped unexpectedly");
                        }
                    }
                    None => {
                        if tokio::time::timeout(IDLE_RELEASE, notify.notified())
                            .await
                            .is_err()
                        {
                            let app_clone = app.clone();
                            let _ = tauri::async_runtime::spawn_blocking(move || {
                                app_clone.state::<AppState>().asr.release_if_idle();
                            })
                            .await;
                        }
                    }
                }
            }
        });
    }
}

pub fn reset_interrupted_jobs(conn: &Connection) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE jobs SET state = 'queued', updated_at = ?1
         WHERE state IN ('transcribing', 'computing')",
        params![now],
    )?;
    Ok(())
}

fn record_job_failure(conn: &Connection, job_id: i64, session_id: &str, message: &str) {
    let _ = update_job_state(conn, job_id, "error", Some(message));
    let _ = mark_session_error(conn, session_id);
}

fn fail_job(app: &AppHandle, job_id: i64, session_id: &str, message: &str) {
    let state = app.state::<AppState>();
    AsrManager::append_log(
        &state.dirs,
        &format!("job {job_id} session {session_id} error: {message}"),
    );
    let _ = state.with_db(|conn| {
        record_job_failure(conn, job_id, session_id, message);
        Ok(())
    });
    let _ = app.emit(
        "job://update",
        JobUpdateEvent {
            session_id: session_id.to_string(),
            state: "error".to_string(),
            progress: None,
            eta_seconds: None,
            error_message: Some(message.to_string()),
        },
    );
}

pub fn pop_next_queued_job(conn: &Connection) -> AppResult<Option<(i64, String)>> {
    conn.query_row(
        "SELECT id, session_id FROM jobs WHERE state = 'queued' ORDER BY id ASC LIMIT 1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .optional()
    .map_err(AppError::from)
}

pub fn retry_session(conn: &Connection, session_id: &str) -> AppResult<()> {
    let session = get_session_row(conn, session_id)?;
    ensure_recorded_here(&session.recording_file)?;
    enqueue_job(conn, session_id)?;
    Ok(())
}

pub fn is_session_processing(conn: &Connection, session_id: &str) -> AppResult<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM jobs WHERE session_id = ?1 AND state IN ('transcribing', 'computing'))",
        params![session_id],
        |row| row.get(0),
    )
    .map_err(AppError::from)
}

fn update_job_state(
    conn: &Connection,
    job_id: i64,
    state: &str,
    error_message: Option<&str>,
) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE jobs SET state = ?1, error_message = ?2, updated_at = ?3 WHERE id = ?4",
        params![state, error_message, now, job_id],
    )?;
    Ok(())
}

fn recent_average_rtf(conn: &Connection) -> f64 {
    let mut stmt = match conn.prepare(
        "SELECT asr_seconds, audio_seconds FROM metrics
         WHERE audio_seconds > 0 AND asr_seconds > 0
         ORDER BY rowid DESC LIMIT 5",
    ) {
        Ok(s) => s,
        Err(_) => return 0.25,
    };
    let rows = match stmt.query_map([], |row| Ok((row.get::<_, f64>(0)?, row.get::<_, f64>(1)?))) {
        Ok(r) => r,
        Err(_) => return 0.25,
    };
    let mut rtfs = Vec::new();
    for pair in rows.flatten() {
        rtfs.push(pair.0 / pair.1);
    }
    if rtfs.is_empty() {
        0.25
    } else {
        rtfs.iter().sum::<f64>() / (rtfs.len() as f64)
    }
}

pub struct StoredMetricsRecord<'a> {
    pub session_id: &'a str,
    pub metrics: &'a SessionMetrics,
    pub asr_device: &'a str,
    pub asr_model: &'a str,
    pub asr_dtype: &'a str,
    pub asr_seconds: f64,
    pub audio_seconds: f64,
}

pub fn store_metrics_row(conn: &Connection, record: &StoredMetricsRecord<'_>) -> AppResult<()> {
    let json = serde_json::to_string(record.metrics)?;
    conn.execute(
        "INSERT INTO metrics (
            session_id, metrics_json, asr_device, asr_model, asr_dtype, asr_seconds, audio_seconds
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(session_id) DO UPDATE SET
            metrics_json = excluded.metrics_json,
            asr_device = excluded.asr_device,
            asr_model = excluded.asr_model,
            asr_dtype = excluded.asr_dtype,
            asr_seconds = excluded.asr_seconds,
            audio_seconds = excluded.audio_seconds",
        params![
            record.session_id,
            json,
            record.asr_device,
            record.asr_model,
            record.asr_dtype,
            record.asr_seconds,
            record.audio_seconds
        ],
    )?;
    Ok(())
}

pub fn load_session_results(
    conn: &Connection,
    session_dir: &std::path::Path,
    session_id: &str,
    preferred_device: &str,
    configs: &AppConfigs,
) -> AppResult<SessionResults> {
    let session = get_session_row(conn, session_id)?;
    let reviews = get_reviews(conn, session_id)?;
    let (metrics_json, asr_device, asr_model, asr_dtype, asr_seconds, audio_seconds): (
        String,
        String,
        String,
        String,
        f64,
        f64,
    ) = conn
        .query_row(
            "SELECT metrics_json, asr_device, asr_model, asr_dtype, asr_seconds, audio_seconds
             FROM metrics WHERE session_id = ?1",
            params![session_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| AppError::new("not_ready", "Transcription not finished yet"))?;

    let metrics: SessionMetrics = serde_json::from_str(&metrics_json)?;
    let computed = if session.scheme_version >= 1 {
        Some(metrics.computed.clone().unwrap_or_else(|| {
            compute_scores(
                &metrics,
                session.marks_invalid,
                &configs.scoring,
                &configs.thresholds,
            )
        }))
    } else {
        None
    };
    let manual_pct = if session.scheme_version >= 1 {
        compute_manual_pillar_pct(&reviews, &configs.checklists)
    } else {
        None
    };
    let transcript: StoredTranscript =
        serde_json::from_str(&fs::read_to_string(session_dir.join("transcript.json"))?)
            .unwrap_or(StoredTranscript {
                words: Vec::new(),
                segments: Vec::new(),
            });
    let cpu_fallback_notice = preferred_device == "cuda" && asr_device == "cpu";

    Ok(SessionResults {
        metrics,
        computed,
        manual_pct,
        words: transcript.words,
        segments: transcript.segments,
        asr_device,
        asr_model,
        asr_dtype,
        asr_seconds,
        audio_seconds,
        cpu_fallback_notice,
    })
}

fn process_single_job(app: &AppHandle, job_id: i64, session_id: &str) {
    let state = app.state::<AppState>();
    let (session_row, settings, avg_rtf, configs) = {
        let configs = match state.load_configs() {
            Ok(configs) => configs,
            Err(err) => {
                fail_job(app, job_id, session_id, &err.to_string());
                return;
            }
        };
        let Ok(bundle) = state.with_db(|conn| {
            let row = match get_session_row(conn, session_id) {
                Ok(r) => r,
                Err(err) => {
                    let _ = update_job_state(conn, job_id, "error", Some("Session not found"));
                    return Err(err);
                }
            };
            let settings = load_settings(conn).unwrap_or_default();
            let rtf = recent_average_rtf(conn);
            let _ = update_job_state(conn, job_id, "transcribing", None);
            let _ = mark_session_processing(conn, session_id);
            Ok((row, settings, rtf))
        }) else {
            return;
        };
        (bundle.0, bundle.1, bundle.2, configs)
    };

    let audio_seconds = (session_row.recording_duration_ms as f64 / 1000.0).max(1.0);
    let est_total_s = (audio_seconds * avg_rtf).max(2.0);
    let _ = app.emit(
        "job://update",
        JobUpdateEvent {
            session_id: session_id.to_string(),
            state: "transcribing".to_string(),
            progress: Some(0.05),
            eta_seconds: Some(est_total_s),
            error_message: None,
        },
    );

    let session_dir = state.session_dir(session_id);
    let wav_path = session_dir.join("audio.wav");
    if let Ok(ffmpeg) = resolve_sidecar_path("ffmpeg") {
        if let Err(err) = ensure_audio_wav(&ffmpeg, &session_dir) {
            AsrManager::append_log(&state.dirs, &format!("job {job_id}: {err}"));
        }
    }

    let transcription = state.asr.transcribe_wav(
        &state.dirs,
        &settings.asr_model,
        &settings.asr_device,
        &wav_path,
        |_stage, elapsed_s| {
            let pct = (elapsed_s / est_total_s).clamp(0.05, 0.94);
            let eta = (est_total_s - elapsed_s).max(1.0);
            let _ = app.emit(
                "job://update",
                JobUpdateEvent {
                    session_id: session_id.to_string(),
                    state: "transcribing".to_string(),
                    progress: Some(pct),
                    eta_seconds: Some(eta),
                    error_message: None,
                },
            );
        },
    );

    let output = match transcription {
        Ok(out) => out,
        Err(err) => {
            if !state.asr.is_exiting() {
                fail_job(app, job_id, session_id, &err.to_string());
            }
            return;
        }
    };

    let _ = state.with_db(|conn| update_job_state(conn, job_id, "computing", None));
    let _ = app.emit(
        "job://update",
        JobUpdateEvent {
            session_id: session_id.to_string(),
            state: "computing".to_string(),
            progress: Some(0.96),
            eta_seconds: Some(1.0),
            error_message: None,
        },
    );

    let segments = build_transcript_segments(
        &output.words,
        &output.segments,
        configs.thresholds.segment_gap_seconds,
    );
    let transcript = StoredTranscript {
        words: output.words.clone(),
        segments,
    };
    if let Ok(json) = serde_json::to_string_pretty(&transcript) {
        let _ = fs::write(session_dir.join("transcript.json"), json);
    }

    let mut computed = compute_metrics(&MetricsInput {
        words: &output.words,
        recording_duration_s: audio_seconds,
        intro_mark_ms: session_row.intro_mark_ms,
        conclusion_mark_ms: session_row.conclusion_mark_ms,
        marks_invalid: session_row.marks_invalid,
        target_seconds: session_row.target_seconds,
        thresholds: &configs.thresholds,
        fillers_sound: &configs.fillers_sound,
        fillers_candidate: &configs.fillers_candidate,
    });
    if session_row.scheme_version >= 1 {
        computed.computed = Some(compute_scores(
            &computed,
            session_row.marks_invalid,
            &configs.scoring,
            &configs.thresholds,
        ));
    }

    let rtf = if audio_seconds > 0.0 {
        output.seconds / audio_seconds
    } else {
        0.0
    };
    AsrManager::append_log(
        &state.dirs,
        &format!(
            "job {job_id} session {session_id} done device={} model={} dtype={} audio_s={:.2} wall_s={:.2} rtf={:.3}",
            output.device, output.model, output.dtype, audio_seconds, output.seconds, rtf
        ),
    );

    let _ = state.with_db(|conn| {
        let _ = store_metrics_row(
            conn,
            &StoredMetricsRecord {
                session_id,
                metrics: &computed,
                asr_device: &output.device,
                asr_model: &output.model,
                asr_dtype: &output.dtype,
                asr_seconds: output.seconds,
                audio_seconds,
            },
        );
        let _ = update_job_state(conn, job_id, "done", None);
        let _ = mark_session_processed(conn, session_id);
        Ok(())
    });

    let _ = app.emit(
        "job://update",
        JobUpdateEvent {
            session_id: session_id.to_string(),
            state: "done".to_string(),
            progress: Some(1.0),
            eta_seconds: Some(0.0),
            error_message: None,
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_database;

    #[test]
    fn a_failed_job_leaves_the_queue() {
        let conn = open_memory_database().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
        conn.execute(
            "INSERT INTO jobs (session_id, state, created_at, updated_at)
             VALUES ('s', 'queued', '', '')",
            [],
        )
        .unwrap();
        let (job_id, session_id) = pop_next_queued_job(&conn).unwrap().unwrap();
        record_job_failure(&conn, job_id, &session_id, "boom");
        assert!(pop_next_queued_job(&conn).unwrap().is_none());
    }
}
