use std::collections::BTreeMap;

use greenroom_lib::config_files::ChecklistsConfig;
use greenroom_lib::db::{ReviewRecord, SessionRow};
use greenroom_lib::metrics::{LongPause, SessionMetrics, TranscriptSegment};
use greenroom_lib::report::{render_report, ReportContext, TrendEntry};

fn sample_checklists() -> ChecklistsConfig {
    serde_json::from_str(include_str!("../../config/checklists.json")).unwrap()
}

fn fill_ratings(cl: &ChecklistsConfig, pass: &str, value: i32) -> BTreeMap<String, i32> {
    cl.passes
        .iter()
        .find(|p| p.pass == pass)
        .unwrap()
        .items
        .iter()
        .map(|i| (i.id.clone(), value))
        .collect()
}

#[test]
fn report_matches_snapshot_with_no_placeholders() {
    let cl = sample_checklists();
    let session = SessionRow {
        id: "fixed-id".to_string(),
        session_number: 4,
        created_at: "2026-12-06T12:00:00Z".to_string(),
        local_date: "2026-12-06".to_string(),
        topic: "Does remote work make teams more productive?".to_string(),
        topic_category: "Technology".to_string(),
        topic_id: Some("t009".to_string()),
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
        research_notes: "Deep work vs onboarding friction.".to_string(),
        recording_file: "sessions/fixed-id/recording.mp4".to_string(),
        recording_duration_ms: 304_000,
        intro_mark_ms: Some(42_000),
        conclusion_mark_ms: Some(256_000),
        marks_invalid: false,
        camera_name: "Integrated Camera".to_string(),
        mic_name: "Microphone Array".to_string(),
        encoder: "h264_nvenc".to_string(),
        status: "reviewed".to_string(),
        previous_focus: Some("Pause silently instead of saying um.".to_string()),
        previous_focus_item_ids: Vec::new(),
        focus_done: Some("yes".to_string()),
        focus_note: Some("Held two silent pauses.".to_string()),
        next_focus: None,
        next_focus_item_ids: Vec::new(),
        transcript_revealed_at: Some("2026-12-06T12:20:00Z".to_string()),
    };

    let mut r_a = fill_ratings(&cl, "audio", 0);
    r_a.insert("A2".to_string(), 1);
    r_a.insert("A8".to_string(), 2);

    let mut r_b = fill_ratings(&cl, "video", 0);
    r_b.insert("B1".to_string(), 1);

    let r_c = fill_ratings(&cl, "both", 0);

    let reviews = vec![
        ReviewRecord {
            pass: "audio".to_string(),
            ratings: r_a,
            red_flags: Vec::new(),
            notes: "Clearer pace.".to_string(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 85,
            scheme_version: 1,
            completed_at: "2026-12-06T12:10:00Z".to_string(),
        },
        ReviewRecord {
            pass: "video".to_string(),
            ratings: r_b,
            red_flags: Vec::new(),
            notes: "".to_string(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 94,
            scheme_version: 1,
            completed_at: "2026-12-06T12:15:00Z".to_string(),
        },
        ReviewRecord {
            pass: "both".to_string(),
            ratings: r_c,
            red_flags: Vec::new(),
            notes: "Good close.".to_string(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 100,
            scheme_version: 1,
            completed_at: "2026-12-06T12:20:00Z".to_string(),
        },
    ];

    let mut candidate_filler_counts = BTreeMap::new();
    candidate_filler_counts.insert("like".to_string(), 4);
    candidate_filler_counts.insert("so".to_string(), 3);
    candidate_filler_counts.insert("you know".to_string(), 2);

    let metrics = SessionMetrics {
        speaking_duration_s: 304.0,
        start_delay_s: 1.0,
        total_words: 720,
        wpm_overall: 142.1,
        wpm_by_minute: vec![148.0, 141.5, 139.2, 140.0, 141.8],
        um_uh_count: 15,
        um_uh_per_min: 3.0,
        candidate_filler_counts,
        candidate_fillers_per_min: 1.8,
        repeat_count: 3,
        false_start_count: 1,
        long_pauses: vec![LongPause {
            at_s: 74.0,
            length_s: 2.8,
        }],
        long_pause_count: 1,
        longest_pause_s: Some(2.8),
        longest_pause_at_s: Some(74.0),
        intro_duration_s: Some(41.0),
        conclusion_duration_s: Some(48.0),
        body_duration_s: 215.0,
        overtime_s: 4.0,
        undertime_s: 0.0,
    };

    let segments = vec![
        TranscriptSegment {
            text: "So [UM] today I want to discuss remote work.".to_string(),
            start: 1.0,
            end: 5.0,
        },
        TranscriptSegment {
            text: "Deep work improves when interruptions drop.".to_string(),
            start: 6.0,
            end: 10.0,
        },
    ];

    let trend = vec![
        TrendEntry {
            um_uh_per_min: Some(6.1),
            candidate_fillers_per_min: Some(4.2),
            wpm_overall: Some(154.0),
            long_pause_count: Some(3),
            self_score: Some(68),
        },
        TrendEntry {
            um_uh_per_min: Some(3.0),
            candidate_fillers_per_min: Some(1.8),
            wpm_overall: Some(142.1),
            long_pause_count: Some(1),
            self_score: Some(92),
        },
    ];

    let md = render_report(&ReportContext {
        session: &session,
        reviews: &reviews,
        checklists: &cl,
        metrics: Some(&metrics),
        asr_device: Some("cuda"),
        asr_model: Some("turbo"),
        asr_seconds: Some(24.6),
        segments: &segments,
        trend: &trend,
    });

    assert!(!md.contains("{{"));
    assert!(md.contains("Notes: n/a"));
    assert!(md.contains("like 4, so 3, you know 2"));
    assert!(md.contains("6.1 → 3.0"));
}
