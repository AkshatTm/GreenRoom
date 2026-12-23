use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use chrono::{Local, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use rusqlite_migration::{Migrations, M};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config_files::{ChecklistsConfig, TopicEntry};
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

const MIGRATION_2_SQL: &str = "
ALTER TABLE sessions ADD COLUMN topic_id TEXT;
ALTER TABLE sessions ADD COLUMN topic_source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE sessions ADD COLUMN topic_cycle INTEGER;
ALTER TABLE sessions ADD COLUMN topic_skips INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN repeat_of_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL;
ALTER TABLE sessions ADD COLUMN scheme_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN plan_line TEXT;
ALTER TABLE sessions ADD COLUMN stance TEXT;
ALTER TABLE sessions ADD COLUMN planned_techniques_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN previous_focus_item_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN next_focus_item_ids_json TEXT NOT NULL DEFAULT '[]';

ALTER TABLE reviews ADD COLUMN red_flags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE reviews ADD COLUMN notes_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE reviews ADD COLUMN scheme_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_sessions_topic ON sessions(topic_source, topic_cycle, topic_id);
";

pub fn migrations() -> Migrations<'static> {
    Migrations::new(vec![M::up(MIGRATION_1_SQL), M::up(MIGRATION_2_SQL)])
}

pub fn migrations_v1_only() -> Migrations<'static> {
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

pub fn backfill_legacy_topic_ids(conn: &Connection, topics: &[TopicEntry]) -> AppResult<usize> {
    let lookup: HashMap<String, &str> = topics
        .iter()
        .map(|t| (t.text.trim().to_lowercase(), t.id.as_str()))
        .collect();
    let mut stmt = conn.prepare(
        "SELECT id, topic FROM sessions WHERE topic_source = 'legacy' AND topic_id IS NULL",
    )?;
    let candidates: Vec<(String, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    let mut updated = 0usize;
    for (session_id, topic_text) in candidates {
        let key = topic_text.trim().to_lowercase();
        if let Some(&topic_id) = lookup.get(&key) {
            conn.execute(
                "UPDATE sessions SET topic_id = ?1 WHERE id = ?2",
                params![topic_id, session_id],
            )?;
            updated += 1;
        }
    }
    Ok(updated)
}

#[derive(Debug, Clone)]
pub struct NewSessionInput {
    pub id: Option<String>,
    pub local_date: Option<String>,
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
    pub topic_id: Option<String>,
    pub topic_source: String,
    pub scheme_version: u32,
    pub recording_duration_ms: i64,
    pub status: String,
    pub overall_self_score: Option<i32>,
    pub um_uh_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub timekeeper_total: Option<i32>,
    pub next_focus: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRecord {
    pub pass: String,
    pub ratings: BTreeMap<String, i32>,
    pub red_flags: Vec<String>,
    pub notes: String,
    pub notes_by_pillar: BTreeMap<String, String>,
    pub self_score: i32,
    pub scheme_version: u32,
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
}

const SESSION_COUNTER_KEY: &str = "last_session_number";

pub(crate) fn next_session_number(conn: &Connection) -> AppResult<i64> {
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

pub fn latest_next_focus_with_items(conn: &Connection) -> AppResult<(Option<String>, Vec<String>)> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT next_focus, next_focus_item_ids_json FROM sessions
             WHERE next_focus IS NOT NULL AND TRIM(next_focus) != ''
             ORDER BY session_number DESC
             LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    match row {
        Some((text, items_json)) => {
            let items: Vec<String> = serde_json::from_str(&items_json).unwrap_or_default();
            Ok((Some(text.trim().to_string()), items))
        }
        None => Ok((None, Vec::new())),
    }
}

pub fn latest_next_focus(conn: &Connection) -> AppResult<Option<String>> {
    Ok(latest_next_focus_with_items(conn)?.0)
}

pub fn insert_session(conn: &Connection, input: NewSessionInput) -> AppResult<SessionRow> {
    let topic = input.topic.trim().to_string();
    if topic.is_empty() {
        return Err(AppError::invalid_input("Topic cannot be empty"));
    }
    if !matches!(
        input.topic_source.as_str(),
        "bank" | "custom" | "repeat" | "legacy"
    ) {
        return Err(AppError::invalid_input("Invalid topic_source"));
    }
    let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
    let session_number = next_session_number(conn)?;
    let created_at = Utc::now().to_rfc3339();
    let local_date = input
        .local_date
        .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
    let (previous_focus, previous_focus_item_ids) = latest_next_focus_with_items(conn)?;
    let planned_json = serde_json::to_string(&input.planned_techniques)?;
    let prev_items_json = serde_json::to_string(&previous_focus_item_ids)?;

    conn.execute(
        "INSERT INTO sessions (
            id, session_number, created_at, local_date, topic, topic_category,
            topic_id, topic_source, topic_cycle, topic_skips, repeat_of_session_id,
            scheme_version, plan_line, stance, planned_techniques_json,
            research_seconds, target_seconds, research_notes, recording_file,
            recording_duration_ms, intro_mark_ms, conclusion_mark_ms, marks_invalid,
            camera_name, mic_name, encoder, status, previous_focus, previous_focus_item_ids_json
         ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6,
            ?7, ?8, ?9, ?10, ?11,
            ?12, ?13, ?14, ?15,
            ?16, ?17, ?18, ?19,
            ?20, ?21, ?22, ?23,
            ?24, ?25, ?26, 'recorded', ?27, ?28
         )",
        params![
            id,
            session_number,
            created_at,
            local_date,
            topic,
            input.topic_category,
            input.topic_id,
            input.topic_source,
            input.topic_cycle,
            input.topic_skips,
            input.repeat_of_session_id,
            input.scheme_version,
            input.plan_line,
            input.stance,
            planned_json,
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
            prev_items_json,
        ],
    )?;

    get_session_row(conn, &id)
}

pub fn get_session_row(conn: &Connection, id: &str) -> AppResult<SessionRow> {
    conn.query_row(
        "SELECT id, session_number, created_at, local_date, topic, topic_category,
                topic_id, topic_source, topic_cycle, topic_skips, repeat_of_session_id,
                scheme_version, plan_line, stance, planned_techniques_json,
                research_seconds, target_seconds, research_notes, recording_file,
                recording_duration_ms, intro_mark_ms, conclusion_mark_ms, marks_invalid,
                camera_name, mic_name, encoder, status, previous_focus,
                previous_focus_item_ids_json, focus_done, focus_note, next_focus,
                next_focus_item_ids_json, transcript_revealed_at
         FROM sessions WHERE id = ?1",
        params![id],
        |row| {
            let planned_json: String = row.get(14)?;
            let prev_items_json: String = row.get(28)?;
            let next_items_json: String = row.get(32)?;
            Ok(SessionRow {
                id: row.get(0)?,
                session_number: row.get(1)?,
                created_at: row.get(2)?,
                local_date: row.get(3)?,
                topic: row.get(4)?,
                topic_category: row.get(5)?,
                topic_id: row.get(6)?,
                topic_source: row.get(7)?,
                topic_cycle: row.get(8)?,
                topic_skips: row.get(9)?,
                repeat_of_session_id: row.get(10)?,
                scheme_version: row.get(11)?,
                plan_line: row.get(12)?,
                stance: row.get(13)?,
                planned_techniques: serde_json::from_str(&planned_json).unwrap_or_default(),
                research_seconds: row.get(15)?,
                target_seconds: row.get(16)?,
                research_notes: row.get(17)?,
                recording_file: row.get(18)?,
                recording_duration_ms: row.get(19)?,
                intro_mark_ms: row.get(20)?,
                conclusion_mark_ms: row.get(21)?,
                marks_invalid: row.get::<_, i32>(22)? != 0,
                camera_name: row.get(23)?,
                mic_name: row.get(24)?,
                encoder: row.get(25)?,
                status: row.get(26)?,
                previous_focus: row.get(27)?,
                previous_focus_item_ids: serde_json::from_str(&prev_items_json).unwrap_or_default(),
                focus_done: row.get(29)?,
                focus_note: row.get(30)?,
                next_focus: row.get(31)?,
                next_focus_item_ids: serde_json::from_str(&next_items_json).unwrap_or_default(),
                transcript_revealed_at: row.get(33)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::not_found(format!("Session {id} not found")))
}

pub fn get_reviews(conn: &Connection, session_id: &str) -> AppResult<Vec<ReviewRecord>> {
    let mut stmt = conn.prepare(
        "SELECT pass, ratings_json, red_flags_json, notes, notes_json, self_score, scheme_version, completed_at
         FROM reviews WHERE session_id = ?1
         ORDER BY CASE pass WHEN 'audio' THEN 1 WHEN 'video' THEN 2 ELSE 3 END",
    )?;
    let rows = stmt.query_map(params![session_id], |row| {
        let ratings_json: String = row.get(1)?;
        let red_flags_json: String = row.get(2)?;
        let notes: String = row.get(3)?;
        let notes_json: String = row.get(4)?;
        let ratings: BTreeMap<String, i32> =
            serde_json::from_str(&ratings_json).unwrap_or_default();
        let red_flags: Vec<String> = serde_json::from_str(&red_flags_json).unwrap_or_default();
        let notes_by_pillar: BTreeMap<String, String> =
            serde_json::from_str(&notes_json).unwrap_or_default();
        Ok(ReviewRecord {
            pass: row.get(0)?,
            ratings,
            red_flags,
            notes,
            notes_by_pillar,
            self_score: row.get(5)?,
            scheme_version: row.get(6)?,
            completed_at: row.get(7)?,
        })
    })?;
    let mut list = Vec::new();
    for item in rows {
        list.push(item?);
    }
    Ok(list)
}

pub fn compute_pass_score(ratings: &BTreeMap<String, i32>, item_ids: &[String]) -> i32 {
    if item_ids.is_empty() {
        return 0;
    }
    let sum: i32 = item_ids
        .iter()
        .map(|id| ratings.get(id).copied().unwrap_or(0))
        .sum();
    let ratio = (100.0 * f64::from(sum)) / (2.0 * (item_ids.len() as f64));
    ratio.round() as i32
}

pub fn overall_self_score(
    reviews: &[ReviewRecord],
    checklists: &ChecklistsConfig,
) -> Option<i32> {
    if reviews.len() < 3 {
        return None;
    }
    if reviews.iter().any(|r| r.scheme_version == 0) {
        let sum: i32 = reviews.iter().map(|r| r.self_score).sum();
        return Some((f64::from(sum) / (reviews.len() as f64)).round() as i32);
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
    Some(compute_pass_score(&merged, &all_ids))
}

pub fn save_review_pass(
    conn: &Connection,
    session_id: &str,
    pass: &str,
    ratings: &BTreeMap<String, i32>,
    red_flags: &[String],
    notes_by_pillar: &BTreeMap<String, String>,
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
    let allowed_items: HashSet<&str> = item_ids.iter().map(String::as_str).collect();

    for key in ratings.keys() {
        if !allowed_items.contains(key.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Unknown checklist item id for pass {pass}: {key}"
            )));
        }
    }

    let mut unrated = Vec::new();
    let mut cleaned = BTreeMap::new();
    for id in &item_ids {
        match ratings.get(id) {
            Some(v) if *v == 0 || *v == 1 || *v == 2 => {
                cleaned.insert(id.clone(), *v);
            }
            Some(_) => {
                return Err(AppError::invalid_input("Ratings must be 0, 1 or 2"));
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

    let allowed_manual_flags: HashSet<&str> = pass_def
        .red_flags
        .iter()
        .filter(|rf| rf.auto.is_none())
        .map(|rf| rf.id.as_str())
        .collect();
    let auto_flags: HashSet<&str> = pass_def
        .red_flags
        .iter()
        .filter(|rf| rf.auto.is_some())
        .map(|rf| rf.id.as_str())
        .collect();

    let mut cleaned_flags = Vec::new();
    let mut seen_flags = HashSet::new();
    for flag in red_flags {
        if auto_flags.contains(flag.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Red flag {flag} is automatic and cannot be set manually"
            )));
        }
        if !allowed_manual_flags.contains(flag.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Unknown red flag for pass {pass}: {flag}"
            )));
        }
        if seen_flags.insert(flag.clone()) {
            cleaned_flags.push(flag.clone());
        }
    }
    cleaned_flags.sort();

    let allowed_note_keys: HashSet<&str> = pass_def.notes.iter().map(String::as_str).collect();
    let mut cleaned_notes = BTreeMap::new();
    for (k, v) in notes_by_pillar {
        if !allowed_note_keys.contains(k.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Unknown notes pillar for pass {pass}: {k}"
            )));
        }
        let trimmed = v.trim();
        if !trimmed.is_empty() {
            cleaned_notes.insert(k.clone(), trimmed.to_string());
        }
    }

    let score = compute_pass_score(&cleaned, &item_ids);
    let completed_at = Utc::now().to_rfc3339();
    let ratings_json = serde_json::to_string(&cleaned)?;
    let red_flags_json = serde_json::to_string(&cleaned_flags)?;
    let notes_json = serde_json::to_string(&cleaned_notes)?;
    let scheme_version = checklists.scheme_version;

    conn.execute(
        "INSERT INTO reviews (
            session_id, pass, ratings_json, red_flags_json, notes, notes_json,
            self_score, scheme_version, completed_at
         )
         VALUES (?1, ?2, ?3, ?4, '', ?5, ?6, ?7, ?8)
         ON CONFLICT(session_id, pass) DO UPDATE SET
           ratings_json = excluded.ratings_json,
           red_flags_json = excluded.red_flags_json,
           notes = '',
           notes_json = excluded.notes_json,
           self_score = excluded.self_score,
           scheme_version = excluded.scheme_version,
           completed_at = excluded.completed_at",
        params![
            session_id,
            pass,
            ratings_json,
            red_flags_json,
            notes_json,
            score,
            scheme_version,
            completed_at
        ],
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
        red_flags: cleaned_flags,
        notes: String::new(),
        notes_by_pillar: cleaned_notes,
        self_score: score,
        scheme_version,
        completed_at,
    })
}

pub fn save_focus_check(
    conn: &Connection,
    session_id: &str,
    done: &str,
    note: &str,
) -> AppResult<()> {
    if !matches!(done, "yes" | "partly" | "no" | "skipped") {
        return Err(AppError::invalid_input(
            "focus_done must be yes, partly, no, or skipped",
        ));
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

pub fn set_next_focus(
    conn: &Connection,
    session_id: &str,
    text: &str,
    item_ids: &[String],
    checklists: &ChecklistsConfig,
) -> AppResult<()> {
    let _ = get_session_row(conn, session_id)?;
    let valid_ids: HashSet<&str> = checklists
        .passes
        .iter()
        .flat_map(|p| p.items.iter().map(|i| i.id.as_str()))
        .collect();
    let mut cleaned = Vec::new();
    let mut seen = HashSet::new();
    for id in item_ids {
        if !valid_ids.contains(id.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Unknown focus item id: {id}"
            )));
        }
        if seen.insert(id.clone()) {
            cleaned.push(id.clone());
        }
    }
    if cleaned.len() > 3 {
        return Err(AppError::invalid_input(
            "At most 3 target items can be selected for tomorrow's focus",
        ));
    }
    let items_json = serde_json::to_string(&cleaned)?;
    conn.execute(
        "UPDATE sessions SET next_focus = ?1, next_focus_item_ids_json = ?2 WHERE id = ?3",
        params![text.trim(), items_json, session_id],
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
                s.topic_id, s.topic_source, s.scheme_version,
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
            row.get::<_, Option<String>>(6)?,
            row.get::<_, String>(7)?,
            row.get::<_, u32>(8)?,
            row.get::<_, i64>(9)?,
            row.get::<_, String>(10)?,
            row.get::<_, Option<String>>(11)?,
            row.get::<_, Option<String>>(12)?,
            row.get::<_, Option<String>>(13)?,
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
            topic_id,
            topic_source,
            scheme_version,
            recording_duration_ms,
            status,
            next_focus,
            revealed_at,
            metrics_json,
        ) = entry?;
        let reviews = get_reviews(conn, &id)?;
        let score = overall_self_score(&reviews, checklists);
        let (um_uh, wpm, tk_total) = if revealed_at.is_some() {
            if let Some(json) = metrics_json {
                let parsed: serde_json::Value = serde_json::from_str(&json).unwrap_or_default();
                let tk = if scheme_version >= 1 {
                    parsed
                        .get("computed")
                        .and_then(|c| c.get("timekeeper"))
                        .and_then(|t| t.get("total"))
                        .and_then(|v| v.as_i64())
                        .map(|n| n as i32)
                } else {
                    None
                };
                (
                    parsed.get("um_uh_per_min").and_then(|v| v.as_f64()),
                    parsed.get("wpm_overall").and_then(|v| v.as_f64()),
                    tk,
                )
            } else {
                (None, None, None)
            }
        } else {
            (None, None, None)
        };
        out.push(SessionSummaryRow {
            id,
            session_number,
            created_at,
            local_date,
            topic,
            topic_category,
            topic_id,
            topic_source,
            scheme_version,
            recording_duration_ms,
            status,
            overall_self_score: score,
            um_uh_per_min: um_uh,
            wpm_overall: wpm,
            timekeeper_total: tk_total,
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

pub fn list_legacy_session_ids(conn: &Connection) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare("SELECT id FROM sessions WHERE scheme_version = 0")?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for item in rows {
        ids.push(item?);
    }
    Ok(ids)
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
            topic_id: Some("t016".to_string()),
            topic_source: "bank".to_string(),
            topic_cycle: Some(1),
            topic_skips: 0,
            repeat_of_session_id: None,
            scheme_version: 1,
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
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
    fn focus_and_item_ids_carry_over_to_next_session() {
        let conn = open_memory_database().unwrap();
        let cl = sample_checklists();
        let s1 = insert_session(&conn, sample_input("Topic 1")).unwrap();
        assert_eq!(s1.previous_focus, None);
        assert!(s1.previous_focus_item_ids.is_empty());
        set_next_focus(
            &conn,
            &s1.id,
            "Pause before starting each point",
            &["A6".to_string(), "C3".to_string()],
            &cl,
        )
        .unwrap();
        let s2 = insert_session(&conn, sample_input("Topic 2")).unwrap();
        assert_eq!(
            s2.previous_focus.as_deref(),
            Some("Pause before starting each point")
        );
        assert_eq!(
            s2.previous_focus_item_ids,
            vec!["A6".to_string(), "C3".to_string()]
        );
    }

    #[test]
    fn review_order_completeness_and_lock_after_reveal() {
        let conn = open_memory_database().unwrap();
        let cl = sample_checklists();
        let s = insert_session(&conn, sample_input("Topic 1")).unwrap();
        let empty_notes = BTreeMap::new();

        assert!(save_review_pass(
            &conn,
            &s.id,
            "video",
            &full_ratings(&cl, "video", 2),
            &[],
            &empty_notes,
            &cl
        )
        .is_err());

        let mut incomplete = full_ratings(&cl, "audio", 2);
        incomplete.remove("A1");
        assert!(
            save_review_pass(&conn, &s.id, "audio", &incomplete, &[], &empty_notes, &cl).is_err()
        );

        save_review_pass(
            &conn,
            &s.id,
            "audio",
            &full_ratings(&cl, "audio", 1),
            &["RF-A1".to_string()],
            &BTreeMap::from([("queen".to_string(), "Good pace".to_string())]),
            &cl,
        )
        .unwrap();
        save_review_pass(
            &conn,
            &s.id,
            "video",
            &full_ratings(&cl, "video", 2),
            &[],
            &empty_notes,
            &cl,
        )
        .unwrap();
        save_review_pass(
            &conn,
            &s.id,
            "both",
            &full_ratings(&cl, "both", 2),
            &[],
            &empty_notes,
            &cl,
        )
        .unwrap();

        let locked = save_review_pass(
            &conn,
            &s.id,
            "audio",
            &full_ratings(&cl, "audio", 2),
            &[],
            &empty_notes,
            &cl,
        );
        assert_eq!(locked.unwrap_err().code(), "locked");

        save_focus_check(&conn, &s.id, "partly", "Better pauses").unwrap();
        let updated = get_session_row(&conn, &s.id).unwrap();
        assert_eq!(updated.focus_done.as_deref(), Some("partly"));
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
                max_topic_skips: Some(Some(3)),
                include_scheme_in_pack: Some(true),
                framing_guide_default: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(patched.resolution, "1080p");
        assert!(patched.setup_completed);
        assert_eq!(patched.max_topic_skips, Some(3));
        assert!(patched.include_scheme_in_pack);
        assert!(!patched.framing_guide_default);
        let reloaded = load_settings(&conn).unwrap();
        assert_eq!(reloaded.resolution, "1080p");
        assert_eq!(reloaded.max_topic_skips, Some(3));
        assert!(reloaded.include_scheme_in_pack);
        assert!(!reloaded.framing_guide_default);
    }
}
