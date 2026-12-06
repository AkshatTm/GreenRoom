use std::collections::BTreeMap;

use speakmirror_lib::config_files::ChecklistsConfig;
use speakmirror_lib::db::{
    delete_session_row, get_reviews, get_session_row, insert_session, mark_session_exported,
    mark_session_processed, mark_session_processing, open_memory_database, overall_self_score,
    save_focus_check, save_review_pass, set_next_focus, NewSessionInput,
};

fn load_checklists() -> ChecklistsConfig {
    serde_json::from_str(include_str!("../../config/checklists.json")).unwrap()
}

fn pass_ratings(cl: &ChecklistsConfig, pass: &str, value: i32) -> BTreeMap<String, i32> {
    cl.passes
        .iter()
        .find(|p| p.pass == pass)
        .unwrap()
        .items
        .iter()
        .map(|i| (i.id.clone(), value))
        .collect()
}

fn make_session_input(topic: &str, notes: &str, marks_invalid: bool) -> NewSessionInput {
    NewSessionInput {
        id: None,
        local_date: Some("2026-12-06".to_string()),
        topic: topic.to_string(),
        topic_category: "Technology".to_string(),
        research_seconds: 180,
        target_seconds: 300,
        research_notes: notes.to_string(),
        recording_file: "sessions/demo/recording.mp4".to_string(),
        recording_duration_ms: 300_000,
        intro_mark_ms: Some(45_000),
        conclusion_mark_ms: Some(if marks_invalid { 20_000 } else { 250_000 }),
        marks_invalid,
        camera_name: "Integrated Camera".to_string(),
        mic_name: "Microphone Array".to_string(),
        encoder: "h264_nvenc".to_string(),
    }
}

#[test]
fn section_22_fixes_end_to_end() {
    let conn = open_memory_database().unwrap();
    let cl = load_checklists();

    let s1 = insert_session(
        &conn,
        make_session_input("Topic A", "Point 1\nPoint 2", true),
    )
    .unwrap();
    assert_eq!(s1.status, "recorded");
    assert_eq!(s1.research_notes, "Point 1\nPoint 2");
    assert!(s1.marks_invalid);
    assert_eq!(s1.previous_focus, None);

    mark_session_processing(&conn, &s1.id).unwrap();
    assert_eq!(get_session_row(&conn, &s1.id).unwrap().status, "processing");

    save_review_pass(&conn, &s1.id, "audio", &pass_ratings(&cl, "audio", 2), "n1", &cl).unwrap();
    save_review_pass(&conn, &s1.id, "video", &pass_ratings(&cl, "video", 0), "n2", &cl).unwrap();
    save_review_pass(&conn, &s1.id, "both", &pass_ratings(&cl, "both", 0), "n3", &cl).unwrap();

    let reviews = get_reviews(&conn, &s1.id).unwrap();
    assert_eq!(overall_self_score(&reviews, &cl), Some(60));

    let locked_err =
        save_review_pass(&conn, &s1.id, "audio", &pass_ratings(&cl, "audio", 0), "edit", &cl)
            .unwrap_err();
    assert_eq!(locked_err.code(), "locked");

    save_focus_check(&conn, &s1.id, "skipped", "").unwrap();
    assert_eq!(
        get_session_row(&conn, &s1.id).unwrap().focus_done.as_deref(),
        Some("skipped")
    );
    assert_eq!(get_session_row(&conn, &s1.id).unwrap().status, "processing");

    mark_session_processed(&conn, &s1.id).unwrap();
    assert_eq!(get_session_row(&conn, &s1.id).unwrap().status, "reviewed");

    mark_session_exported(&conn, &s1.id).unwrap();
    assert_eq!(get_session_row(&conn, &s1.id).unwrap().status, "exported");

    set_next_focus(&conn, &s1.id, "Hold eye contact at sentence endings").unwrap();
    let s2 = insert_session(&conn, make_session_input("Topic B", "", false)).unwrap();
    assert_eq!(
        s2.previous_focus.as_deref(),
        Some("Hold eye contact at sentence endings")
    );

    delete_session_row(&conn, &s2.id).unwrap();
    assert!(get_session_row(&conn, &s2.id).is_err());
}
