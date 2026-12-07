use std::collections::BTreeMap;

use serde::Deserialize;
use greenroom_lib::config_files::ThresholdsConfig;
use greenroom_lib::metrics::{compute_metrics, MetricsInput, WordTiming};

#[derive(Deserialize)]
struct ExpectedMetrics {
    speaking_duration_s: f64,
    start_delay_s: f64,
    total_words: usize,
    um_uh_count: usize,
    candidate_filler_counts: BTreeMap<String, usize>,
    repeat_count: usize,
    false_start_count: usize,
    long_pause_count: usize,
    longest_pause_s: Option<f64>,
    longest_pause_at_s: Option<f64>,
    intro_duration_s: Option<f64>,
    conclusion_duration_s: Option<f64>,
    body_duration_s: f64,
    overtime_s: f64,
    undertime_s: f64,
    wpm_overall: Option<f64>,
    wpm_by_minute: Option<Vec<f64>>,
    um_uh_per_min: Option<f64>,
    candidate_total: Option<usize>,
    candidate_fillers_per_min: Option<f64>,
    repeats_false_starts_per_min: Option<f64>,
    pauses_over_3s: Option<usize>,
}

#[derive(Deserialize)]
struct MetricsFixture {
    name: String,
    words: Vec<WordTiming>,
    recording_duration_s: f64,
    intro_mark_ms: Option<i64>,
    conclusion_mark_ms: Option<i64>,
    marks_invalid: bool,
    target_seconds: u32,
    expected: ExpectedMetrics,
}

fn assert_close(actual: f64, expected: f64, label: &str) {
    assert!(
        (actual - expected).abs() < 1e-6,
        "{label}: actual={actual} expected={expected}"
    );
}

fn assert_opt_close(actual: Option<f64>, expected: Option<f64>, label: &str) {
    match (actual, expected) {
        (Some(a), Some(e)) => assert_close(a, e, label),
        (None, None) => {}
        _ => panic!("{label}: actual={actual:?} expected={expected:?}"),
    }
}

fn run_fixture(raw: &str) {
    let fixture: MetricsFixture = serde_json::from_str(raw).unwrap();
    let thresholds: ThresholdsConfig =
        serde_json::from_str(include_str!("../../config/thresholds.json")).unwrap();
    let sound: Vec<String> =
        serde_json::from_str(include_str!("../../config/fillers_sound.json")).unwrap();
    let candidate: Vec<String> =
        serde_json::from_str(include_str!("../../config/fillers_candidate.json")).unwrap();

    let actual = compute_metrics(&MetricsInput {
        words: &fixture.words,
        recording_duration_s: fixture.recording_duration_s,
        intro_mark_ms: fixture.intro_mark_ms,
        conclusion_mark_ms: fixture.conclusion_mark_ms,
        marks_invalid: fixture.marks_invalid,
        target_seconds: fixture.target_seconds,
        thresholds: &thresholds,
        fillers_sound: &sound,
        fillers_candidate: &candidate,
    });

    let tag = &fixture.name;
    assert_close(actual.speaking_duration_s, fixture.expected.speaking_duration_s, tag);
    assert_close(actual.start_delay_s, fixture.expected.start_delay_s, tag);
    assert_eq!(actual.total_words, fixture.expected.total_words, "{tag} total_words");
    assert_eq!(actual.um_uh_count, fixture.expected.um_uh_count, "{tag} um_uh_count");
    assert_eq!(
        actual.candidate_filler_counts,
        fixture.expected.candidate_filler_counts,
        "{tag} candidate_filler_counts"
    );
    assert_eq!(actual.repeat_count, fixture.expected.repeat_count, "{tag} repeat_count");
    assert_eq!(
        actual.false_start_count,
        fixture.expected.false_start_count,
        "{tag} false_start_count"
    );
    assert_eq!(
        actual.long_pause_count,
        fixture.expected.long_pause_count,
        "{tag} long_pause_count"
    );
    assert_opt_close(actual.longest_pause_s, fixture.expected.longest_pause_s, tag);
    assert_opt_close(
        actual.longest_pause_at_s,
        fixture.expected.longest_pause_at_s,
        tag,
    );
    assert_opt_close(actual.intro_duration_s, fixture.expected.intro_duration_s, tag);
    assert_opt_close(
        actual.conclusion_duration_s,
        fixture.expected.conclusion_duration_s,
        tag,
    );
    assert_close(actual.body_duration_s, fixture.expected.body_duration_s, tag);
    assert_close(actual.overtime_s, fixture.expected.overtime_s, tag);
    assert_close(actual.undertime_s, fixture.expected.undertime_s, tag);
    if let Some(expected_wpm) = fixture.expected.wpm_overall {
        assert_close(actual.wpm_overall, expected_wpm, tag);
    }
    if let Some(expected_buckets) = fixture.expected.wpm_by_minute {
        assert_eq!(actual.wpm_by_minute.len(), expected_buckets.len(), "{tag} buckets");
        for (a, e) in actual.wpm_by_minute.iter().zip(expected_buckets.iter()) {
            assert_close(*a, *e, tag);
        }
    }
    if let Some(expected_um_uh_rate) = fixture.expected.um_uh_per_min {
        assert_close(actual.um_uh_per_min, expected_um_uh_rate, tag);
    }
    if let Some(expected_cand_total) = fixture.expected.candidate_total {
        assert_eq!(actual.candidate_total, expected_cand_total, "{tag} candidate_total");
    }
    if let Some(expected_cand_rate) = fixture.expected.candidate_fillers_per_min {
        assert_close(actual.candidate_fillers_per_min, expected_cand_rate, tag);
    }
    if let Some(expected_rfs_rate) = fixture.expected.repeats_false_starts_per_min {
        assert_close(actual.repeats_false_starts_per_min, expected_rfs_rate, tag);
    }
    if let Some(expected_pauses_over_3s) = fixture.expected.pauses_over_3s {
        assert_eq!(actual.pauses_over_3s, expected_pauses_over_3s, "{tag} pauses_over_3s");
    }
}

#[test]
fn verifies_all_metrics_fixtures() {
    run_fixture(include_str!("fixtures/empty.json"));
    run_fixture(include_str!("fixtures/single_word.json"));
    run_fixture(include_str!("fixtures/fillers_and_repeats.json"));
    run_fixture(include_str!("fixtures/invalid_marks.json"));
    run_fixture(include_str!("fixtures/multiminute_rates.json"));
}
