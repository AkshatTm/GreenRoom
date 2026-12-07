use std::collections::BTreeMap;

use greenroom_lib::config_files::{ChecklistsConfig, ScoringConfig, ThresholdsConfig};
use greenroom_lib::db::ReviewRecord;
use greenroom_lib::metrics::{compute_metrics, MetricsInput, SessionMetrics};
use greenroom_lib::scoring::{
    band_long_pauses, band_pace, band_rate_per_min, compute_auto_flags, compute_manual_pillar_pct,
    compute_scores, compute_timekeeper, find_lowest_rated_items, round_half_up_1dp,
    round_half_up_i32,
};

fn load_scoring() -> ScoringConfig {
    serde_json::from_str(include_str!("../../config/scoring.json")).unwrap()
}

fn load_thresholds() -> ThresholdsConfig {
    serde_json::from_str(include_str!("../../config/thresholds.json")).unwrap()
}

fn load_checklists() -> ChecklistsConfig {
    serde_json::from_str(include_str!("../../config/checklists.json")).unwrap()
}

#[test]
fn tests_rounding_and_pace_band_boundaries() {
    let scoring = load_scoring();

    assert_eq!(round_half_up_i32(-5.0), 0);
    assert_eq!(round_half_up_i32(f64::NAN), 0);
    assert_eq!(round_half_up_i32(129.4), 129);
    assert_eq!(round_half_up_i32(129.5), 130);
    assert_eq!(round_half_up_1dp(f64::INFINITY), 0.0);
    assert_eq!(round_half_up_1dp(-1.25), -1.3);
    assert_eq!(round_half_up_1dp(1.04), 1.0);
    assert_eq!(round_half_up_1dp(1.05), 1.1);

    let cases: &[(f64, i32)] = &[
        (0.0, 0),
        (99.4, 0),
        (99.5, 1),
        (100.0, 1),
        (109.4, 1),
        (109.5, 2),
        (110.0, 2),
        (119.4, 2),
        (119.5, 3),
        (120.0, 3),
        (129.4, 3),
        (129.5, 4),
        (130.0, 4),
        (160.0, 4),
        (160.4, 4),
        (160.5, 3),
        (161.0, 3),
        (175.0, 3),
        (175.4, 3),
        (175.5, 2),
        (176.0, 2),
        (190.0, 2),
        (190.4, 2),
        (190.5, 1),
        (191.0, 1),
        (200.0, 1),
        (200.4, 1),
        (200.5, 0),
        (201.0, 0),
    ];
    for &(wpm, expected) in cases {
        assert_eq!(
            band_pace(wpm, &scoring),
            expected,
            "wpm={wpm} expected={expected}"
        );
    }
}

#[test]
fn tests_rate_and_long_pause_band_boundaries() {
    let scoring = load_scoring();

    let um_cases: &[(f64, i32)] = &[
        (0.0, 4),
        (1.0, 4),
        (1.04, 4),
        (1.05, 3),
        (2.0, 3),
        (2.04, 3),
        (2.05, 2),
        (4.0, 2),
        (4.05, 1),
        (6.0, 1),
        (6.05, 0),
    ];
    for &(rate, expected) in um_cases {
        assert_eq!(
            band_rate_per_min(rate, &scoring.um_uh_max_per_band),
            expected,
            "um_uh rate={rate}"
        );
    }

    let rfs_cases: &[(f64, i32)] = &[
        (0.0, 4),
        (0.5, 4),
        (0.54, 4),
        (0.55, 3),
        (1.0, 3),
        (1.05, 2),
        (2.0, 2),
        (2.05, 1),
        (3.0, 1),
        (3.05, 0),
    ];
    for &(rate, expected) in rfs_cases {
        assert_eq!(
            band_rate_per_min(rate, &scoring.repeats_false_starts_max_per_band),
            expected,
            "rfs rate={rate}"
        );
    }

    let pause_cases: &[(usize, i32)] = &[
        (0, 4),
        (1, 4),
        (2, 3),
        (3, 2),
        (4, 2),
        (5, 1),
        (6, 1),
        (7, 0),
    ];
    for &(count, expected) in pause_cases {
        assert_eq!(
            band_long_pauses(count, &scoring),
            expected,
            "pauses={count}"
        );
    }
}

#[test]
fn tests_timekeeper_and_auto_flag_boundaries() {
    let scoring = load_scoring();
    let thresholds = load_thresholds();

    let duration_cases: &[(f64, i32)] = &[
        (0.0, 0),
        (209.9, 0),
        (210.0, 1),
        (239.9, 1),
        (240.0, 2),
        (269.9, 2),
        (270.0, 3),
        (315.9, 3),
        (316.0, 2),
        (345.9, 2),
        (346.0, 1),
        (375.9, 1),
        (376.0, 0),
    ];
    for &(secs, expected_dur) in duration_cases {
        let tk = compute_timekeeper(secs, None, None, false, &scoring);
        assert_eq!(tk.duration, expected_dur, "d={secs}");
        assert_eq!(tk.intro, 0);
        assert_eq!(tk.conclusion, 0);
        assert_eq!(tk.total, expected_dur);
    }

    assert_eq!(
        compute_timekeeper(300.0, Some(14.9), Some(14.9), false, &scoring).total,
        3
    );
    assert_eq!(
        compute_timekeeper(300.0, Some(15.0), Some(15.0), false, &scoring).total,
        5
    );
    assert_eq!(
        compute_timekeeper(300.0, Some(60.9), Some(60.9), false, &scoring).total,
        5
    );
    assert_eq!(
        compute_timekeeper(300.0, Some(61.0), Some(61.0), false, &scoring).total,
        3
    );
    let invalid = compute_timekeeper(300.0, Some(30.0), Some(30.0), true, &scoring);
    assert_eq!(invalid.duration, 3);
    assert_eq!(invalid.intro, 0);
    assert_eq!(invalid.conclusion, 0);
    assert_eq!(invalid.total, 3);

    let f_under = compute_auto_flags(239.9, &thresholds);
    assert!(f_under.rf_c4);
    assert!(!f_under.rf_c5);

    let f_ok_lo = compute_auto_flags(240.0, &thresholds);
    assert!(!f_ok_lo.rf_c4);
    assert!(!f_ok_lo.rf_c5);

    let f_ok_hi = compute_auto_flags(330.9, &thresholds);
    assert!(!f_ok_hi.rf_c4);
    assert!(!f_ok_hi.rf_c5);

    let f_over = compute_auto_flags(331.0, &thresholds);
    assert!(!f_over.rf_c4);
    assert!(f_over.rf_c5);
}

#[test]
fn tests_compute_scores_normal_and_zero_words_case() {
    let scoring = load_scoring();
    let thresholds = load_thresholds();

    let normal_metrics = SessionMetrics {
        speaking_duration_s: 295.4,
        start_delay_s: 0.0,
        total_words: 710,
        wpm_overall: 144.2,
        wpm_by_minute: Vec::new(),
        um_uh_count: 4,
        um_uh_per_min: 0.81,
        candidate_filler_counts: BTreeMap::new(),
        candidate_total: 0,
        candidate_fillers_per_min: 0.0,
        repeat_count: 0,
        false_start_count: 0,
        repeats_false_starts_per_min: 0.61,
        long_pauses: Vec::new(),
        long_pause_count: 2,
        longest_pause_s: None,
        longest_pause_at_s: None,
        pauses_over_3s: 0,
        intro_duration_s: Some(35.0),
        conclusion_duration_s: Some(42.0),
        body_duration_s: 218.4,
        overtime_s: 0.0,
        undertime_s: 4.6,
        computed: None,
    };
    let normal = compute_scores(&normal_metrics, false, &scoring, &thresholds);
    assert!(!normal.no_speech_detected);
    assert_eq!(normal.bands.pace, Some(4));
    assert_eq!(normal.bands.um_uh, Some(4));
    assert_eq!(normal.bands.repeats_false_starts, Some(3));
    assert_eq!(normal.bands.long_pauses, Some(3));
    assert_eq!(normal.timekeeper.total, 5);
    assert!(!normal.auto_flags.rf_c4);
    assert!(!normal.auto_flags.rf_c5);

    let zero_metrics = compute_metrics(&MetricsInput {
        words: &[],
        recording_duration_s: 30.0,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        target_seconds: 300,
        thresholds: &thresholds,
        fillers_sound: &[],
        fillers_candidate: &[],
    });
    let zero = compute_scores(&zero_metrics, false, &scoring, &thresholds);
    assert!(zero.no_speech_detected);
    assert_eq!(zero.bands.pace, None);
    assert_eq!(zero.bands.um_uh, None);
    assert_eq!(zero.bands.repeats_false_starts, None);
    assert_eq!(zero.bands.long_pauses, None);
    assert_eq!(zero.timekeeper.total, 0);
    assert!(zero.auto_flags.rf_c4);
    assert!(!zero.auto_flags.rf_c5);
}

#[test]
fn tests_manual_pillar_pct_and_lowest_items_on_42_item_fixture() {
    let checklists = load_checklists();
    assert!(compute_manual_pillar_pct(&[], &checklists).is_none());
    assert!(find_lowest_rated_items(&[], &checklists).is_none());

    let mut reviews = Vec::new();
    for pass in &checklists.passes {
        let mut ratings = BTreeMap::new();
        for item in &pass.items {
            let score = match item.pillar.as_str() {
                "queen" => {
                    if item.id == "A1" {
                        0
                    } else if item.id == "A2" || item.id == "A3" {
                        1
                    } else {
                        2
                    }
                }
                "prince" => {
                    if item.id == "B1" {
                        0
                    } else {
                        1
                    }
                }
                "princess" => 2,
                _ => 2,
            };
            ratings.insert(item.id.clone(), score);
        }
        reviews.push(ReviewRecord {
            pass: pass.pass.clone(),
            ratings,
            red_flags: Vec::new(),
            notes: String::new(),
            notes_by_pillar: BTreeMap::new(),
            self_score: 0,
            scheme_version: 1,
            completed_at: "2026-12-07T00:00:00Z".to_string(),
        });
    }

    let pct = compute_manual_pillar_pct(&reviews, &checklists).unwrap();
    assert_eq!(pct.queen_max, 32);
    assert_eq!(pct.queen_raw, 28);
    assert_eq!(pct.queen, 87.5);

    assert_eq!(pct.prince_max, 32);
    assert_eq!(pct.prince_raw, 15);
    assert_eq!(pct.prince, 46.9);

    assert_eq!(pct.princess_max, 20);
    assert_eq!(pct.princess_raw, 20);
    assert_eq!(pct.princess, 100.0);

    let lowest = find_lowest_rated_items(&reviews, &checklists).unwrap();
    let lowest_ids: Vec<&str> = lowest.iter().map(|(id, _)| id.as_str()).collect();
    assert_eq!(lowest_ids, vec!["A1", "B1"]);

    for rev in &mut reviews {
        for val in rev.ratings.values_mut() {
            if *val == 0 {
                *val = 1;
            }
        }
    }
    let ones_only = find_lowest_rated_items(&reviews, &checklists).unwrap();
    assert_eq!(ones_only.len(), 5);

    for rev in &mut reviews {
        for val in rev.ratings.values_mut() {
            *val = 2;
        }
    }
    let all_twos = find_lowest_rated_items(&reviews, &checklists).unwrap();
    assert!(all_twos.is_empty());

    let mut legacy_reviews = reviews.clone();
    legacy_reviews[0].scheme_version = 0;
    assert!(compute_manual_pillar_pct(&legacy_reviews, &checklists).is_none());
    assert!(find_lowest_rated_items(&legacy_reviews, &checklists).is_none());

    let mut empty_checklists = checklists.clone();
    empty_checklists.passes.clear();
    assert!(compute_manual_pillar_pct(&reviews, &empty_checklists).is_none());
}
