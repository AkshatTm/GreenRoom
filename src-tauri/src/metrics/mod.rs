use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::config_files::ThresholdsConfig;
use crate::scoring::ComputedScores;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WordTiming {
    pub word: String,
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TranscriptSegment {
    pub text: String,
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LongPause {
    pub at_s: f64,
    pub length_s: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SessionMetrics {
    pub speaking_duration_s: f64,
    pub start_delay_s: f64,
    pub total_words: usize,
    pub wpm_overall: f64,
    pub wpm_by_minute: Vec<f64>,
    pub um_uh_count: usize,
    pub um_uh_per_min: f64,
    pub candidate_filler_counts: BTreeMap<String, usize>,
    #[serde(default)]
    pub candidate_total: usize,
    pub candidate_fillers_per_min: f64,
    pub repeat_count: usize,
    pub false_start_count: usize,
    #[serde(default)]
    pub repeats_false_starts_per_min: f64,
    pub long_pauses: Vec<LongPause>,
    pub long_pause_count: usize,
    pub longest_pause_s: Option<f64>,
    pub longest_pause_at_s: Option<f64>,
    #[serde(default)]
    pub pauses_over_3s: usize,
    pub intro_duration_s: Option<f64>,
    pub conclusion_duration_s: Option<f64>,
    pub body_duration_s: f64,
    pub overtime_s: f64,
    pub undertime_s: f64,
    #[serde(default)]
    pub computed: Option<ComputedScores>,
}

#[derive(Debug, Clone)]
pub struct MetricsInput<'a> {
    pub words: &'a [WordTiming],
    pub recording_duration_s: f64,
    pub intro_mark_ms: Option<i64>,
    pub conclusion_mark_ms: Option<i64>,
    pub marks_invalid: bool,
    pub target_seconds: u32,
    pub thresholds: &'a ThresholdsConfig,
    pub fillers_sound: &'a [String],
    pub fillers_candidate: &'a [String],
}

pub fn norm_token(raw: &str) -> String {
    let collapsed: String = raw
        .trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if collapsed.starts_with('[') && collapsed.ends_with(']') {
        return collapsed;
    }
    let trimmed_start = collapsed.trim_start_matches(|c: char| !c.is_alphanumeric() && c != '-');
    let trimmed_end = trimmed_start.trim_end_matches(|c: char| !c.is_alphanumeric() && c != '-');
    if trimmed_end == "-" {
        "-".to_string()
    } else {
        trimmed_end.trim_start_matches('-').to_string()
    }
}

pub fn is_ignored_token(norm: &str) -> bool {
    !norm.chars().any(|c| c.is_alphanumeric())
}

pub fn is_false_start(norm: &str) -> bool {
    norm.strip_suffix('-')
        .is_some_and(|prefix| prefix.chars().any(|c| c.is_alphabetic()))
}

pub fn compute_metrics(input: &MetricsInput<'_>) -> SessionMetrics {
    let target_s = f64::from(input.target_seconds);

    let active_tokens: Vec<(&WordTiming, String)> = input
        .words
        .iter()
        .filter_map(|w| {
            let n = norm_token(&w.word);
            if is_ignored_token(&n) {
                None
            } else {
                Some((w, n))
            }
        })
        .collect();

    if active_tokens.is_empty() {
        return SessionMetrics {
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
            undertime_s: if input.target_seconds == 0 { 0.0 } else { target_s },
            computed: None,
        };
    }

    let first_start = active_tokens[0].0.start.max(0.0);
    let last_end = active_tokens[active_tokens.len() - 1]
        .0
        .end
        .max(first_start);
    let speaking_duration_s = (last_end - first_start).max(0.0);
    let speaking_minutes = speaking_duration_s / 60.0;
    let start_delay_s = first_start;

    let sound_set: HashSet<String> = input
        .fillers_sound
        .iter()
        .map(|s| norm_token(s))
        .filter(|s| !is_ignored_token(s))
        .collect();

    let mut candidate_phrases: Vec<(String, Vec<String>)> = input
        .fillers_candidate
        .iter()
        .filter_map(|raw| {
            let parts: Vec<String> = raw
                .split_whitespace()
                .map(norm_token)
                .filter(|s| !is_ignored_token(s))
                .collect();
            if parts.is_empty() {
                None
            } else {
                Some((raw.trim().to_lowercase(), parts))
            }
        })
        .collect();
    candidate_phrases.sort_by(|a, b| b.1.len().cmp(&a.1.len()).then_with(|| a.0.cmp(&b.0)));

    let mut um_uh_count = 0usize;
    let mut false_start_count = 0usize;
    let mut content_norms: Vec<String> = Vec::new();
    let mut content_starts: Vec<f64> = Vec::new();

    for (token, norm) in &active_tokens {
        if sound_set.contains(norm) {
            um_uh_count += 1;
        } else {
            if is_false_start(norm) {
                false_start_count += 1;
            }
            content_norms.push(norm.clone());
            content_starts.push(token.start.max(0.0));
        }
    }

    let total_words = content_norms.len();
    let wpm_overall = if speaking_minutes > 0.0 {
        (total_words as f64) / speaking_minutes
    } else {
        0.0
    };
    let um_uh_per_min = if speaking_minutes > 0.0 {
        (um_uh_count as f64) / speaking_minutes
    } else {
        0.0
    };

    let wpm_by_minute = compute_wpm_by_minute(&content_starts, first_start, last_end);

    let mut repeat_count = 0usize;
    for pair in content_norms.windows(2) {
        if pair[0] == pair[1] {
            repeat_count += 1;
        }
    }

    let repeats_false_starts_per_min = if speaking_minutes > 0.0 {
        ((repeat_count + false_start_count) as f64) / speaking_minutes
    } else {
        0.0
    };

    let mut candidate_filler_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut used = vec![false; content_norms.len()];
    let mut idx = 0usize;
    while idx < content_norms.len() {
        let mut matched_len = 0usize;
        for (label, parts) in &candidate_phrases {
            let len = parts.len();
            if idx + len > content_norms.len() {
                continue;
            }
            let fits = (0..len).all(|k| !used[idx + k] && content_norms[idx + k] == parts[k]);
            if fits {
                for slot in &mut used[idx..idx + len] {
                    *slot = true;
                }
                *candidate_filler_counts.entry(label.clone()).or_insert(0) += 1;
                matched_len = len;
                break;
            }
        }
        idx += matched_len.max(1);
    }

    let candidate_total: usize = candidate_filler_counts.values().sum();
    let candidate_fillers_per_min = if speaking_minutes > 0.0 {
        (candidate_total as f64) / speaking_minutes
    } else {
        0.0
    };

    let mut long_pauses = Vec::new();
    let mut pauses_over_3s = 0usize;
    for pair in active_tokens.windows(2) {
        let gap = pair[1].0.start - pair[0].0.end;
        if gap > input.thresholds.long_pause_seconds {
            long_pauses.push(LongPause {
                at_s: pair[0].0.end,
                length_s: gap,
            });
        }
        if gap > input.thresholds.pauses_over_seconds {
            pauses_over_3s += 1;
        }
    }
    let long_pause_count = long_pauses.len();
    let (longest_pause_s, longest_pause_at_s) = long_pauses
        .iter()
        .max_by(|a, b| a.length_s.total_cmp(&b.length_s))
        .map(|p| (Some(p.length_s), Some(p.at_s)))
        .unwrap_or((None, None));

    let intro_duration_s = if input.marks_invalid {
        None
    } else {
        input
            .intro_mark_ms
            .map(|ms| ((ms as f64) / 1000.0 - first_start).max(0.0))
    };
    let conclusion_duration_s = if input.marks_invalid {
        None
    } else {
        input
            .conclusion_mark_ms
            .map(|ms| (last_end - (ms as f64) / 1000.0).max(0.0))
    };
    let body_duration_s = (speaking_duration_s
        - intro_duration_s.unwrap_or(0.0)
        - conclusion_duration_s.unwrap_or(0.0))
    .max(0.0);
    let (overtime_s, undertime_s) = if input.target_seconds == 0 {
        (0.0, 0.0)
    } else {
        (
            (speaking_duration_s - target_s).max(0.0),
            (target_s - speaking_duration_s).max(0.0),
        )
    };

    SessionMetrics {
        speaking_duration_s,
        start_delay_s,
        total_words,
        wpm_overall,
        wpm_by_minute,
        um_uh_count,
        um_uh_per_min,
        candidate_filler_counts,
        candidate_total,
        candidate_fillers_per_min,
        repeat_count,
        false_start_count,
        repeats_false_starts_per_min,
        long_pauses,
        long_pause_count,
        longest_pause_s,
        longest_pause_at_s,
        pauses_over_3s,
        intro_duration_s,
        conclusion_duration_s,
        body_duration_s,
        overtime_s,
        undertime_s,
        computed: None,
    }
}

fn compute_wpm_by_minute(content_starts: &[f64], first_start: f64, last_end: f64) -> Vec<f64> {
    if last_end <= first_start {
        return Vec::new();
    }
    let first_bucket = (first_start / 60.0).floor() as usize;
    let max_bucket = ((last_end / 60.0).ceil() as usize).max(first_bucket + 1);
    let mut rates = Vec::new();
    for bucket_idx in first_bucket..max_bucket {
        let bucket_start = (bucket_idx as f64) * 60.0;
        let bucket_end = ((bucket_idx + 1) as f64) * 60.0;
        let overlap_start = bucket_start.max(first_start);
        let overlap_end = bucket_end.min(last_end);
        let overlap_s = overlap_end - overlap_start;
        let count = content_starts
            .iter()
            .filter(|&&s| s >= bucket_start && s < bucket_end)
            .count();
        rates.push((count as f64) / (overlap_s / 60.0));
    }
    rates
}

pub fn build_transcript_segments(
    words: &[WordTiming],
    worker_segments: &[TranscriptSegment],
    segment_gap_seconds: f64,
) -> Vec<TranscriptSegment> {
    if !worker_segments.is_empty() {
        return worker_segments.to_vec();
    }
    if words.is_empty() {
        return Vec::new();
    }
    let mut segments = Vec::new();
    let mut bucket: Vec<&WordTiming> = Vec::new();
    for (idx, word) in words.iter().enumerate() {
        bucket.push(word);
        let next = words.get(idx + 1);
        let ends_sentence = word
            .word
            .trim()
            .chars()
            .last()
            .is_some_and(|c| matches!(c, '.' | '!' | '?'));
        let has_gap = next.is_some_and(|n| (n.start - word.end) > segment_gap_seconds);
        if ends_sentence || has_gap || next.is_none() {
            let text = bucket
                .iter()
                .map(|w| w.word.trim())
                .collect::<Vec<_>>()
                .join(" ");
            segments.push(TranscriptSegment {
                text,
                start: bucket[0].start,
                end: bucket[bucket.len() - 1].end,
            });
            bucket.clear();
        }
    }
    segments
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_tokens_detects_false_starts_and_ignored_punctuation() {
        assert_eq!(norm_token("  So, "), "so");
        assert_eq!(norm_token("[UM]"), "[um]");
        assert_eq!(norm_token("prod-"), "prod-");
        assert_eq!(norm_token("-"), "-");
        assert!(is_ignored_token("-"));
        assert!(is_ignored_token(&norm_token("...")));
        assert!(is_ignored_token(&norm_token("—")));
        assert!(!is_ignored_token("so"));
        assert!(is_false_start("prod-"));
        assert!(!is_false_start("-"));
        assert!(!is_false_start("hello"));
    }

    #[test]
    fn builds_segments_from_punctuation_and_gaps() {
        let words = vec![
            WordTiming {
                word: "One.".to_string(),
                start: 0.1,
                end: 0.4,
            },
            WordTiming {
                word: "Two".to_string(),
                start: 0.5,
                end: 0.7,
            },
            WordTiming {
                word: "Three".to_string(),
                start: 1.9,
                end: 2.2,
            },
            WordTiming {
                word: "four".to_string(),
                start: 2.3,
                end: 2.6,
            },
        ];
        let segs = build_transcript_segments(&words, &[], 0.8);
        assert_eq!(segs.len(), 3);
        assert_eq!(segs[0].text, "One.");
        assert_eq!(segs[1].text, "Two");
        assert_eq!(segs[2].text, "Three four");

        let reused = build_transcript_segments(&words, &segs[..1], 0.8);
        assert_eq!(reused.len(), 1);
        assert!(build_transcript_segments(&[], &[], 0.8).is_empty());
    }

    #[test]
    fn handles_zero_duration_token_and_ignored_candidate_entries() {
        let thresholds: ThresholdsConfig =
            serde_json::from_str(include_str!("../../../config/thresholds.json")).unwrap();
        let words = vec![WordTiming {
            word: "hello".to_string(),
            start: 2.0,
            end: 2.0,
        }];
        let metrics = compute_metrics(&MetricsInput {
            words: &words,
            recording_duration_s: 5.0,
            intro_mark_ms: None,
            conclusion_mark_ms: None,
            marks_invalid: false,
            target_seconds: 60,
            thresholds: &thresholds,
            fillers_sound: &["[UM]".to_string()],
            fillers_candidate: &["---".to_string(), "you know".to_string(), "hello".to_string()],
        });
        assert_eq!(metrics.speaking_duration_s, 0.0);
        assert_eq!(metrics.wpm_overall, 0.0);
        assert_eq!(metrics.um_uh_per_min, 0.0);
        assert_eq!(metrics.repeats_false_starts_per_min, 0.0);
        assert_eq!(metrics.candidate_fillers_per_min, 0.0);
        assert!(metrics.wpm_by_minute.is_empty());
        assert_eq!(metrics.candidate_total, 1);
    }

    #[test]
    fn unlimited_target_seconds_zeroes_overtime_and_undertime() {
        let thresholds: ThresholdsConfig =
            serde_json::from_str(include_str!("../../../config/thresholds.json")).unwrap();
        let words = vec![
            WordTiming {
                word: "hello".to_string(),
                start: 1.0,
                end: 1.5,
            },
            WordTiming {
                word: "world".to_string(),
                start: 1.6,
                end: 2.0,
            },
        ];
        let metrics = compute_metrics(&MetricsInput {
            words: &words,
            recording_duration_s: 5.0,
            intro_mark_ms: None,
            conclusion_mark_ms: None,
            marks_invalid: false,
            target_seconds: 0,
            thresholds: &thresholds,
            fillers_sound: &[],
            fillers_candidate: &[],
        });
        assert_eq!(metrics.overtime_s, 0.0);
        assert_eq!(metrics.undertime_s, 0.0);

        let empty_metrics = compute_metrics(&MetricsInput {
            words: &[],
            recording_duration_s: 5.0,
            intro_mark_ms: None,
            conclusion_mark_ms: None,
            marks_invalid: false,
            target_seconds: 0,
            thresholds: &thresholds,
            fillers_sound: &[],
            fillers_candidate: &[],
        });
        assert_eq!(empty_metrics.overtime_s, 0.0);
        assert_eq!(empty_metrics.undertime_s, 0.0);
    }
}
