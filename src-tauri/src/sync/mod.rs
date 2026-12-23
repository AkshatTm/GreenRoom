use std::collections::HashSet;
use std::path::Path;

use chrono::{DateTime, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::{get_reviews, get_session_row, next_session_number, ReviewRecord};
use crate::error::{AppError, AppResult};

const ELSEWHERE_MESSAGE: &str = "This take was recorded on another device";
const PASSES: [&str; 3] = ["audio", "video", "both"];
const UNFINISHED: [&str; 3] = ["processing", "recorded", "error"];
const STATUSES: [&str; 6] = [
    "recorded",
    "processing",
    "processed",
    "reviewed",
    "exported",
    "error",
];
const MAX_ID: usize = 64;
const MAX_TITLE: usize = 1_000;
const MAX_TEXT: usize = 100_000;
const MAX_ITEMS: usize = 100;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSession {
    pub id: String,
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
    pub recording_duration_ms: i64,
    pub intro_mark_ms: Option<i64>,
    pub conclusion_mark_ms: Option<i64>,
    pub marks_invalid: bool,
    pub status: String,
    pub previous_focus: Option<String>,
    pub previous_focus_item_ids: Vec<String>,
    pub focus_done: Option<String>,
    pub focus_note: Option<String>,
    pub next_focus: Option<String>,
    pub next_focus_item_ids: Vec<String>,
    pub transcript_revealed_at: Option<String>,
    pub reviews: Vec<ReviewRecord>,
}

pub fn export_sessions(conn: &Connection) -> AppResult<Vec<SyncSession>> {
    let mut stmt =
        conn.prepare("SELECT id FROM sessions WHERE scheme_version >= 1 ORDER BY session_number")?;
    let ids = stmt
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    ids.iter().map(|id| export_session(conn, id)).collect()
}

fn export_session(conn: &Connection, id: &str) -> AppResult<SyncSession> {
    let row = get_session_row(conn, id)?;
    let reviews = get_reviews(conn, id)?;
    Ok(SyncSession {
        id: row.id,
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
        recording_duration_ms: row.recording_duration_ms,
        intro_mark_ms: row.intro_mark_ms,
        conclusion_mark_ms: row.conclusion_mark_ms,
        marks_invalid: row.marks_invalid,
        status: row.status,
        previous_focus: row.previous_focus,
        previous_focus_item_ids: row.previous_focus_item_ids,
        focus_done: row.focus_done,
        focus_note: row.focus_note,
        next_focus: row.next_focus,
        next_focus_item_ids: row.next_focus_item_ids,
        transcript_revealed_at: row.transcript_revealed_at,
        reviews,
    })
}

pub fn import_session(conn: &Connection, session: SyncSession) -> AppResult<()> {
    validate(&session)?;
    let tx = conn.unchecked_transaction()?;
    let local_status: Option<String> = tx
        .query_row(
            "SELECT status FROM sessions WHERE id = ?1",
            params![session.id],
            |row| row.get(0),
        )
        .optional()?;
    let incoming_unfinished = UNFINISHED.contains(&session.status.as_str());
    let status = match &local_status {
        Some(local) if incoming_unfinished || UNFINISHED.contains(&local.as_str()) => local.clone(),
        None if incoming_unfinished => "processed".to_string(),
        _ => session.status.clone(),
    };
    let repeat_of: Option<String> = match &session.repeat_of_session_id {
        Some(original) if *original != session.id => tx
            .query_row(
                "SELECT id FROM sessions WHERE id = ?1",
                params![original],
                |row| row.get(0),
            )
            .optional()?,
        _ => None,
    };
    if local_status.is_none() {
        tx.execute(
            "INSERT INTO sessions (
                id, session_number, created_at, local_date, topic, topic_category,
                recording_file, recording_duration_ms
             ) VALUES (?1, ?2, '', '', '', '', '', 0)",
            params![session.id, next_session_number(&tx)?],
        )?;
    }
    tx.execute(
        "UPDATE sessions SET
            created_at = ?2, local_date = ?3, topic = ?4, topic_category = ?5,
            topic_id = ?6, topic_source = ?7, topic_cycle = ?8, topic_skips = ?9,
            repeat_of_session_id = ?10, scheme_version = ?11, plan_line = ?12, stance = ?13,
            planned_techniques_json = ?14, research_seconds = ?15, target_seconds = ?16,
            research_notes = ?17, recording_duration_ms = ?18, intro_mark_ms = ?19,
            conclusion_mark_ms = ?20, marks_invalid = ?21, status = ?22, previous_focus = ?23,
            previous_focus_item_ids_json = ?24, focus_done = ?25, focus_note = ?26,
            next_focus = ?27, next_focus_item_ids_json = ?28, transcript_revealed_at = ?29
         WHERE id = ?1",
        params![
            session.id,
            session.created_at,
            session.local_date,
            session.topic,
            session.topic_category,
            session.topic_id,
            session.topic_source,
            session.topic_cycle,
            session.topic_skips,
            repeat_of,
            session.scheme_version,
            session.plan_line,
            session.stance,
            serde_json::to_string(&session.planned_techniques)?,
            session.research_seconds,
            session.target_seconds,
            session.research_notes,
            session.recording_duration_ms,
            session.intro_mark_ms,
            session.conclusion_mark_ms,
            session.marks_invalid,
            status,
            session.previous_focus,
            serde_json::to_string(&session.previous_focus_item_ids)?,
            session.focus_done,
            session.focus_note,
            session.next_focus,
            serde_json::to_string(&session.next_focus_item_ids)?,
            session.transcript_revealed_at,
        ],
    )?;
    tx.execute(
        "DELETE FROM reviews WHERE session_id = ?1",
        params![session.id],
    )?;
    for review in &session.reviews {
        tx.execute(
            "INSERT INTO reviews (
                session_id, pass, ratings_json, red_flags_json, notes, notes_json,
                self_score, scheme_version, completed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                session.id,
                review.pass,
                serde_json::to_string(&review.ratings)?,
                serde_json::to_string(&review.red_flags)?,
                review.notes,
                serde_json::to_string(&review.notes_by_pillar)?,
                review.self_score,
                review.scheme_version,
                review.completed_at,
            ],
        )?;
    }
    tx.commit()?;
    Ok(())
}

fn require(ok: bool, field: &str) -> AppResult<()> {
    if ok {
        Ok(())
    } else {
        Err(AppError::invalid_input(format!(
            "Synced session has an invalid {field}"
        )))
    }
}

fn fits(value: &str, max: usize) -> bool {
    value.chars().count() <= max
}

fn option_fits(value: &Option<String>, max: usize) -> bool {
    value.as_deref().is_none_or(|v| fits(v, max))
}

fn list_fits(values: &[String], max: usize) -> bool {
    values.len() <= MAX_ITEMS && values.iter().all(|v| fits(v, max))
}

fn is_timestamp(value: &str) -> bool {
    DateTime::parse_from_rfc3339(value).is_ok()
}

fn is_file_name_safe(value: &str) -> bool {
    value
        .chars()
        .all(|c| !c.is_control() && !"/\\:*?\"<>|".contains(c))
}

fn validate(session: &SyncSession) -> AppResult<()> {
    require(
        Uuid::parse_str(&session.id).is_ok_and(|id| id.to_string() == session.id),
        "id",
    )?;
    require(is_timestamp(&session.created_at), "createdAt")?;
    require(
        session.local_date.len() == 10
            && NaiveDate::parse_from_str(&session.local_date, "%Y-%m-%d").is_ok(),
        "localDate",
    )?;
    require(
        !session.topic.trim().is_empty() && fits(&session.topic, MAX_TITLE),
        "topic",
    )?;
    require(fits(&session.topic_category, MAX_TITLE), "topicCategory")?;
    require(
        session
            .topic_id
            .as_deref()
            .is_none_or(|v| fits(v, MAX_ID) && is_file_name_safe(v)),
        "topicId",
    )?;
    require(
        matches!(
            session.topic_source.as_str(),
            "bank" | "custom" | "repeat" | "legacy"
        ),
        "topicSource",
    )?;
    require(session.scheme_version >= 1, "schemeVersion")?;
    require(option_fits(&session.plan_line, MAX_TEXT), "planLine")?;
    require(option_fits(&session.stance, MAX_TEXT), "stance")?;
    require(
        list_fits(&session.planned_techniques, MAX_TITLE),
        "plannedTechniques",
    )?;
    require(fits(&session.research_notes, MAX_TEXT), "researchNotes")?;
    require(session.recording_duration_ms >= 0, "recordingDurationMs")?;
    require(STATUSES.contains(&session.status.as_str()), "status")?;
    require(
        option_fits(&session.previous_focus, MAX_TEXT),
        "previousFocus",
    )?;
    require(
        list_fits(&session.previous_focus_item_ids, MAX_ID),
        "previousFocusItemIds",
    )?;
    require(
        session
            .focus_done
            .as_deref()
            .is_none_or(|v| matches!(v, "yes" | "partly" | "no" | "skipped")),
        "focusDone",
    )?;
    require(option_fits(&session.focus_note, MAX_TEXT), "focusNote")?;
    require(option_fits(&session.next_focus, MAX_TEXT), "nextFocus")?;
    require(
        list_fits(&session.next_focus_item_ids, MAX_ID),
        "nextFocusItemIds",
    )?;
    require(
        session
            .transcript_revealed_at
            .as_deref()
            .is_none_or(is_timestamp),
        "transcriptRevealedAt",
    )?;
    validate_reviews(&session.reviews)
}

fn validate_reviews(reviews: &[ReviewRecord]) -> AppResult<()> {
    require(reviews.len() <= PASSES.len(), "reviews")?;
    let mut seen = HashSet::new();
    for review in reviews {
        require(
            PASSES.contains(&review.pass.as_str()) && seen.insert(review.pass.as_str()),
            "review pass",
        )?;
        require(
            review.ratings.len() <= MAX_ITEMS
                && review
                    .ratings
                    .iter()
                    .all(|(key, value)| fits(key, MAX_ID) && (0..=2).contains(value)),
            "review ratings",
        )?;
        require(list_fits(&review.red_flags, MAX_ID), "review redFlags")?;
        require(fits(&review.notes, MAX_TEXT), "review notes")?;
        require(
            review.notes_by_pillar.len() <= MAX_ITEMS
                && review
                    .notes_by_pillar
                    .iter()
                    .all(|(key, value)| fits(key, MAX_ID) && fits(value, MAX_TEXT)),
            "review notesByPillar",
        )?;
        require((0..=100).contains(&review.self_score), "review selfScore")?;
        require(is_timestamp(&review.completed_at), "review completedAt")?;
    }
    Ok(())
}

pub fn recording_abs_path(root: &Path, recording_file: &str) -> String {
    if recording_file.is_empty() {
        return String::new();
    }
    root.join(recording_file).to_string_lossy().to_string()
}

pub fn ensure_recorded_here(recording_file: &str) -> AppResult<()> {
    if recording_file.is_empty() {
        return Err(AppError::not_found(ELSEWHERE_MESSAGE));
    }
    Ok(())
}
