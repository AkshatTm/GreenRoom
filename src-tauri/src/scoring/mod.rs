use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::config_files::{ChecklistsConfig, ScoringConfig, ThresholdsConfig};
use crate::db::ReviewRecord;
use crate::metrics::SessionMetrics;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ComputedBands {
    pub pace: Option<i32>,
    pub um_uh: Option<i32>,
    pub repeats_false_starts: Option<i32>,
    pub long_pauses: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TimekeeperScore {
    pub duration: i32,
    pub intro: i32,
    pub conclusion: i32,
    pub total: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AutoRedFlags {
    pub rf_c4: bool,
    pub rf_c5: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ComputedScores {
    pub no_speech_detected: bool,
    pub bands: ComputedBands,
    pub timekeeper: TimekeeperScore,
    pub auto_flags: AutoRedFlags,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ManualPillarPct {
    pub queen: f64,
    pub prince: f64,
    pub princess: f64,
    pub queen_raw: i32,
    pub queen_max: i32,
    pub prince_raw: i32,
    pub prince_max: i32,
    pub princess_raw: i32,
    pub princess_max: i32,
}

pub fn round_half_up_i32(value: f64) -> i32 {
    if !value.is_finite() || value <= 0.0 {
        return 0;
    }
    (value + 0.5 + 1e-9).floor() as i32
}

pub fn round_half_up_1dp(value: f64) -> f64 {
    if !value.is_finite() {
        return 0.0;
    }
    let scaled = value * 10.0;
    let rounded = if scaled >= 0.0 {
        (scaled + 0.5 + 1e-9).floor()
    } else {
        (scaled - 0.5 - 1e-9).ceil()
    };
    rounded / 10.0
}

pub fn band_pace(wpm: f64, scoring: &ScoringConfig) -> i32 {
    let rounded = round_half_up_i32(wpm);
    for band in &scoring.pace_bands {
        if band
            .ranges
            .iter()
            .any(|range| rounded >= range[0] && rounded <= range[1])
        {
            return band.score;
        }
    }
    0
}

pub fn band_rate_per_min(rate: f64, max_per_band: &[f64]) -> i32 {
    let rounded = round_half_up_1dp(rate);
    let scores = [4, 3, 2, 1];
    for (idx, &limit) in max_per_band.iter().take(4).enumerate() {
        if rounded <= limit + 1e-9 {
            return scores[idx];
        }
    }
    0
}

pub fn band_long_pauses(count: usize, scoring: &ScoringConfig) -> i32 {
    for band in &scoring.long_pause_bands {
        if count <= band.max {
            return band.score;
        }
    }
    0
}

pub fn compute_timekeeper(
    speaking_duration_s: f64,
    intro_duration_s: Option<f64>,
    conclusion_duration_s: Option<f64>,
    marks_invalid: bool,
    scoring: &ScoringConfig,
) -> TimekeeperScore {
    let d = speaking_duration_s.max(0.0).floor() as i64;
    let mut duration_pts = 0;
    for band in &scoring.timekeeper.duration {
        if band.ranges.iter().any(|r| d >= r[0] && d <= r[1]) {
            duration_pts = band.points;
            break;
        }
    }

    let min_s = scoring.timekeeper.section_min_seconds;
    let max_s = scoring.timekeeper.section_max_seconds;

    let intro_pts = if marks_invalid {
        0
    } else {
        match intro_duration_s {
            Some(secs) => {
                let whole = secs.max(0.0).floor() as i64;
                if (min_s..=max_s).contains(&whole) {
                    1
                } else {
                    0
                }
            }
            None => 0,
        }
    };

    let conclusion_pts = if marks_invalid {
        0
    } else {
        match conclusion_duration_s {
            Some(secs) => {
                let whole = secs.max(0.0).floor() as i64;
                if (min_s..=max_s).contains(&whole) {
                    1
                } else {
                    0
                }
            }
            None => 0,
        }
    };

    TimekeeperScore {
        duration: duration_pts,
        intro: intro_pts,
        conclusion: conclusion_pts,
        total: duration_pts + intro_pts + conclusion_pts,
    }
}

pub fn compute_auto_flags(
    speaking_duration_s: f64,
    thresholds: &ThresholdsConfig,
) -> AutoRedFlags {
    let d = speaking_duration_s.max(0.0).floor() as i64;
    AutoRedFlags {
        rf_c4: d < i64::from(thresholds.auto_flag_under_seconds),
        rf_c5: d > i64::from(thresholds.auto_flag_over_seconds),
    }
}

pub fn compute_scores(
    metrics: &SessionMetrics,
    marks_invalid: bool,
    scoring: &ScoringConfig,
    thresholds: &ThresholdsConfig,
) -> ComputedScores {
    let no_speech_detected = metrics.total_words == 0 && metrics.um_uh_count == 0;
    let bands = if no_speech_detected {
        ComputedBands {
            pace: None,
            um_uh: None,
            repeats_false_starts: None,
            long_pauses: None,
        }
    } else {
        ComputedBands {
            pace: Some(band_pace(metrics.wpm_overall, scoring)),
            um_uh: Some(band_rate_per_min(
                metrics.um_uh_per_min,
                &scoring.um_uh_max_per_band,
            )),
            repeats_false_starts: Some(band_rate_per_min(
                metrics.repeats_false_starts_per_min,
                &scoring.repeats_false_starts_max_per_band,
            )),
            long_pauses: Some(band_long_pauses(metrics.long_pause_count, scoring)),
        }
    };

    let timekeeper = compute_timekeeper(
        metrics.speaking_duration_s,
        metrics.intro_duration_s,
        metrics.conclusion_duration_s,
        marks_invalid,
        scoring,
    );
    let auto_flags = compute_auto_flags(metrics.speaking_duration_s, thresholds);

    ComputedScores {
        no_speech_detected,
        bands,
        timekeeper,
        auto_flags,
    }
}

pub fn compute_manual_pillar_pct(
    reviews: &[ReviewRecord],
    checklists: &ChecklistsConfig,
) -> Option<ManualPillarPct> {
    if reviews.len() < 3 || reviews.iter().any(|r| r.scheme_version == 0) {
        return None;
    }
    let mut ratings = BTreeMap::new();
    for rev in reviews {
        for (k, v) in &rev.ratings {
            ratings.insert(k.as_str(), *v);
        }
    }

    let (queen_raw, queen_max) = sum_pillar(&ratings, checklists, "queen")?;
    let (prince_raw, prince_max) = sum_pillar(&ratings, checklists, "prince")?;
    let (princess_raw, princess_max) = sum_pillar(&ratings, checklists, "princess")?;

    Some(ManualPillarPct {
        queen: round_half_up_1dp(100.0 * f64::from(queen_raw) / f64::from(queen_max)),
        prince: round_half_up_1dp(100.0 * f64::from(prince_raw) / f64::from(prince_max)),
        princess: round_half_up_1dp(100.0 * f64::from(princess_raw) / f64::from(princess_max)),
        queen_raw,
        queen_max,
        prince_raw,
        prince_max,
        princess_raw,
        princess_max,
    })
}

fn sum_pillar(
    ratings: &BTreeMap<&str, i32>,
    checklists: &ChecklistsConfig,
    pillar: &str,
) -> Option<(i32, i32)> {
    let mut sum = 0i32;
    let mut count = 0i32;
    for pass in &checklists.passes {
        for item in &pass.items {
            if item.pillar == pillar {
                let val = *ratings.get(item.id.as_str())?;
                sum += val;
                count += 1;
            }
        }
    }
    if count == 0 {
        return None;
    }
    Some((sum, count * 2))
}

pub fn find_lowest_rated_items(
    reviews: &[ReviewRecord],
    checklists: &ChecklistsConfig,
) -> Option<Vec<(String, String)>> {
    if reviews.len() < 3 || reviews.iter().any(|r| r.scheme_version == 0) {
        return None;
    }
    let mut ratings = BTreeMap::new();
    for rev in reviews {
        for (k, v) in &rev.ratings {
            ratings.insert(k.as_str(), *v);
        }
    }

    let mut zeros = Vec::new();
    let mut ones = Vec::new();
    for pass in &checklists.passes {
        for item in &pass.items {
            match ratings.get(item.id.as_str()).copied() {
                Some(0) => zeros.push((item.id.clone(), item.label.clone())),
                Some(1) => ones.push((item.id.clone(), item.label.clone())),
                _ => {}
            }
        }
    }

    if !zeros.is_empty() {
        Some(zeros)
    } else if !ones.is_empty() {
        ones.truncate(5);
        Some(ones)
    } else {
        Some(Vec::new())
    }
}
