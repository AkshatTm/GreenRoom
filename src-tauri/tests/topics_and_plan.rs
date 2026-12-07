use greenroom_lib::config_files::TopicEntry;
use greenroom_lib::db::{
    backfill_legacy_topic_ids, delete_session_row, get_session_row, insert_session,
    open_memory_database, NewSessionInput,
};
use greenroom_lib::topics::{
    active_cycle_and_used, consume_offered_skips, draw_topic_with_rng, get_topic_state_with_rng,
    parse_plan_line,
};

fn mini_bank() -> Vec<TopicEntry> {
    vec![
        TopicEntry {
            id: "t001".to_string(),
            category: "Interview".to_string(),
            text: "Topic One".to_string(),
        },
        TopicEntry {
            id: "t002".to_string(),
            category: "Interview".to_string(),
            text: "Topic Two".to_string(),
        },
        TopicEntry {
            id: "t003".to_string(),
            category: "Technology".to_string(),
            text: "Topic Three".to_string(),
        },
    ]
}

fn make_session(
    topic_id: Option<&str>,
    topic: &str,
    category: &str,
    source: &str,
    cycle: Option<i64>,
) -> NewSessionInput {
    NewSessionInput {
        id: None,
        local_date: Some("2026-12-07".to_string()),
        topic: topic.to_string(),
        topic_category: category.to_string(),
        topic_id: topic_id.map(String::from),
        topic_source: source.to_string(),
        topic_cycle: cycle,
        topic_skips: 0,
        repeat_of_session_id: None,
        scheme_version: 1,
        plan_line: None,
        stance: None,
        planned_techniques: Vec::new(),
        research_seconds: 180,
        target_seconds: 300,
        research_notes: String::new(),
        recording_file: "sessions/x/recording.mp4".to_string(),
        recording_duration_ms: 300_000,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        camera_name: String::new(),
        mic_name: String::new(),
        encoder: "h264_nvenc".to_string(),
    }
}

#[test]
fn topic_bank_cycles_skips_persistence_and_freeing() {
    let conn = open_memory_database().unwrap();
    let bank = mini_bank();

    let state1 = get_topic_state_with_rng(&conn, &bank, 2, |_| 0).unwrap();
    assert_eq!(state1.cycle, 1);
    assert_eq!(state1.done, 0);
    assert_eq!(state1.total, 3);
    assert_eq!(state1.offered.as_ref().unwrap().topic.id, "t001");
    assert_eq!(state1.offered.as_ref().unwrap().skips_left, 2);

    let state_reopen = get_topic_state_with_rng(&conn, &bank, 2, |_| 2).unwrap();
    assert_eq!(state_reopen.offered.as_ref().unwrap().topic.id, "t001");
    assert_eq!(state_reopen.offered.as_ref().unwrap().skips_used, 0);

    let after_skip1 = draw_topic_with_rng(&conn, &bank, None, true, 2, |_| 0).unwrap();
    assert_eq!(after_skip1.offered.as_ref().unwrap().topic.id, "t002");
    assert_eq!(after_skip1.offered.as_ref().unwrap().skips_used, 1);
    assert_eq!(after_skip1.offered.as_ref().unwrap().skips_left, 1);

    let after_filter =
        draw_topic_with_rng(&conn, &bank, Some("Technology".to_string()), false, 2, |_| 0)
            .unwrap();
    assert_eq!(after_filter.offered.as_ref().unwrap().topic.id, "t003");
    assert_eq!(after_filter.offered.as_ref().unwrap().skips_used, 1);

    let after_skip2 = draw_topic_with_rng(&conn, &bank, None, true, 2, |_| 0).unwrap();
    assert_eq!(after_skip2.offered.as_ref().unwrap().skips_used, 2);
    assert_eq!(after_skip2.offered.as_ref().unwrap().skips_left, 0);
    assert!(draw_topic_with_rng(&conn, &bank, None, true, 2, |_| 0).is_err());

    assert!(draw_topic_with_rng(&conn, &bank, None, true, 0, |_| 0).is_err());

    let (_, used_before_save) = active_cycle_and_used(&conn, &bank).unwrap();
    assert!(used_before_save.is_empty());

    let skips = consume_offered_skips(&conn).unwrap();
    assert_eq!(skips, 2);

    let s1 = insert_session(&conn, make_session(Some("t001"), "Topic One", "Interview", "bank", Some(1))).unwrap();
    let _custom = insert_session(&conn, make_session(None, "My Custom", "Social", "custom", None)).unwrap();
    let _repeat = insert_session(&conn, make_session(Some("t001"), "Topic One", "Interview", "repeat", None)).unwrap();

    let s2 = insert_session(&conn, make_session(Some("t002"), "Topic Two", "Interview", "bank", Some(1))).unwrap();

    let empty_cat =
        draw_topic_with_rng(&conn, &bank, Some("Interview".to_string()), false, 2, |_| 0).unwrap();
    assert!(empty_cat.filtered_pool_empty);
    assert!(empty_cat.offered.is_none());

    let only_left = draw_topic_with_rng(&conn, &bank, None, false, 2, |_| 0).unwrap();
    assert_eq!(only_left.offered.as_ref().unwrap().topic.id, "t003");

    insert_session(&conn, make_session(Some("t003"), "Topic Three", "Technology", "bank", Some(1)))
        .unwrap();
    let (next_cycle, used_next) = active_cycle_and_used(&conn, &bank).unwrap();
    assert_eq!(next_cycle, 2);
    assert!(used_next.is_empty());

    delete_session_row(&conn, &s2.id).unwrap();
    let (cycle_after_del, used_after_del) = active_cycle_and_used(&conn, &bank).unwrap();
    assert_eq!(cycle_after_del, 1);
    assert!(used_after_del.contains("t001"));
    assert!(!used_after_del.contains("t002"));
    assert!(used_after_del.contains("t003"));

    let _ = s1;
}

#[test]
fn legacy_sessions_backfill_topic_id_without_consuming_pool() {
    let conn = open_memory_database().unwrap();
    let bank = mini_bank();
    let legacy = insert_session(
        &conn,
        make_session(None, "  topic two  ", "Interview", "legacy", None),
    )
    .unwrap();
    let unmatched = insert_session(
        &conn,
        make_session(None, "Old Retired Topic", "Social", "legacy", None),
    )
    .unwrap();

    let count = backfill_legacy_topic_ids(&conn, &bank).unwrap();
    assert_eq!(count, 1);
    assert_eq!(
        get_session_row(&conn, &legacy.id).unwrap().topic_id.as_deref(),
        Some("t002")
    );
    assert_eq!(get_session_row(&conn, &unmatched.id).unwrap().topic_id, None);

    let (_, used) = active_cycle_and_used(&conn, &bank).unwrap();
    assert!(used.is_empty());
}

#[test]
fn parses_plan_lines_and_handles_edge_cases() {
    let valid = parse_plan_line(
        "\n  Plan: KWA → SPELT + VAP → PEEP | Stance: Delimitation needs a cap.\nExtra notes",
    );
    assert_eq!(
        valid.plan_line.as_deref(),
        Some("Plan: KWA → SPELT + VAP → PEEP | Stance: Delimitation needs a cap.")
    );
    assert_eq!(valid.stance.as_deref(), Some("Delimitation needs a cap."));
    assert_eq!(valid.planned_techniques, vec!["KWA", "SPELT", "VAP", "PEEP"]);

    let ascii = parse_plan_line("plan: kwa -> popbeans -> scamper -> kwa -> peep | stance: Mixed case");
    assert_eq!(
        ascii.planned_techniques,
        vec!["KWA", "POPBEANS", "SCAMPER", "PEEP"]
    );
    assert_eq!(ascii.stance.as_deref(), Some("Mixed case"));

    let unknown_words = parse_plan_line("Plan: Direct opening + foo + STARL | Stance: Yes");
    assert_eq!(unknown_words.planned_techniques, vec!["STARL"]);

    let missing_stance = parse_plan_line("Plan: KWA -> VAP -> PEEP");
    assert_eq!(missing_stance.plan_line, None);
    assert!(missing_stance.planned_techniques.is_empty());

    let empty = parse_plan_line("   \n  ");
    assert_eq!(empty.plan_line, None);
}
