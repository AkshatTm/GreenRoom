use std::collections::BTreeMap;

use greenroom_lib::config_files::ChecklistsConfig;
use greenroom_lib::db::{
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

    let mut bad_ratings = pass_ratings(&cl, "audio", 2);
    bad_ratings.insert("Z99".to_string(), 2);
    assert!(
        save_review_pass(&conn, &s1.id, "audio", &bad_ratings, &[], &BTreeMap::new(), &cl).is_err()
    );

    assert!(save_review_pass(
        &conn,
        &s1.id,
        "audio",
        &pass_ratings(&cl, "audio", 2),
        &["RF-B1".to_string()],
        &BTreeMap::new(),
        &cl
    )
    .is_err());

    save_review_pass(
        &conn,
        &s1.id,
        "audio",
        &pass_ratings(&cl, "audio", 2),
        &["RF-A2".to_string()],
        &BTreeMap::from([("queen".to_string(), "n1".to_string())]),
        &cl,
    )
    .unwrap();
    save_review_pass(
        &conn,
        &s1.id,
        "video",
        &pass_ratings(&cl, "video", 0),
        &[],
        &BTreeMap::from([("prince".to_string(), "n2".to_string())]),
        &cl,
    )
    .unwrap();

    assert!(save_review_pass(
        &conn,
        &s1.id,
        "both",
        &pass_ratings(&cl, "both", 1),
        &["RF-C4".to_string()],
        &BTreeMap::new(),
        &cl
    )
    .is_err());

    save_review_pass(
        &conn,
        &s1.id,
        "both",
        &pass_ratings(&cl, "both", 1),
        &["RF-C1".to_string()],
        &BTreeMap::from([("general".to_string(), "n3".to_string())]),
        &cl,
    )
    .unwrap();

    let reviews = get_reviews(&conn, &s1.id).unwrap();
    assert_eq!(reviews[0].self_score, 100);
    assert_eq!(reviews[1].self_score, 0);
    assert_eq!(reviews[2].self_score, 50);
    assert_eq!(overall_self_score(&reviews, &cl), Some(54));

    let locked_err = save_review_pass(
        &conn,
        &s1.id,
        "audio",
        &pass_ratings(&cl, "audio", 0),
        &[],
        &BTreeMap::new(),
        &cl,
    )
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

    assert!(set_next_focus(&conn, &s1.id, "Bad item", &["Z9".to_string()], &cl).is_err());
    set_next_focus(
        &conn,
        &s1.id,
        "Hold eye contact at sentence endings",
        &["B7".to_string()],
        &cl,
    )
    .unwrap();
    let s2 = insert_session(&conn, make_session_input("Topic B", "", false)).unwrap();
    assert_eq!(
        s2.previous_focus.as_deref(),
        Some("Hold eye contact at sentence endings")
    );
    assert_eq!(s2.previous_focus_item_ids, vec!["B7".to_string()]);

    delete_session_row(&conn, &s2.id).unwrap();
    assert!(get_session_row(&conn, &s2.id).is_err());
}
