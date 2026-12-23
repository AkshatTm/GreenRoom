use std::collections::BTreeMap;
use std::path::Path;

use greenroom_lib::db::{
    enqueue_job, get_reviews, get_session_row, insert_session, latest_job_for_session,
    open_memory_database, NewSessionInput, ReviewRecord,
};
use greenroom_lib::jobs::{pop_next_queued_job, reset_interrupted_jobs, retry_session};
use greenroom_lib::pack::write_evaluator_pack_with_encoder;
use greenroom_lib::sync::{export_sessions, import_session, recording_abs_path, SyncSession};
use rusqlite::Connection;

const ID_A: &str = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const ID_B: &str = "7a1c9d2e-4b5f-4a8c-9e0d-2f3a4b5c6d7e";
const ELSEWHERE: &str = "This take was recorded on another device";

fn review(pass: &str, rating: i32) -> ReviewRecord {
    ReviewRecord {
        pass: pass.to_string(),
        ratings: BTreeMap::from([("A1".to_string(), rating)]),
        red_flags: vec!["RF-A1".to_string()],
        notes: "plain".to_string(),
        notes_by_pillar: BTreeMap::from([("queen".to_string(), "Good pace".to_string())]),
        self_score: 50,
        scheme_version: 1,
        completed_at: "2026-12-20T10:00:00+00:00".to_string(),
    }
}

fn remote(id: &str) -> SyncSession {
    SyncSession {
        id: id.to_string(),
        created_at: "2026-12-20T09:00:00+00:00".to_string(),
        local_date: "2026-12-20".to_string(),
        topic: "Remote topic".to_string(),
        topic_category: "Technology".to_string(),
        topic_id: Some("t016".to_string()),
        topic_source: "bank".to_string(),
        topic_cycle: Some(1),
        topic_skips: 2,
        repeat_of_session_id: None,
        scheme_version: 1,
        plan_line: Some("plan".to_string()),
        stance: Some("for".to_string()),
        planned_techniques: vec!["story".to_string()],
        research_seconds: 180,
        target_seconds: 300,
        research_notes: "remote notes".to_string(),
        recording_duration_ms: 290_000,
        intro_mark_ms: Some(30_000),
        conclusion_mark_ms: Some(250_000),
        marks_invalid: true,
        status: "reviewed".to_string(),
        previous_focus: Some("pause".to_string()),
        previous_focus_item_ids: vec!["A6".to_string()],
        focus_done: Some("partly".to_string()),
        focus_note: Some("note".to_string()),
        next_focus: Some("breathe".to_string()),
        next_focus_item_ids: vec!["C3".to_string()],
        transcript_revealed_at: Some("2026-12-20T10:00:00+00:00".to_string()),
        reviews: vec![review("audio", 1), review("video", 2)],
    }
}

fn local_input(id: &str, scheme_version: u32) -> NewSessionInput {
    NewSessionInput {
        id: Some(id.to_string()),
        local_date: Some("2026-12-06".to_string()),
        topic: "Local topic".to_string(),
        topic_category: "Technology".to_string(),
        topic_id: None,
        topic_source: "custom".to_string(),
        topic_cycle: None,
        topic_skips: 0,
        repeat_of_session_id: None,
        scheme_version,
        plan_line: None,
        stance: None,
        planned_techniques: Vec::new(),
        research_seconds: 180,
        target_seconds: 300,
        research_notes: String::new(),
        recording_file: format!("sessions/{id}/recording.mp4"),
        recording_duration_ms: 100_000,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        camera_name: "Cam".to_string(),
        mic_name: "Mic".to_string(),
        encoder: "libx264".to_string(),
    }
}

fn set_status(conn: &Connection, id: &str, status: &str) {
    conn.execute(
        "UPDATE sessions SET status = ?1 WHERE id = ?2",
        [status, id],
    )
    .unwrap();
}

fn count(conn: &Connection, table: &str) -> i64 {
    conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}

#[test]
fn a_new_session_round_trips_through_import_and_export() {
    let conn = open_memory_database().unwrap();
    insert_session(&conn, local_input(ID_B, 0)).unwrap();
    import_session(&conn, remote(ID_A)).unwrap();

    assert_eq!(export_sessions(&conn).unwrap(), vec![remote(ID_A)]);
    let row = get_session_row(&conn, ID_A).unwrap();
    assert_eq!(row.session_number, 2);
    assert_eq!(row.recording_file, "");
    assert_eq!(
        (row.camera_name, row.mic_name, row.encoder),
        (String::new(), String::new(), String::new())
    );
    assert_eq!(count(&conn, "jobs"), 0);
}

#[test]
fn the_wire_format_is_camel_case() {
    let json = serde_json::to_value(remote(ID_A)).unwrap();
    let object = json.as_object().unwrap();
    assert!(object.contains_key("repeatOfSessionId"));
    assert!(object.contains_key("previousFocusItemIds"));
    assert_eq!(object.len(), 30);
}

#[test]
fn updating_keeps_everything_that_belongs_to_this_device() {
    let conn = open_memory_database().unwrap();
    insert_session(&conn, local_input(ID_A, 1)).unwrap();
    enqueue_job(&conn, ID_A).unwrap();
    conn.execute(
        "INSERT INTO metrics VALUES (?1, '{}', 'cpu', 'm', 'int8', 1.0, 2.0)",
        [ID_A],
    )
    .unwrap();
    set_status(&conn, ID_A, "processed");

    let mut incoming = remote(ID_A);
    import_session(&conn, incoming.clone()).unwrap();
    incoming.reviews = vec![review("audio", 0)];
    incoming.topic = "Edited".to_string();
    import_session(&conn, incoming.clone()).unwrap();

    let row = get_session_row(&conn, ID_A).unwrap();
    assert_eq!(row.topic, "Edited");
    assert_eq!(row.status, "reviewed");
    assert_eq!(row.session_number, 1);
    assert_eq!(row.recording_file, format!("sessions/{ID_A}/recording.mp4"));
    assert_eq!(
        (row.camera_name.as_str(), row.mic_name.as_str(), row.encoder.as_str()),
        ("Cam", "Mic", "libx264")
    );
    assert_eq!(get_reviews(&conn, ID_A).unwrap(), incoming.reviews);
    assert_eq!(count(&conn, "jobs"), 1);
    assert_eq!(count(&conn, "metrics"), 1);
}

#[test]
fn unfinished_statuses_never_cross_devices() {
    for status in ["processing", "recorded", "error"] {
        let conn = open_memory_database().unwrap();
        let mut incoming = remote(ID_A);
        incoming.status = status.to_string();
        import_session(&conn, incoming.clone()).unwrap();
        assert_eq!(get_session_row(&conn, ID_A).unwrap().status, "processed");

        set_status(&conn, ID_A, "reviewed");
        import_session(&conn, incoming).unwrap();
        assert_eq!(get_session_row(&conn, ID_A).unwrap().status, "reviewed");

        set_status(&conn, ID_A, status);
        import_session(&conn, remote(ID_A)).unwrap();
        assert_eq!(get_session_row(&conn, ID_A).unwrap().status, status);
    }
}

#[test]
fn a_repeat_link_is_kept_only_when_the_original_is_here() {
    let conn = open_memory_database().unwrap();
    let mut repeat = remote(ID_B);
    repeat.repeat_of_session_id = Some(ID_A.to_string());
    import_session(&conn, repeat.clone()).unwrap();
    assert_eq!(get_session_row(&conn, ID_B).unwrap().repeat_of_session_id, None);

    import_session(&conn, remote(ID_A)).unwrap();
    import_session(&conn, repeat).unwrap();
    assert_eq!(
        get_session_row(&conn, ID_B).unwrap().repeat_of_session_id.as_deref(),
        Some(ID_A)
    );
}

#[test]
fn invalid_input_is_rejected_and_writes_nothing() {
    let conn = open_memory_database().unwrap();
    type Breaker = fn(&mut SyncSession);
    let cases: Vec<(&str, Breaker)> = vec![
        ("id", |s| s.id = "../../evil".to_string()),
        ("id form", |s| s.id = s.id.to_uppercase()),
        ("four reviews", |s| {
            s.reviews = ["audio", "video", "both", "audio"]
                .iter()
                .map(|p| review(p, 1))
                .collect()
        }),
        ("duplicate pass", |s| s.reviews = vec![review("audio", 1), review("audio", 2)]),
        ("unknown pass", |s| s.reviews = vec![review("smell", 1)]),
        ("rating high", |s| s.reviews = vec![review("audio", 3)]),
        ("rating low", |s| s.reviews = vec![review("audio", -1)]),
        ("empty topic", |s| s.topic = "  ".to_string()),
        ("long topic", |s| s.topic = "x".repeat(1_001)),
        ("long notes", |s| s.research_notes = "x".repeat(100_001)),
        ("long list", |s| s.planned_techniques = vec!["x".to_string(); 101]),
        ("topic id path", |s| s.topic_id = Some("..\\..\\x".to_string())),
        ("date", |s| s.local_date = "../2026".to_string()),
        ("created", |s| s.created_at = "yesterday".to_string()),
        ("source", |s| s.topic_source = "web".to_string()),
        ("status", |s| s.status = "done".to_string()),
        ("focus done", |s| s.focus_done = Some("maybe".to_string())),
        ("legacy scheme", |s| s.scheme_version = 0),
        ("duration", |s| s.recording_duration_ms = -1),
    ];
    for (name, break_it) in cases {
        let mut session = remote(ID_A);
        break_it(&mut session);
        let error = import_session(&conn, session).expect_err(name);
        assert_eq!(error.code(), "invalid_input", "{name}");
    }
    assert_eq!(count(&conn, "sessions"), 0);
    assert_eq!(count(&conn, "reviews"), 0);
}

#[test]
fn a_take_from_another_device_has_no_recording_path() {
    let root = Path::new("C:\\data");
    assert_eq!(recording_abs_path(root, ""), "");
    assert!(recording_abs_path(root, "sessions/a/recording.mp4").ends_with("recording.mp4"));
}

#[test]
fn retrying_a_take_from_another_device_is_refused() {
    let conn = open_memory_database().unwrap();
    import_session(&conn, remote(ID_A)).unwrap();
    let error = retry_session(&conn, ID_A).unwrap_err();
    assert!(error.to_string().contains(ELSEWHERE), "{error}");
    assert!(latest_job_for_session(&conn, ID_A).unwrap().is_none());
    reset_interrupted_jobs(&conn).unwrap();
    assert!(pop_next_queued_job(&conn).unwrap().is_none());
}

#[test]
fn exporting_a_pack_for_another_devices_take_is_refused() {
    let conn = open_memory_database().unwrap();
    import_session(&conn, remote(ID_A)).unwrap();
    let row = get_session_row(&conn, ID_A).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let dest = tmp.path().join("pack");
    let error = write_evaluator_pack_with_encoder(
        &row,
        &tmp.path().join(ID_A),
        &dest,
        "report",
        false,
        Path::new("ffmpeg"),
        true,
    )
    .unwrap_err();
    assert!(error.to_string().contains(ELSEWHERE), "{error}");
    assert!(!dest.exists());
}
