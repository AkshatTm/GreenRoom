use std::collections::BTreeMap;
use std::path::Path;

use chrono::{Local, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use rusqlite_migration::{Migrations, M};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config_files::ChecklistsConfig;
use crate::error::{AppError, AppResult};

const MIGRATION_1_SQL: &str = "
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    session_number INTEGER NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    local_date TEXT NOT NULL,
    topic TEXT NOT NULL,
    topic_category TEXT NOT NULL,
    research_seconds INTEGER NOT NULL DEFAULT 180,
    target_seconds INTEGER NOT NULL DEFAULT 300,
    research_notes TEXT NOT NULL DEFAULT '',
    recording_file TEXT NOT NULL,
    recording_duration_ms INTEGER NOT NULL,
    intro_mark_ms INTEGER,
    conclusion_mark_ms INTEGER,
    marks_invalid INTEGER NOT NULL DEFAULT 0,
    camera_name TEXT NOT NULL DEFAULT '',
    mic_name TEXT NOT NULL DEFAULT '',
    encoder TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'recorded',
    previous_focus TEXT,
    focus_done TEXT,
    focus_note TEXT,
    next_focus TEXT,
    transcript_revealed_at TEXT
);

CREATE TABLE reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    pass TEXT NOT NULL,
    ratings_json TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    self_score INTEGER NOT NULL,
    completed_at TEXT NOT NULL,
    UNIQUE(session_id, pass)
);

CREATE TABLE jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    state TEXT NOT NULL,
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE metrics (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
    metrics_json TEXT NOT NULL,
    asr_device TEXT NOT NULL,
    asr_model TEXT NOT NULL,
    asr_dtype TEXT NOT NULL,
    asr_seconds REAL NOT NULL,
    audio_seconds REAL NOT NULL
);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX idx_sessions_number ON sessions(session_number DESC);
CREATE INDEX idx_jobs_state ON jobs(state, id ASC);
";

pub fn migrations() -> Migrations<'static> {
    Migrations::new(vec![M::up(MIGRATION_1_SQL)])
}

pub fn open_database(path: &Path) -> AppResult<Connection> {
    let mut conn = Connection::open(path)?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    migrations().to_latest(&mut conn).map_err(AppError::db)?;
    Ok(conn)
}

pub fn open_memory_database() -> AppResult<Connection> {
    let mut conn = Connection::open_in_memory()?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    migrations().to_latest(&mut conn).map_err(AppError::db)?;
    Ok(conn)
}

#[derive(Debug, Clone)]
pub struct NewSessionInput {
    pub id: Option<String>,
    pub local_date: Option<String>,
    pub topic: String,
    pub topic_category: String,
    pub research_seconds: u32,
    pub target_seconds: u32,
    pub research_notes: String,
    pub recording_file: String,
    pub recording_duration_ms: i64,
    pub intro_mark_ms: Option<i64>,
    pub conclusion_mark_ms: Option<i64>,
    pub marks_invalid: bool,
    pub camera_name: String,
    pub mic_name: String,
    pub encoder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummaryRow {
    pub id: String,
    pub session_number: i64,
    pub created_at: String,
    pub local_date: String,
    pub topic: String,
    pub topic_category: String,
    pub recording_duration_ms: i64,
    pub status: String,
    pub overall_self_score: Option<i32>,
    pub um_uh_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub next_focus: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRecord {
    pub pass: String,
    pub ratings: BTreeMap<String, i32>,
    pub notes: String,
    pub self_score: i32,
    pub completed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    pub id: i64,
    pub session_id: String,
    pub state: String,
    pub error_message: Option<String>,
    pub progress: Option<f64>,
    pub eta_seconds: Option<f64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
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
}

const SESSION_COUNTER_KEY: &str = "last_session_number";

fn next_session_number(conn: &Connection) -> AppResult<i64> {
    let max_existing: i64 = conn.query_row(
        "SELECT COALESCE(MAX(session_number), 0) FROM sessions",
        [],
        |row| row.get(0),
    )?;
    let stored: i64 = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![SESSION_COUNTER_KEY],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0);
    let next = max_existing.max(stored) + 1;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![SESSION_COUNTER_KEY, next.to_string()],
    )?;
    Ok(next)
}

pub fn latest_next_focus(conn: &Connection) -> AppResult<Option<String>> {
    let focus: Option<String> = conn
        .query_row(
            "SELECT next_focus FROM sessions
             WHERE next_focus IS NOT NULL AND TRIM(next_focus) != ''
             ORDER BY session_number DESC
             LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    Ok(focus.map(|s| s.trim().to_string()))
}

pub fn insert_session(conn: &Connection, input: NewSessionInput) -> AppResult<SessionRow> {
    let topic = input.topic.trim().to_string();
    if topic.is_empty() {
        return Err(AppError::invalid_input("Topic cannot be empty"));
    }
    let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
    let session_number = next_session_number(conn)?;
    let created_at = Utc::now().to_rfc3339();
    let local_date = input
        .local_date
        .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
    let previous_focus = latest_next_focus(conn)?;

    conn.execute(
        "INSERT INTO sessions (
            id, session_number, created_at, local_date, topic, topic_category,
            research_seconds, target_seconds, research_notes, recording_file,
            recording_duration_ms, intro_mark_ms, conclusion_mark_ms, marks_invalid,
            camera_name, mic_name, encoder, status, previous_focus
         ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, 'recorded', ?18
         )",
        params![
            id,
            session_number,
            created_at,
            local_date,
            topic,
            input.topic_category,
            input.research_seconds,
            input.target_seconds,
            input.research_notes,
            input.recording_file,
            input.recording_duration_ms,
            input.intro_mark_ms,
            input.conclusion_mark_ms,
            if input.marks_invalid { 1 } else { 0 },
            input.camera_name,
            input.mic_name,
            input.encoder,
            previous_focus,
        ],
    )?;

    get_session_row(conn, &id)
}

pub fn get_session_row(conn: &Connection, id: &str) -> AppResult<SessionRow> {
    conn.query_row(
        "SELECT id, session_number, created_at, local_date, topic, topic_category,
                research_seconds, target_seconds, research_notes, recording_file,
                recording_duration_ms, intro_mark_ms, conclusion_mark_ms, marks_invalid,
                camera_name, mic_name, encoder, status, previous_focus, focus_done,
                focus_note, next_focus, transcript_revealed_at
         FROM sessions WHERE id = ?1",
        params![id],
        |row| {
            Ok(SessionRow {
                id: row.get(0)?,
                session_number: row.get(1)?,
                created_at: row.get(2)?,
                local_date: row.get(3)?,
                topic: row.get(4)?,
                topic_category: row.get(5)?,
                research_seconds: row.get(6)?,
                target_seconds: row.get(7)?,
                research_notes: row.get(8)?,
                recording_file: row.get(9)?,
                recording_duration_ms: row.get(10)?,
                intro_mark_ms: row.get(11)?,
                conclusion_mark_ms: row.get(12)?,
                marks_invalid: row.get::<_, i32>(13)? != 0,
                camera_name: row.get(14)?,
                mic_name: row.get(15)?,
                encoder: row.get(16)?,
                status: row.get(17)?,
                previous_focus: row.get(18)?,
                focus_done: row.get(19)?,
                focus_note: row.get(20)?,
                next_focus: row.get(21)?,
                transcript_revealed_at: row.get(22)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::not_found(format!("Session {id} not found")))
}

pub fn get_reviews(conn: &Connection, session_id: &str) -> AppResult<Vec<ReviewRecord>> {
    let mut stmt = conn.prepare(
        "SELECT pass, ratings_json, notes, self_score, completed_at
         FROM reviews WHERE session_id = ?1
         ORDER BY CASE pass WHEN 'audio' THEN 1 WHEN 'video' THEN 2 ELSE 3 END",
    )?;
    let rows = stmt.query_map(params![session_id], |row| {
        let ratings_json: String = row.get(1)?;
        let ratings: BTreeMap<String, i32> =
            serde_json::from_str(&ratings_json).unwrap_or_default();
        Ok(ReviewRecord {
            pass: row.get(0)?,
            ratings,
            notes: row.get(2)?,
            self_score: row.get(3)?,
            completed_at: row.get(4)?,
        })
    })?;
    let mut list = Vec::new();
    for item in rows {
        list.push(item?);
    }
    Ok(list)
}

pub fn compute_self_score(ratings: &BTreeMap<String, i32>, item_ids: &[String]) -> i32 {
    if item_ids.is_empty() {
        return 100;
    }
    let sum: i32 = item_ids
        .iter()
        .map(|id| ratings.get(id).copied().unwrap_or(0))
        .sum();
    let ratio = (100.0 * f64::from(sum)) / (2.0 * (item_ids.len() as f64));
    100 - ratio.round() as i32
}

pub fn overall_self_score(
    reviews: &[ReviewRecord],
    checklists: &ChecklistsConfig,
) -> Option<i32> {
    if reviews.len() < 3 {
        return None;
    }
    let mut merged = BTreeMap::new();
    for rev in reviews {
        for (k, v) in &rev.ratings {
            merged.insert(k.clone(), *v);
        }
    }
    let all_ids: Vec<String> = checklists
        .passes
        .iter()
        .flat_map(|p| p.items.iter().map(|i| i.id.clone()))
        .collect();
    Some(compute_self_score(&merged, &all_ids))
}

pub fn save_review_pass(
    conn: &Connection,
    session_id: &str,
    pass: &str,
    ratings: &BTreeMap<String, i32>,
    notes: &str,
    checklists: &ChecklistsConfig,
) -> AppResult<ReviewRecord> {
    let session = get_session_row(conn, session_id)?;
    if session.transcript_revealed_at.is_some() {
        return Err(AppError::locked("Passes are locked after results are revealed"));
    }

    let order = ["audio", "video", "both"];
    let target_idx = order
        .iter()
        .position(|p| *p == pass)
        .ok_or_else(|| AppError::invalid_input(format!("Unknown pass {pass}")))?;

    let existing = get_reviews(conn, session_id)?;
    for earlier in &order[..target_idx] {
        if !existing.iter().any(|r| r.pass == *earlier) {
            return Err(AppError::invalid_input(
                "Complete earlier passes before saving this pass",
            ));
        }
    }

    let pass_def = checklists
        .passes
        .iter()
        .find(|p| p.pass == pass)
        .ok_or_else(|| AppError::invalid_input(format!("Missing checklist for pass {pass}")))?;
    let item_ids: Vec<String> = pass_def.items.iter().map(|i| i.id.clone()).collect();

    let mut unrated = Vec::new();
    let mut cleaned = BTreeMap::new();
    for id in &item_ids {
        match ratings.get(id) {
            Some(v) if *v == 0 || *v == 1 || *v == 2 => {
                cleaned.insert(id.clone(), *v);
            }
            Some(_) => {
                return Err(AppError::invalid_input(
                    "Ratings must be 0, 1 or 2",
                ));
            }
            None => unrated.push(id.clone()),
        }
    }
    if !unrated.is_empty() {
        return Err(AppError::invalid_input(format!(
            "Unrated items: {}",
            unrated.join(", ")
        )));
    }

    let score = compute_self_score(&cleaned, &item_ids);
    let completed_at = Utc::now().to_rfc3339();
    let ratings_json = serde_json::to_string(&cleaned)?;

    conn.execute(
        "INSERT INTO reviews (session_id, pass, ratings_json, notes, self_score, completed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(session_id, pass) DO UPDATE SET
           ratings_json = excluded.ratings_json,
           notes = excluded.notes,
           self_score = excluded.self_score,
           completed_at = excluded.completed_at",
        params![session_id, pass, ratings_json, notes, score, completed_at],
    )?;

    if pass == "both" {
        conn.execute(
            "UPDATE sessions SET transcript_revealed_at = ?1 WHERE id = ?2",
            params![completed_at, session_id],
        )?;
    }

    Ok(ReviewRecord {
        pass: pass.to_string(),
        ratings: cleaned,
        notes: notes.to_string(),
        self_score: score,
        completed_at,
    })
}

pub fn save_focus_check(
    conn: &Connection,
    session_id: &str,
    done: &str,
    note: &str,
) -> AppResult<()> {
    if !matches!(done, "yes" | "no" | "skipped") {
        return Err(AppError::invalid_input("focus_done must be yes, no, or skipped"));
    }
    let session = get_session_row(conn, session_id)?;
    let reviews = get_reviews(conn, session_id)?;
    if reviews.len() < 3 {
        return Err(AppError::invalid_input(
            "Complete all passes before saving focus check",
        ));
    }

    conn.execute(
        "UPDATE sessions SET focus_done = ?1, focus_note = ?2 WHERE id = ?3",
        params![done, note, session_id],
    )?;

    if session.status == "processed" {
        conn.execute(
            "UPDATE sessions SET status = 'reviewed' WHERE id = ?1",
            params![session_id],
        )?;
    }
    Ok(())
}

pub fn mark_session_processing(conn: &Connection, session_id: &str) -> AppResult<()> {
    let row = get_session_row(conn, session_id)?;
    if row.status != "exported" {
        conn.execute(
            "UPDATE sessions SET status = 'processing' WHERE id = ?1",
            params![session_id],
        )?;
    }
    Ok(())
}

pub fn mark_session_processed(conn: &Connection, session_id: &str) -> AppResult<()> {
    let row = get_session_row(conn, session_id)?;
    if row.status == "exported" {
        return Ok(());
    }
    let next_status = if row.transcript_revealed_at.is_some() && row.focus_done.is_some() {
        "reviewed"
    } else {
        "processed"
    };
    conn.execute(
        "UPDATE sessions SET status = ?1 WHERE id = ?2",
        params![next_status, session_id],
    )?;
    Ok(())
}

pub fn mark_session_error(conn: &Connection, session_id: &str) -> AppResult<()> {
    let row = get_session_row(conn, session_id)?;
    if row.status != "exported" {
        conn.execute(
            "UPDATE sessions SET status = 'error' WHERE id = ?1",
            params![session_id],
        )?;
    }
    Ok(())
}

pub fn set_next_focus(conn: &Connection, session_id: &str, text: &str) -> AppResult<()> {
    let _ = get_session_row(conn, session_id)?;
    conn.execute(
        "UPDATE sessions SET next_focus = ?1 WHERE id = ?2",
        params![text.trim(), session_id],
    )?;
    Ok(())
}

pub fn mark_session_exported(conn: &Connection, session_id: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE sessions SET status = 'exported' WHERE id = ?1",
        params![session_id],
    )?;
    Ok(())
}

pub fn enqueue_job(conn: &Connection, session_id: &str) -> AppResult<i64> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO jobs (session_id, state, error_message, created_at, updated_at)
         VALUES (?1, 'queued', NULL, ?2, ?2)",
        params![session_id, now],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn latest_job_for_session(conn: &Connection, session_id: &str) -> AppResult<Option<JobInfo>> {
    conn.query_row(
        "SELECT id, session_id, state, error_message, created_at, updated_at
         FROM jobs WHERE session_id = ?1
         ORDER BY id DESC LIMIT 1",
        params![session_id],
        |row| {
            Ok(JobInfo {
                id: row.get(0)?,
                session_id: row.get(1)?,
                state: row.get(2)?,
                error_message: row.get(3)?,
                progress: None,
                eta_seconds: None,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
    .optional()
    .map_err(AppError::from)
}

pub fn list_session_summaries(
    conn: &Connection,
    checklists: &ChecklistsConfig,
) -> AppResult<Vec<SessionSummaryRow>> {
    let mut stmt = conn.prepare(
        "SELECT s.id, s.session_number, s.created_at, s.local_date, s.topic, s.topic_category,
                s.recording_duration_ms, s.status, s.next_focus, s.transcript_revealed_at,
                m.metrics_json
         FROM sessions s
         LEFT JOIN metrics m ON m.session_id = s.id
         ORDER BY s.session_number DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, i64>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, i64>(6)?,
            row.get::<_, String>(7)?,
            row.get::<_, Option<String>>(8)?,
            row.get::<_, Option<String>>(9)?,
            row.get::<_, Option<String>>(10)?,
        ))
    })?;

    let mut out = Vec::new();
    for entry in rows {
        let (
            id,
            session_number,
            created_at,
            local_date,
            topic,
            topic_category,
            recording_duration_ms,
            status,
            next_focus,
            revealed_at,
            metrics_json,
        ) = entry?;
        let reviews = get_reviews(conn, &id)?;
        let score = overall_self_score(&reviews, checklists);
        let (um_uh, wpm) = if revealed_at.is_some() {
            if let Some(json) = metrics_json {
                let parsed: serde_json::Value = serde_json::from_str(&json).unwrap_or_default();
                (
                    parsed.get("um_uh_per_min").and_then(|v| v.as_f64()),
                    parsed.get("wpm_overall").and_then(|v| v.as_f64()),
                )
            } else {
                (None, None)
            }
        } else {
            (None, None)
        };
        out.push(SessionSummaryRow {
            id,
            session_number,
            created_at,
            local_date,
            topic,
            topic_category,
            recording_duration_ms,
            status,
            overall_self_score: score,
            um_uh_per_min: um_uh,
            wpm_overall: wpm,
            next_focus,
        });
    }
    Ok(out)
}

pub fn delete_session_row(conn: &Connection, id: &str) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM sessions WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::not_found(format!("Session {id} not found")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config_files::ChecklistsConfig;
    use crate::settings::{apply_settings_patch, load_settings, SettingsPatch};

    fn sample_checklists() -> ChecklistsConfig {
        serde_json::from_str(include_str!("../../../config/checklists.json")).unwrap()
    }

    fn sample_input(topic: &str) -> NewSessionInput {
        NewSessionInput {
            id: None,
            local_date: Some("2026-12-06".to_string()),
            topic: topic.to_string(),
            topic_category: "Technology".to_string(),
            research_seconds: 180,
            target_seconds: 300,
            research_notes: "key bullet points".to_string(),
            recording_file: "sessions/test/recording.mp4".to_string(),
            recording_duration_ms: 120_000,
            intro_mark_ms: Some(30_000),
            conclusion_mark_ms: Some(100_000),
            marks_invalid: false,
            camera_name: "Webcam".to_string(),
            mic_name: "Mic".to_string(),
            encoder: "h264_nvenc".to_string(),
        }
    }

    fn full_ratings(checklists: &ChecklistsConfig, pass: &str, val: i32) -> BTreeMap<String, i32> {
        checklists
            .passes
            .iter()
            .find(|p| p.pass == pass)
            .unwrap()
            .items
            .iter()
            .map(|i| (i.id.clone(), val))
            .collect()
    }

    #[test]
    fn migrations_and_session_numbering_never_reuse() {
        let conn = open_memory_database().unwrap();
        let s1 = insert_session(&conn, sample_input("Topic 1")).unwrap();
        let s2 = insert_session(&conn, sample_input("Topic 2")).unwrap();
        assert_eq!(s1.session_number, 1);
        assert_eq!(s2.session_number, 2);
        delete_session_row(&conn, &s2.id).unwrap();
        let s3 = insert_session(&conn, sample_input("Topic 3")).unwrap();
        assert_eq!(s3.session_number, 3);
    }

    #[test]
    fn focus_carries_over_to_next_session() {
        let conn = open_memory_database().unwrap();
        let s1 = insert_session(&conn, sample_input("Topic 1")).unwrap();
        assert_eq!(s1.previous_focus, None);
        set_next_focus(&conn, &s1.id, "Pause before starting each point").unwrap();
        let s2 = insert_session(&conn, sample_input("Topic 2")).unwrap();
        assert_eq!(
            s2.previous_focus.as_deref(),
            Some("Pause before starting each point")
        );
    }

    #[test]
    fn review_order_completeness_and_lock_after_reveal() {
        let conn = open_memory_database().unwrap();
        let cl = sample_checklists();
        let s = insert_session(&conn, sample_input("Topic 1")).unwrap();

        assert!(save_review_pass(&conn, &s.id, "video", &full_ratings(&cl, "video", 0), "", &cl)
            .is_err());

        let mut incomplete = full_ratings(&cl, "audio", 0);
        incomplete.remove("A1");
        assert!(save_review_pass(&conn, &s.id, "audio", &incomplete, "", &cl).is_err());

        save_review_pass(&conn, &s.id, "audio", &full_ratings(&cl, "audio", 1), "a", &cl).unwrap();
        save_review_pass(&conn, &s.id, "video", &full_ratings(&cl, "video", 0), "v", &cl).unwrap();
        save_review_pass(&conn, &s.id, "both", &full_ratings(&cl, "both", 0), "b", &cl).unwrap();

        let locked = save_review_pass(&conn, &s.id, "audio", &full_ratings(&cl, "audio", 2), "x", &cl);
        assert_eq!(locked.unwrap_err().code(), "locked");

        save_focus_check(&conn, &s.id, "skipped", "").unwrap();
        let updated = get_session_row(&conn, &s.id).unwrap();
        assert_eq!(updated.focus_done.as_deref(), Some("skipped"));
        assert!(updated.transcript_revealed_at.is_some());
    }

    #[test]
    fn settings_roundtrip() {
        let conn = open_memory_database().unwrap();
        let def = load_settings(&conn).unwrap();
        assert_eq!(def.asr_model, "turbo");
        let patched = apply_settings_patch(
            &conn,
            SettingsPatch {
                resolution: Some("1080p".to_string()),
                setup_completed: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(patched.resolution, "1080p");
        assert!(patched.setup_completed);
        let reloaded = load_settings(&conn).unwrap();
        assert_eq!(reloaded.resolution, "1080p");
    }
}
