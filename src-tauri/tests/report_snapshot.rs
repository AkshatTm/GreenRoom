use std::collections::BTreeMap;

use serde_json::Value;

use greenroom_lib::config_files::{bundled_configs, ChecklistsConfig};
use greenroom_lib::db::{ReviewRecord, SessionRow};
use greenroom_lib::metrics::{LongPause, SessionMetrics, TranscriptSegment};
use greenroom_lib::report::{render_report, ReportContext, TrendEntry, NO_SPEECH_NOTICE};
use greenroom_lib::scoring::compute_scores;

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

fn extract_evaluator_json(md: &str) -> Value {
    let marker = "## Data for evaluator\n```json\n";
    let start = md.find(marker).expect("evaluator JSON section missing") + marker.len();
    let rest = &md[start..];
    let end = rest.find("\n```").expect("closing JSON fence missing");
    serde_json::from_str(&rest[..end]).expect("evaluator JSON must parse")
}

fn assert_evaluator_json_has_all_keys(json: &Value) {
    let obj = json.as_object().expect("root must be object");
    for key in [
        "schema_version",
        "app_version",
        "scheme_version",
        "session_number",
        "date",
        "topic_id",
        "topic",
        "category",
        "topic_source",
        "repeat_of_session_number",
        "topic_cycle",
        "research_seconds",
        "target_seconds",
        "technique",
        "items",
        "pass_scores",
        "red_flags",
        "manual_pct",
        "metrics",
        "bands",
        "timekeeper",
        "previous_focus",
    ] {
        assert!(obj.contains_key(key), "missing top-level key {key}");
    }

    let tech = obj["technique"].as_object().unwrap();
    for key in ["plan_line", "planned", "stance", "recommended"] {
        assert!(tech.contains_key(key), "missing technique.{key}");
    }
    let rec = tech["recommended"].as_object().unwrap();
    for key in ["opening", "body_primary", "body_secondary", "points"] {
        assert!(rec.contains_key(key), "missing technique.recommended.{key}");
    }

    let items_manual = obj["items"]["manual"].as_object().unwrap();
    assert_eq!(items_manual.len(), 42, "items.manual must contain all 42 IDs");

    let pass_scores = obj["pass_scores"].as_object().unwrap();
    for key in ["audio", "video", "both"] {
        assert!(pass_scores.contains_key(key), "missing pass_scores.{key}");
    }

    assert!(obj["red_flags"].is_array());

    let manual = obj["manual_pct"].as_object().unwrap();
    for key in ["queen", "prince", "princess"] {
        assert!(manual.contains_key(key), "missing manual_pct.{key}");
    }

    let metrics = obj["metrics"].as_object().unwrap();
    for key in [
        "wpm",
        "um_uh_per_min",
        "real_crutch_per_min",
        "candidate_crutch_per_min_raw",
        "repeats_false_starts_per_min",
        "long_pauses",
        "pauses_over_3s",
        "speaking_seconds",
        "intro_seconds",
        "conclusion_seconds",
        "marks_invalid",
    ] {
        assert!(metrics.contains_key(key), "missing metrics.{key}");
    }

    let bands = obj["bands"].as_object().unwrap();
    for key in ["pace", "um_uh", "repeats_false_starts", "long_pauses"] {
        assert!(bands.contains_key(key), "missing bands.{key}");
    }

    let tk = obj["timekeeper"].as_object().unwrap();
    for key in ["duration", "intro", "conclusion", "total"] {
        assert!(tk.contains_key(key), "missing timekeeper.{key}");
    }

    let prev = obj["previous_focus"].as_object().unwrap();
    for key in ["text", "item_ids", "done", "note"] {
        assert!(prev.contains_key(key), "missing previous_focus.{key}");
    }
}

#[test]
fn bank_session_full_report_snapshot() {
    let configs = bundled_configs().unwrap();
    let cl = &configs.checklists;

    let session = SessionRow {
        id: "fixed-bank-id".to_string(),
        session_number: 12,
        created_at: "2026-12-06T12:00:00Z".to_string(),
        local_date: "2026-12-06".to_string(),
        topic: "Data privacy vs. convenience: what are we really trading?".to_string(),
        topic_category: "Technology".to_string(),
        topic_id: Some("t020".to_string()),
        topic_source: "bank".to_string(),
        topic_cycle: Some(1),
        topic_skips: 1,
        repeat_of_session_id: None,
        scheme_version: 1,
        plan_line: Some("Plan: KWA → SPELT + VAP → PEEP | Stance: Default privacy should never cost extra.".to_string()),
        stance: Some("Default privacy should never cost extra.".to_string()),
        planned_techniques: vec![
            "KWA".to_string(),
            "SPELT".to_string(),
            "VAP".to_string(),
            "PEEP".to_string(),
        ],
        research_seconds: 180,
        target_seconds: 300,
        research_notes: "Plan: KWA → SPELT + VAP → PEEP | Stance: Default privacy should never cost extra.\nBrowser defaults and legal lens.".to_string(),
        recording_file: "sessions/fixed-bank-id/recording.mp4".to_string(),
        recording_duration_ms: 304_000,
        intro_mark_ms: Some(42_000),
        conclusion_mark_ms: Some(256_000),
        marks_invalid: false,
        camera_name: "Integrated Camera".to_string(),
        mic_name: "Microphone Array".to_string(),
        encoder: "h264_nvenc".to_string(),
        status: "reviewed".to_string(),
        previous_focus: Some("Pause silently for one beat instead of saying um.".to_string()),
        previous_focus_item_ids: vec!["A6".to_string(), "A7".to_string()],
        focus_done: Some("partly".to_string()),
        focus_note: Some("Held two silent pauses at transitions.".to_string()),
        next_focus: None,
        next_focus_item_ids: Vec::new(),
        transcript_revealed_at: Some("2026-12-06T12:20:00Z".to_string()),
    };

    let mut r_a = fill_ratings(cl, "audio", 2);
    r_a.insert("A2".to_string(), 1);
    r_a.insert("A6".to_string(), 0);
    let mut r_b = fill_ratings(cl, "video", 2);
    r_b.insert("B6".to_string(), 1);
    let mut r_c = fill_ratings(cl, "both", 2);
    r_c.insert("C4".to_string(), 0);

    let mut notes_a = BTreeMap::new();
    notes_a.insert("queen".to_string(), "[0:42] Pace steadied after opening.".to_string());
    let mut notes_b = BTreeMap::new();
    notes_b.insert("prince".to_string(), "[2:10] Hands stayed in frame.".to_string());
    let mut notes_c = BTreeMap::new();
    notes_c.insert("general".to_string(), "Clear signposting.".to_string());

    let reviews = vec![
        ReviewRecord {
            pass: "audio".to_string(),
            ratings: r_a,
            red_flags: vec!["RF-A2".to_string()],
            notes: String::new(),
            notes_by_pillar: notes_a,
            self_score: 91,
            scheme_version: 1,
            completed_at: "2026-12-06T12:10:00Z".to_string(),
        },
        ReviewRecord {
            pass: "video".to_string(),
            ratings: r_b,
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: notes_b,
            self_score: 96,
            scheme_version: 1,
            completed_at: "2026-12-06T12:15:00Z".to_string(),
        },
        ReviewRecord {
            pass: "both".to_string(),
            ratings: r_c,
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: notes_c,
            self_score: 91,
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
        um_uh_count: 8,
        um_uh_per_min: 1.58,
        candidate_filler_counts,
        candidate_total: 9,
        candidate_fillers_per_min: 1.78,
        repeat_count: 3,
        false_start_count: 1,
        repeats_false_starts_per_min: 0.79,
        long_pauses: vec![LongPause {
            at_s: 74.0,
            length_s: 2.8,
        }],
        long_pause_count: 1,
        longest_pause_s: Some(2.8),
        longest_pause_at_s: Some(74.0),
        pauses_over_3s: 0,
        intro_duration_s: Some(41.0),
        conclusion_duration_s: Some(48.0),
        body_duration_s: 215.0,
        overtime_s: 4.0,
        undertime_s: 0.0,
        computed: None,
    };
    let computed = compute_scores(&metrics, false, &configs.scoring, &configs.thresholds);

    let segments = vec![
        TranscriptSegment {
            text: "So [UM] today I want to discuss data privacy.".to_string(),
            start: 1.0,
            end: 5.0,
        },
        TranscriptSegment {
            text: "Default privacy should never cost extra.".to_string(),
            start: 6.0,
            end: 10.0,
        },
    ];

    let trend = vec![
        TrendEntry {
            scheme_version: 0,
            um_uh_per_min: Some(4.2),
            candidate_fillers_per_min: Some(5.0),
            repeats_false_starts_per_min: Some(1.6),
            wpm_overall: Some(154.0),
            long_pause_count: Some(3),
            queen_pct: None,
            prince_pct: None,
            princess_pct: None,
            timekeeper_total: None,
        },
        TrendEntry {
            scheme_version: 1,
            um_uh_per_min: Some(1.58),
            candidate_fillers_per_min: Some(1.78),
            repeats_false_starts_per_min: Some(0.79),
            wpm_overall: Some(142.1),
            long_pause_count: Some(1),
            queen_pct: Some(90.6),
            prince_pct: Some(96.9),
            princess_pct: Some(90.0),
            timekeeper_total: Some(5),
        },
    ];

    let md = render_report(&ReportContext {
        session: &session,
        repeat_of_session_number: None,
        topic_bank_cycle: 1,
        topic_bank_done: 12,
        topic_bank_total: 150,
        app_version: "3.0.0",
        reviews: &reviews,
        checklists: cl,
        techniques: &configs.techniques,
        metrics: Some(&metrics),
        computed: Some(&computed),
        asr_device: Some("cuda"),
        asr_model: Some("turbo"),
        asr_seconds: Some(24.6),
        segments: &segments,
        trend: &trend,
    });

    assert!(!md.contains("{{"));
    let parsed = extract_evaluator_json(&md);
    assert_evaluator_json_has_all_keys(&parsed);
    assert_eq!(parsed["previous_focus"]["done"], "partly");
    assert_eq!(parsed["timekeeper"]["total"], 5);
    assert_eq!(parsed["bands"]["pace"], 4);
    insta::assert_snapshot!("bank_session_full_report", md);
}

#[test]
fn custom_session_no_marks_failed_processing_snapshot() {
    let configs = bundled_configs().unwrap();
    let cl = &configs.checklists;

    let session = SessionRow {
        id: "fixed-custom-id".to_string(),
        session_number: 13,
        created_at: "2026-12-07T09:00:00Z".to_string(),
        local_date: "2026-12-07".to_string(),
        topic: "Why writing clarifies thinking".to_string(),
        topic_category: "Abstract".to_string(),
        topic_id: None,
        topic_source: "custom".to_string(),
        topic_cycle: None,
        topic_skips: 0,
        repeat_of_session_id: None,
        scheme_version: 1,
        plan_line: None,
        stance: None,
        planned_techniques: Vec::new(),
        research_seconds: 60,
        target_seconds: 300,
        research_notes: String::new(),
        recording_file: "sessions/fixed-custom-id/recording.mp4".to_string(),
        recording_duration_ms: 190_000,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        camera_name: "Integrated Camera".to_string(),
        mic_name: "Microphone Array".to_string(),
        encoder: "libx264".to_string(),
        status: "error".to_string(),
        previous_focus: None,
        previous_focus_item_ids: Vec::new(),
        focus_done: Some("skipped".to_string()),
        focus_note: None,
        next_focus: None,
        next_focus_item_ids: Vec::new(),
        transcript_revealed_at: Some("2026-12-07T09:15:00Z".to_string()),
    };

    let reviews = vec![
        ReviewRecord {
            pass: "audio".to_string(),
            ratings: fill_ratings(cl, "audio", 1),
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 50,
            scheme_version: 1,
            completed_at: "2026-12-07T09:05:00Z".to_string(),
        },
        ReviewRecord {
            pass: "video".to_string(),
            ratings: fill_ratings(cl, "video", 1),
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 50,
            scheme_version: 1,
            completed_at: "2026-12-07T09:10:00Z".to_string(),
        },
        ReviewRecord {
            pass: "both".to_string(),
            ratings: fill_ratings(cl, "both", 1),
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 50,
            scheme_version: 1,
            completed_at: "2026-12-07T09:15:00Z".to_string(),
        },
    ];

    let md = render_report(&ReportContext {
        session: &session,
        repeat_of_session_number: None,
        topic_bank_cycle: 1,
        topic_bank_done: 12,
        topic_bank_total: 150,
        app_version: "3.0.0",
        reviews: &reviews,
        checklists: cl,
        techniques: &configs.techniques,
        metrics: None,
        computed: None,
        asr_device: None,
        asr_model: None,
        asr_seconds: None,
        segments: &[],
        trend: &[],
    });

    assert!(!md.contains("{{"));
    let parsed = extract_evaluator_json(&md);
    assert_evaluator_json_has_all_keys(&parsed);
    assert!(parsed["topic_id"].is_null());
    assert!(parsed["red_flags"].as_array().unwrap().is_empty());
    assert!(parsed["bands"]["pace"].is_null());
    assert!(parsed["timekeeper"]["total"].is_null());
    assert!(parsed["previous_focus"]["text"].is_null());
    assert!(parsed["previous_focus"]["item_ids"].is_null());
    assert!(parsed["previous_focus"]["done"].is_null());
    assert!(parsed["previous_focus"]["note"].is_null());
    insta::assert_snapshot!("custom_session_no_marks_failed_asr_report", md);
}

#[test]
fn zero_words_report_shows_no_speech_notice_and_null_bands() {
    let configs = bundled_configs().unwrap();
    let cl = &configs.checklists;

    let session = SessionRow {
        id: "zero-words-id".to_string(),
        session_number: 14,
        created_at: "2026-12-07T10:00:00Z".to_string(),
        local_date: "2026-12-07".to_string(),
        topic: "Silence test".to_string(),
        topic_category: "Abstract".to_string(),
        topic_id: None,
        topic_source: "custom".to_string(),
        topic_cycle: None,
        topic_skips: 0,
        repeat_of_session_id: None,
        scheme_version: 1,
        plan_line: None,
        stance: None,
        planned_techniques: Vec::new(),
        research_seconds: 60,
        target_seconds: 300,
        research_notes: String::new(),
        recording_file: "sessions/zero-words-id/recording.mp4".to_string(),
        recording_duration_ms: 15_000,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        camera_name: "Integrated Camera".to_string(),
        mic_name: "Microphone Array".to_string(),
        encoder: "libx264".to_string(),
        status: "reviewed".to_string(),
        previous_focus: None,
        previous_focus_item_ids: Vec::new(),
        focus_done: Some("skipped".to_string()),
        focus_note: None,
        next_focus: None,
        next_focus_item_ids: Vec::new(),
        transcript_revealed_at: Some("2026-12-07T10:05:00Z".to_string()),
    };

    let metrics = SessionMetrics {
        speaking_duration_s: 0.0,
        start_delay_s: 0.0,
        total_words: 0,
        wpm_overall: 0.0,
        wpm_by_minute: Vec::new(),
        um_uh_count: 0,
        um_uh_per_min: 0.0,
        candidate_filler_counts: BTreeMap::new(),
        candidate_total: 0,
        candidate_fillers_per_min: 0.0,
        repeat_count: 0,
        false_start_count: 0,
        repeats_false_starts_per_min: 0.0,
        long_pauses: Vec::new(),
        long_pause_count: 0,
        longest_pause_s: None,
        longest_pause_at_s: None,
        pauses_over_3s: 0,
        intro_duration_s: None,
        conclusion_duration_s: None,
        body_duration_s: 0.0,
        overtime_s: 0.0,
        undertime_s: 300.0,
        computed: None,
    };
    let computed = compute_scores(&metrics, false, &configs.scoring, &configs.thresholds);

    let md = render_report(&ReportContext {
        session: &session,
        repeat_of_session_number: None,
        topic_bank_cycle: 1,
        topic_bank_done: 12,
        topic_bank_total: 150,
        app_version: "3.0.0",
        reviews: &[],
        checklists: cl,
        techniques: &configs.techniques,
        metrics: Some(&metrics),
        computed: Some(&computed),
        asr_device: Some("cuda"),
        asr_model: Some("turbo"),
        asr_seconds: Some(1.2),
        segments: &[],
        trend: &[],
    });

    assert!(md.contains(NO_SPEECH_NOTICE));
    assert!(!md.contains("{{"));
    let parsed = extract_evaluator_json(&md);
    assert_evaluator_json_has_all_keys(&parsed);
    assert!(parsed["bands"]["pace"].is_null());
    assert!(parsed["bands"]["um_uh"].is_null());
    assert!(parsed["bands"]["repeats_false_starts"].is_null());
    assert!(parsed["bands"]["long_pauses"].is_null());
    assert_eq!(parsed["timekeeper"]["total"], 0);
    assert_eq!(parsed["red_flags"], serde_json::json!(["RF-C4"]));
    assert!(md.contains("Automatic: RF-C4 yes, RF-C5 no"));
}
