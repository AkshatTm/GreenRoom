use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};

use crate::capture::devices::CREATE_NO_WINDOW;
use crate::config_files::{AppConfigs, ChecklistsConfig, TechniquesConfig};
use crate::db::{get_reviews, get_session_row, ReviewRecord, SessionRow};
use crate::error::{AppError, AppResult};
use crate::jobs::StoredTranscript;
use crate::metrics::{LongPause, SessionMetrics, TranscriptSegment};
use crate::scoring::{
    compute_manual_pillar_pct, compute_scores, find_lowest_rated_items, round_half_up_1dp,
    round_half_up_i32, ComputedScores, ManualPillarPct,
};
use crate::topics::active_cycle_and_used;

pub const NO_SPEECH_NOTICE: &str = "No speech detected. Check the mic and the transcript.";

pub struct ReportContext<'a> {
    pub session: &'a SessionRow,
    pub repeat_of_session_number: Option<i64>,
    pub topic_bank_cycle: i64,
    pub topic_bank_done: usize,
    pub topic_bank_total: usize,
    pub app_version: &'a str,
    pub reviews: &'a [ReviewRecord],
    pub checklists: &'a ChecklistsConfig,
    pub techniques: &'a TechniquesConfig,
    pub metrics: Option<&'a SessionMetrics>,
    pub computed: Option<&'a ComputedScores>,
    pub asr_device: Option<&'a str>,
    pub asr_model: Option<&'a str>,
    pub asr_seconds: Option<f64>,
    pub segments: &'a [TranscriptSegment],
    pub trend: &'a [TrendEntry],
}

#[derive(Debug, Clone)]
pub struct TrendEntry {
    pub scheme_version: u32,
    pub um_uh_per_min: Option<f64>,
    pub candidate_fillers_per_min: Option<f64>,
    pub repeats_false_starts_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub long_pause_count: Option<usize>,
    pub queen_pct: Option<f64>,
    pub prince_pct: Option<f64>,
    pub princess_pct: Option<f64>,
    pub timekeeper_total: Option<i32>,
}

fn non_empty_or_na(raw: Option<&str>) -> String {
    match raw {
        Some(text) if !text.trim().is_empty() => text.trim().to_string(),
        _ => "n/a".to_string(),
    }
}

fn format_mm_ss(seconds: f64) -> String {
    let total = seconds.max(0.0).round() as u64;
    let mins = total / 60;
    let secs = total % 60;
    format!("{mins}:{secs:02}")
}

fn format_opt_mm_ss(seconds: Option<f64>) -> String {
    seconds.map(format_mm_ss).unwrap_or_else(|| "n/a".to_string())
}

fn format_opt_dec(value: Option<f64>) -> String {
    value
        .map(|v| format!("{:.1}", round_half_up_1dp(v)))
        .unwrap_or_else(|| "n/a".to_string())
}

fn rating_label(value: Option<i32>) -> &'static str {
    match value {
        Some(0) => "Missing (0)",
        Some(1) => "Partly (1)",
        Some(2) => "Strong (2)",
        _ => "n/a",
    }
}

fn pillar_short_name(pillar_id: &str) -> &'static str {
    match pillar_id {
        "queen" => "Queen",
        "prince" => "Prince",
        "princess" => "Princess",
        _ => "Other",
    }
}

fn render_pass_rows(
    checklists: &ChecklistsConfig,
    pass_name: &str,
    review: Option<&ReviewRecord>,
) -> String {
    let Some(def) = checklists.passes.iter().find(|p| p.pass == pass_name) else {
        return "| n/a | n/a | n/a | n/a |".to_string();
    };
    def.items
        .iter()
        .map(|item| {
            let rating = review.and_then(|r| r.ratings.get(&item.id).copied());
            format!(
                "| {} | {} | {} | {} |",
                item.id,
                pillar_short_name(&item.pillar),
                item.label,
                rating_label(rating)
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn render_red_flags(
    checklists: &ChecklistsConfig,
    pass_name: &str,
    review: Option<&ReviewRecord>,
) -> String {
    let Some(rev) = review else {
        return "none".to_string();
    };
    if rev.red_flags.is_empty() {
        return "none".to_string();
    }
    let Some(def) = checklists.passes.iter().find(|p| p.pass == pass_name) else {
        return "none".to_string();
    };
    let ticked: HashSet<&str> = rev.red_flags.iter().map(String::as_str).collect();
    let entries: Vec<String> = def
        .red_flags
        .iter()
        .filter(|rf| rf.auto.is_none() && ticked.contains(rf.id.as_str()))
        .map(|rf| format!("{} {}", rf.id, rf.label))
        .collect();
    if entries.is_empty() {
        "none".to_string()
    } else {
        entries.join("; ")
    }
}

fn note_for_pillar(review: Option<&ReviewRecord>, pillar: &str) -> String {
    match review.and_then(|r| r.notes_by_pillar.get(pillar)) {
        Some(text) if !text.trim().is_empty() => text.trim().to_string(),
        _ => "none".to_string(),
    }
}

fn format_candidate_breakdown(counts: &BTreeMap<String, usize>) -> String {
    if counts.is_empty() {
        return "none".to_string();
    }
    let mut pairs: Vec<(&String, &usize)> = counts.iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(a.1).then_with(|| a.0.cmp(b.0)));
    pairs
        .into_iter()
        .map(|(word, count)| format!("{word} {count}"))
        .collect::<Vec<_>>()
        .join(", ")
}

fn format_long_pause_list(pauses: &[LongPause]) -> String {
    if pauses.is_empty() {
        return "none".to_string();
    }
    pauses
        .iter()
        .map(|p| format!("{} ({:.1}s)", format_mm_ss(p.at_s), round_half_up_1dp(p.length_s)))
        .collect::<Vec<_>>()
        .join(", ")
}

fn join_trend<T, F>(entries: &[TrendEntry], extract: F) -> String
where
    F: Fn(&TrendEntry) -> Option<T>,
    T: std::fmt::Display,
{
    let values: Vec<String> = entries
        .iter()
        .filter_map(extract)
        .map(|v| v.to_string())
        .collect();
    if values.is_empty() {
        "n/a".to_string()
    } else {
        values.join(" → ")
    }
}

fn render_transcript(segments: &[TranscriptSegment], no_speech: bool) -> String {
    if no_speech {
        return NO_SPEECH_NOTICE.to_string();
    }
    if segments.is_empty() {
        return "n/a".to_string();
    }
    segments
        .iter()
        .map(|seg| format!("[{}] {}", format_mm_ss(seg.start), seg.text.trim()))
        .collect::<Vec<_>>()
        .join("\n")
}

fn topic_source_label(session: &SessionRow, repeat_num: Option<i64>) -> String {
    match session.topic_source.as_str() {
        "bank" => "Bank".to_string(),
        "custom" => "Custom".to_string(),
        "repeat" => match repeat_num {
            Some(n) => format!("Repeat of session #{n}"),
            None => "Repeat".to_string(),
        },
        _ => "Legacy".to_string(),
    }
}

fn build_evaluator_json(
    ctx: &ReportContext<'_>,
    manual_pct: Option<&ManualPillarPct>,
) -> Value {
    let review_a = ctx.reviews.iter().find(|r| r.pass == "audio");
    let review_b = ctx.reviews.iter().find(|r| r.pass == "video");
    let review_c = ctx.reviews.iter().find(|r| r.pass == "both");

    let mut manual_items = Map::new();
    for pass in &ctx.checklists.passes {
        let rev = ctx.reviews.iter().find(|r| r.pass == pass.pass);
        for item in &pass.items {
            match rev.and_then(|r| r.ratings.get(&item.id).copied()) {
                Some(v) => {
                    manual_items.insert(item.id.clone(), json!(v));
                }
                None => {
                    manual_items.insert(item.id.clone(), Value::Null);
                }
            }
        }
    }

    let mut all_red_flags: Vec<String> = Vec::new();
    let mut seen_flags = HashSet::new();
    for rev in ctx.reviews {
        for flag in &rev.red_flags {
            if seen_flags.insert(flag.clone()) {
                all_red_flags.push(flag.clone());
            }
        }
    }
    if let Some(comp) = ctx.computed {
        if comp.auto_flags.rf_c4 && seen_flags.insert("RF-C4".to_string()) {
            all_red_flags.push("RF-C4".to_string());
        }
        if comp.auto_flags.rf_c5 && seen_flags.insert("RF-C5".to_string()) {
            all_red_flags.push("RF-C5".to_string());
        }
    }
    all_red_flags.sort();

    let rec = ctx
        .techniques
        .categories
        .iter()
        .find(|c| c.category == ctx.session.topic_category);

    let recommended_json = match rec {
        Some(row) => json!({
            "opening": row.opening,
            "body_primary": row.body_primary,
            "body_secondary": row.body_secondary,
            "points": row.points
        }),
        None => json!({
            "opening": Value::Null,
            "body_primary": Value::Null,
            "body_secondary": Value::Null,
            "points": Value::Null
        }),
    };

    let metrics_json = match ctx.metrics {
        Some(m) => json!({
            "wpm": round_half_up_1dp(m.wpm_overall),
            "um_uh_per_min": round_half_up_1dp(m.um_uh_per_min),
            "real_crutch_per_min": Value::Null,
            "candidate_crutch_per_min_raw": round_half_up_1dp(m.candidate_fillers_per_min),
            "repeats_false_starts_per_min": round_half_up_1dp(m.repeats_false_starts_per_min),
            "long_pauses": m.long_pause_count,
            "pauses_over_3s": m.pauses_over_3s,
            "speaking_seconds": round_half_up_1dp(m.speaking_duration_s),
            "intro_seconds": m.intro_duration_s.map(round_half_up_1dp),
            "conclusion_seconds": m.conclusion_duration_s.map(round_half_up_1dp),
            "marks_invalid": ctx.session.marks_invalid
        }),
        None => json!({
            "wpm": Value::Null,
            "um_uh_per_min": Value::Null,
            "real_crutch_per_min": Value::Null,
            "candidate_crutch_per_min_raw": Value::Null,
            "repeats_false_starts_per_min": Value::Null,
            "long_pauses": Value::Null,
            "pauses_over_3s": Value::Null,
            "speaking_seconds": Value::Null,
            "intro_seconds": Value::Null,
            "conclusion_seconds": Value::Null,
            "marks_invalid": ctx.session.marks_invalid
        }),
    };

    let bands_json = match ctx.computed {
        Some(c) => json!({
            "pace": c.bands.pace,
            "um_uh": c.bands.um_uh,
            "repeats_false_starts": c.bands.repeats_false_starts,
            "long_pauses": c.bands.long_pauses
        }),
        None => json!({
            "pace": Value::Null,
            "um_uh": Value::Null,
            "repeats_false_starts": Value::Null,
            "long_pauses": Value::Null
        }),
    };

    let timekeeper_json = match ctx.computed {
        Some(c) => json!({
            "duration": c.timekeeper.duration,
            "intro": c.timekeeper.intro,
            "conclusion": c.timekeeper.conclusion,
            "total": c.timekeeper.total
        }),
        None => json!({
            "duration": Value::Null,
            "intro": Value::Null,
            "conclusion": Value::Null,
            "total": Value::Null
        }),
    };

    let manual_pct_json = match manual_pct {
        Some(p) => json!({
            "queen": p.queen,
            "prince": p.prince,
            "princess": p.princess
        }),
        None => json!({
            "queen": Value::Null,
            "prince": Value::Null,
            "princess": Value::Null
        }),
    };

    let has_prev_focus = ctx
        .session
        .previous_focus
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());

    let previous_focus_json = if !has_prev_focus {
        json!({
            "text": Value::Null,
            "item_ids": Value::Null,
            "done": Value::Null,
            "note": Value::Null
        })
    } else {
        let done_val = ctx
            .session
            .focus_done
            .as_deref()
            .filter(|d| matches!(*d, "yes" | "partly" | "no"));
        let note_val = ctx
            .session
            .focus_note
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        json!({
            "text": ctx.session.previous_focus.as_deref().map(str::trim),
            "item_ids": ctx.session.previous_focus_item_ids,
            "done": done_val,
            "note": note_val
        })
    };

    json!({
        "schema_version": 1,
        "app_version": ctx.app_version,
        "scheme_version": ctx.checklists.scheme_version,
        "session_number": ctx.session.session_number,
        "date": ctx.session.local_date,
        "topic_id": ctx.session.topic_id,
        "topic": ctx.session.topic,
        "category": ctx.session.topic_category,
        "topic_source": ctx.session.topic_source,
        "repeat_of_session_number": ctx.repeat_of_session_number,
        "topic_cycle": ctx.session.topic_cycle,
        "research_seconds": ctx.session.research_seconds,
        "target_seconds": ctx.session.target_seconds,
        "technique": {
            "plan_line": ctx.session.plan_line,
            "planned": ctx.session.planned_techniques,
            "stance": ctx.session.stance,
            "recommended": recommended_json
        },
        "items": {
            "manual": Value::Object(manual_items)
        },
        "pass_scores": {
            "audio": review_a.map(|r| r.self_score),
            "video": review_b.map(|r| r.self_score),
            "both": review_c.map(|r| r.self_score)
        },
        "red_flags": all_red_flags,
        "manual_pct": manual_pct_json,
        "metrics": metrics_json,
        "bands": bands_json,
        "timekeeper": timekeeper_json,
        "previous_focus": previous_focus_json
    })
}

pub fn render_report(ctx: &ReportContext<'_>) -> String {
    let review_a = ctx.reviews.iter().find(|r| r.pass == "audio");
    let review_b = ctx.reviews.iter().find(|r| r.pass == "video");
    let review_c = ctx.reviews.iter().find(|r| r.pass == "both");

    let score_a = review_a
        .map(|r| r.self_score.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let score_b = review_b
        .map(|r| r.self_score.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let score_c = review_c
        .map(|r| r.self_score.to_string())
        .unwrap_or_else(|| "n/a".to_string());

    let manual_pct = compute_manual_pillar_pct(ctx.reviews, ctx.checklists);
    let (queen_raw, queen_pct, prince_raw, prince_pct, princess_raw, princess_pct) =
        match &manual_pct {
            Some(p) => (
                p.queen_raw.to_string(),
                format!("{:.1}%", p.queen),
                p.prince_raw.to_string(),
                format!("{:.1}%", p.prince),
                p.princess_raw.to_string(),
                format!("{:.1}%", p.princess),
            ),
            None => (
                "n/a".to_string(),
                "n/a".to_string(),
                "n/a".to_string(),
                "n/a".to_string(),
                "n/a".to_string(),
                "n/a".to_string(),
            ),
        };

    let lowest_items = match find_lowest_rated_items(ctx.reviews, ctx.checklists) {
        None => "n/a".to_string(),
        Some(list) if list.is_empty() => "none".to_string(),
        Some(list) => list
            .into_iter()
            .map(|(id, label)| format!("{id} {label}"))
            .collect::<Vec<_>>()
            .join(", "),
    };

    let no_speech = ctx.computed.is_some_and(|c| c.no_speech_detected);
    let speaking_duration = format_opt_mm_ss(ctx.metrics.map(|m| m.speaking_duration_s));
    let overtime = format_opt_mm_ss(ctx.metrics.map(|m| m.overtime_s));
    let undertime = format_opt_mm_ss(ctx.metrics.map(|m| m.undertime_s));
    let asr_device = non_empty_or_na(ctx.asr_device);
    let asr_model = non_empty_or_na(ctx.asr_model);
    let asr_seconds = format_opt_dec(ctx.asr_seconds);

    let wpm_overall = format_opt_dec(ctx.metrics.map(|m| m.wpm_overall));
    let wpm_rounded = ctx
        .metrics
        .map(|m| round_half_up_i32(m.wpm_overall).to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let wpm_by_minute = match ctx.metrics {
        Some(m) if !m.wpm_by_minute.is_empty() => m
            .wpm_by_minute
            .iter()
            .map(|v| format!("{:.1}", round_half_up_1dp(*v)))
            .collect::<Vec<_>>()
            .join(", "),
        _ => "n/a".to_string(),
    };
    let um_uh_count = ctx
        .metrics
        .map(|m| m.um_uh_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let um_uh_per_min = format_opt_dec(ctx.metrics.map(|m| m.um_uh_per_min));
    let candidate_total = ctx
        .metrics
        .map(|m| m.candidate_total.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let candidate_fillers_per_min =
        format_opt_dec(ctx.metrics.map(|m| m.candidate_fillers_per_min));
    let candidate_breakdown = ctx
        .metrics
        .map(|m| format_candidate_breakdown(&m.candidate_filler_counts))
        .unwrap_or_else(|| "n/a".to_string());
    let repeat_count = ctx
        .metrics
        .map(|m| m.repeat_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let false_start_count = ctx
        .metrics
        .map(|m| m.false_start_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let repeats_false_starts_per_min =
        format_opt_dec(ctx.metrics.map(|m| m.repeats_false_starts_per_min));
    let long_pause_count = ctx
        .metrics
        .map(|m| m.long_pause_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let longest_pause_s = format_opt_dec(ctx.metrics.and_then(|m| m.longest_pause_s));
    let longest_pause_at = format_opt_mm_ss(ctx.metrics.and_then(|m| m.longest_pause_at_s));
    let pauses_over_3s = ctx
        .metrics
        .map(|m| m.pauses_over_3s.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let long_pause_list = ctx
        .metrics
        .map(|m| format_long_pause_list(&m.long_pauses))
        .unwrap_or_else(|| "n/a".to_string());
    let start_delay = format_opt_mm_ss(ctx.metrics.map(|m| m.start_delay_s));
    let intro_duration = format_opt_mm_ss(ctx.metrics.and_then(|m| m.intro_duration_s));
    let body_duration = format_opt_mm_ss(ctx.metrics.map(|m| m.body_duration_s));
    let conclusion_duration = format_opt_mm_ss(ctx.metrics.and_then(|m| m.conclusion_duration_s));

    let marks_note = if ctx.session.marks_invalid {
        " (marks out of order, sections not measured)"
    } else if ctx.session.intro_mark_ms.is_none() && ctx.session.conclusion_mark_ms.is_none() {
        " (no marks pressed)"
    } else {
        ""
    };

    let auto_flags = match ctx.computed {
        Some(c) => format!(
            "RF-C4 {}, RF-C5 {}",
            if c.auto_flags.rf_c4 { "yes" } else { "no" },
            if c.auto_flags.rf_c5 { "yes" } else { "no" }
        ),
        None => "n/a".to_string(),
    };

    let band_pace = ctx
        .computed
        .and_then(|c| c.bands.pace)
        .map(|b| b.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let band_um_uh = ctx
        .computed
        .and_then(|c| c.bands.um_uh)
        .map(|b| b.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let band_repeats = ctx
        .computed
        .and_then(|c| c.bands.repeats_false_starts)
        .map(|b| b.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let band_pauses = ctx
        .computed
        .and_then(|c| c.bands.long_pauses)
        .map(|b| b.to_string())
        .unwrap_or_else(|| "n/a".to_string());

    let (tk_total, tk_duration, tk_intro, tk_conclusion) = match ctx.computed {
        Some(c) => (
            c.timekeeper.total.to_string(),
            c.timekeeper.duration.to_string(),
            c.timekeeper.intro.to_string(),
            c.timekeeper.conclusion.to_string(),
        ),
        None => (
            "n/a".to_string(),
            "n/a".to_string(),
            "n/a".to_string(),
            "n/a".to_string(),
        ),
    };

    let rec = ctx
        .techniques
        .categories
        .iter()
        .find(|c| c.category == ctx.session.topic_category);
    let rec_opening = rec.map(|r| r.opening.as_str()).unwrap_or("n/a");
    let rec_body_primary = rec.map(|r| r.body_primary.as_str()).unwrap_or("n/a");
    let rec_body_secondary = rec.map(|r| r.body_secondary.as_str()).unwrap_or("n/a");
    let rec_points = rec.map(|r| r.points.as_str()).unwrap_or("n/a");
    let rec_note = rec.map(|r| r.note.as_str()).unwrap_or("n/a");

    let planned_techniques = if ctx.session.planned_techniques.is_empty() {
        "n/a".to_string()
    } else {
        ctx.session.planned_techniques.join(", ")
    };

    let prev_focus_items = if ctx.session.previous_focus_item_ids.is_empty() {
        "n/a".to_string()
    } else {
        ctx.session.previous_focus_item_ids.join(", ")
    };

    let trend_um_uh = join_trend(ctx.trend, |e| {
        e.um_uh_per_min
            .map(|v| format!("{:.1}", round_half_up_1dp(v)))
    });
    let trend_candidates = join_trend(ctx.trend, |e| {
        e.candidate_fillers_per_min
            .map(|v| format!("{:.1}", round_half_up_1dp(v)))
    });
    let trend_repeats = join_trend(ctx.trend, |e| {
        e.repeats_false_starts_per_min
            .map(|v| format!("{:.1}", round_half_up_1dp(v)))
    });
    let trend_wpm = join_trend(ctx.trend, |e| {
        e.wpm_overall
            .map(|v| format!("{:.1}", round_half_up_1dp(v)))
    });
    let trend_pauses = join_trend(ctx.trend, |e| e.long_pause_count);
    let trend_queen = join_trend(ctx.trend, |e| {
        if e.scheme_version >= 1 {
            e.queen_pct.map(|v| format!("{v:.1}%"))
        } else {
            None
        }
    });
    let trend_prince = join_trend(ctx.trend, |e| {
        if e.scheme_version >= 1 {
            e.prince_pct.map(|v| format!("{v:.1}%"))
        } else {
            None
        }
    });
    let trend_princess = join_trend(ctx.trend, |e| {
        if e.scheme_version >= 1 {
            e.princess_pct.map(|v| format!("{v:.1}%"))
        } else {
            None
        }
    });
    let trend_timekeeper = join_trend(ctx.trend, |e| {
        if e.scheme_version >= 1 {
            e.timekeeper_total.map(|v| format!("{v}/5"))
        } else {
            None
        }
    });

    let evaluator_val = build_evaluator_json(ctx, manual_pct.as_ref());
    let evaluator_json = serde_json::to_string_pretty(&evaluator_val).unwrap_or_else(|_| "{}".to_string());

    let no_speech_line = if no_speech {
        format!("\n- Notice: {NO_SPEECH_NOTICE}")
    } else {
        String::new()
    };

    format!(
        "# Green Room Session Report — {date} — Session #{session_number}

## Setup
- Mode: Solo speech
- Topic: {topic}
- Topic ID: {topic_id} | Category: {topic_category} | Source: {topic_source_label}
- Topic bank: cycle {topic_cycle}, {topics_done}/{topics_total} done | Skips used: {topic_skips}
- Research: {research_length} | Target: {target_length} | Actual speaking: {speaking_duration}
- Overtime: {overtime} | Undertime: {undertime}
- Marking scheme: v{scheme_version} | App: {app_version}
- Transcribed on: {asr_device} ({asr_model}) in {asr_seconds}s

## Technique plan
- Plan line: {plan_line}
- Planned techniques: {planned_techniques}
- Stance: {stance}
- Recommended for {topic_category}: Opening {rec_opening} · Body {rec_body_primary}, then {rec_body_secondary} · Points {rec_points}
- Category note: {rec_note}

## Research notes
{research_notes}

## Self-review (0 Missing · 1 Partly · 2 Strong)

### 🎧 Pass 1 — Audio only (pass score {score_a}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{rows_a}

Red flags: {red_flags_a}
- Queen notes: {notes_a_queen}
- Princess notes: {notes_a_princess}

### 🎥 Pass 2 — Video only (pass score {score_b}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{rows_b}

Red flags: {red_flags_b}
- Prince notes: {notes_b_prince}
- Princess notes: {notes_b_princess}

### 🎬 Pass 3 — Both (pass score {score_c}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{rows_c}

Red flags: {red_flags_c}
Automatic: {auto_flags}
- Queen notes: {notes_c_queen}
- Prince notes: {notes_c_prince}
- Princess notes: {notes_c_princess}
- General notes: {notes_c_general}

## Manual pillar summary
| Pillar | Items | Raw | Manual % |
|---|---|---|---|
| 👸 Queen — Delivery | 16 | {queen_raw}/32 | {queen_pct} |
| 🤴 Prince — Body language | 16 | {prince_raw}/32 | {prince_pct} |
| 👧 Princess — Audience engagement | 10 | {princess_raw}/20 | {princess_pct} |

Lowest-rated items: {lowest_items}

## Measured metrics (computed by code)
- Words per minute: {wpm_overall} | by minute: {wpm_by_minute}
- um/uh: {um_uh_count} ({um_uh_per_min}/min)
- Candidate fillers (raw, before AI correction): {candidate_total} ({candidate_fillers_per_min}/min) — {candidate_filler_breakdown}
- Repeats: {repeat_count} | False starts: {false_start_count} | Combined: {repeats_false_starts_per_min}/min
- Long pauses (>2s): {long_pause_count} | Longest: {longest_pause_s}s at {longest_pause_at} | Over 3s: {pauses_over_3s}
- Long pause times: {long_pause_list}
- Start delay: {start_delay}
- Sections: intro {intro_duration}, body {body_duration}, conclusion {conclusion_duration}{marks_note}{no_speech_line}

## Computed scores (Marking Scheme Levels 8 and 9.1)
| Measure | Value | Band (0–4) |
|---|---|---|
| Pace (WPM) | {wpm_rounded} | {band_pace} |
| um/uh per min | {um_uh_per_min} | {band_um_uh} |
| Repeats + false starts per min | {repeats_false_starts_per_min} | {band_repeats_false_starts} |
| Long pauses | {long_pause_count} | {band_long_pauses} |
| Crutch words per min | {candidate_fillers_per_min} raw | AI corrects |

Timekeeper: {tk_total}/5 (duration {tk_duration}/3, intro {tk_intro}/1, conclusion {tk_conclusion}/1)

## Trend (last 7 processed sessions, oldest → newest)
| Metric | Trend |
|---|---|
| um/uh per min | {trend_um_uh} |
| Candidate fillers per min (raw) | {trend_candidates} |
| Repeats + false starts per min | {trend_repeats} |
| WPM | {trend_wpm} |
| Long pauses | {trend_pauses} |
| Queen manual % | {trend_queen} |
| Prince manual % | {trend_prince} |
| Princess manual % | {trend_princess} |
| Timekeeper | {trend_timekeeper} |

## Yesterday's focus
- Focus: {previous_focus}
- Target items: {previous_focus_items}
- Worked on it: {focus_done} — {focus_note}

## Transcript (verbatim, timestamps every sentence)
{transcript_with_timestamps}

## Data for evaluator
```json
{evaluator_json}
```
",
        date = non_empty_or_na(Some(&ctx.session.local_date)),
        session_number = ctx.session.session_number,
        topic = non_empty_or_na(Some(&ctx.session.topic)),
        topic_id = non_empty_or_na(ctx.session.topic_id.as_deref()),
        topic_category = non_empty_or_na(Some(&ctx.session.topic_category)),
        topic_source_label = topic_source_label(ctx.session, ctx.repeat_of_session_number),
        topic_cycle = ctx.session.topic_cycle.unwrap_or(ctx.topic_bank_cycle),
        topics_done = ctx.topic_bank_done,
        topics_total = ctx.topic_bank_total,
        topic_skips = ctx.session.topic_skips,
        research_length = if ctx.session.research_seconds == 0 {
            "No timer".to_string()
        } else {
            format_mm_ss(f64::from(ctx.session.research_seconds))
        },
        target_length = if ctx.session.target_seconds == 0 {
            "No limit".to_string()
        } else {
            format_mm_ss(f64::from(ctx.session.target_seconds))
        },
        speaking_duration = speaking_duration,
        overtime = overtime,
        undertime = undertime,
        scheme_version = ctx.checklists.scheme_version,
        app_version = ctx.app_version,
        asr_device = asr_device,
        asr_model = asr_model,
        asr_seconds = asr_seconds,
        plan_line = non_empty_or_na(ctx.session.plan_line.as_deref()),
        planned_techniques = planned_techniques,
        stance = non_empty_or_na(ctx.session.stance.as_deref()),
        rec_opening = rec_opening,
        rec_body_primary = rec_body_primary,
        rec_body_secondary = rec_body_secondary,
        rec_points = rec_points,
        rec_note = rec_note,
        research_notes = non_empty_or_na(Some(&ctx.session.research_notes)),
        score_a = score_a,
        rows_a = render_pass_rows(ctx.checklists, "audio", review_a),
        red_flags_a = render_red_flags(ctx.checklists, "audio", review_a),
        notes_a_queen = note_for_pillar(review_a, "queen"),
        notes_a_princess = note_for_pillar(review_a, "princess"),
        score_b = score_b,
        rows_b = render_pass_rows(ctx.checklists, "video", review_b),
        red_flags_b = render_red_flags(ctx.checklists, "video", review_b),
        notes_b_prince = note_for_pillar(review_b, "prince"),
        notes_b_princess = note_for_pillar(review_b, "princess"),
        score_c = score_c,
        rows_c = render_pass_rows(ctx.checklists, "both", review_c),
        red_flags_c = render_red_flags(ctx.checklists, "both", review_c),
        auto_flags = auto_flags,
        notes_c_queen = note_for_pillar(review_c, "queen"),
        notes_c_prince = note_for_pillar(review_c, "prince"),
        notes_c_princess = note_for_pillar(review_c, "princess"),
        notes_c_general = note_for_pillar(review_c, "general"),
        queen_raw = queen_raw,
        queen_pct = queen_pct,
        prince_raw = prince_raw,
        prince_pct = prince_pct,
        princess_raw = princess_raw,
        princess_pct = princess_pct,
        lowest_items = lowest_items,
        wpm_overall = wpm_overall,
        wpm_by_minute = wpm_by_minute,
        um_uh_count = um_uh_count,
        um_uh_per_min = um_uh_per_min,
        candidate_total = candidate_total,
        candidate_fillers_per_min = candidate_fillers_per_min,
        candidate_filler_breakdown = candidate_breakdown,
        repeat_count = repeat_count,
        false_start_count = false_start_count,
        repeats_false_starts_per_min = repeats_false_starts_per_min,
        long_pause_count = long_pause_count,
        longest_pause_s = longest_pause_s,
        longest_pause_at = longest_pause_at,
        pauses_over_3s = pauses_over_3s,
        long_pause_list = long_pause_list,
        start_delay = start_delay,
        intro_duration = intro_duration,
        body_duration = body_duration,
        conclusion_duration = conclusion_duration,
        marks_note = marks_note,
        no_speech_line = no_speech_line,
        wpm_rounded = wpm_rounded,
        band_pace = band_pace,
        band_um_uh = band_um_uh,
        band_repeats_false_starts = band_repeats,
        band_long_pauses = band_pauses,
        tk_total = tk_total,
        tk_duration = tk_duration,
        tk_intro = tk_intro,
        tk_conclusion = tk_conclusion,
        trend_um_uh = trend_um_uh,
        trend_candidates = trend_candidates,
        trend_repeats = trend_repeats,
        trend_wpm = trend_wpm,
        trend_pauses = trend_pauses,
        trend_queen = trend_queen,
        trend_prince = trend_prince,
        trend_princess = trend_princess,
        trend_timekeeper = trend_timekeeper,
        previous_focus = non_empty_or_na(ctx.session.previous_focus.as_deref()),
        previous_focus_items = prev_focus_items,
        focus_done = non_empty_or_na(ctx.session.focus_done.as_deref()),
        focus_note = non_empty_or_na(ctx.session.focus_note.as_deref()),
        transcript_with_timestamps = render_transcript(ctx.segments, no_speech),
        evaluator_json = evaluator_json,
    )
}

pub fn build_and_write_report(
    conn: &Connection,
    session_dir: &Path,
    session_id: &str,
    configs: &AppConfigs,
) -> AppResult<String> {
    let session = get_session_row(conn, session_id)?;
    if session.scheme_version == 0 {
        return Err(AppError::invalid_input(
            "Made with the old checklist. Not compatible with Marking Scheme v1.",
        ));
    }
    let reviews = get_reviews(conn, session_id)?;

    let repeat_of_session_number = match &session.repeat_of_session_id {
        Some(orig_id) => conn
            .query_row(
                "SELECT session_number FROM sessions WHERE id = ?1",
                params![orig_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()?,
        None => None,
    };

    let (topic_bank_cycle, used) = active_cycle_and_used(conn, &configs.topics)?;

    let metrics_row: Option<(String, String, String, f64)> = conn
        .query_row(
            "SELECT metrics_json, asr_device, asr_model, asr_seconds
             FROM metrics WHERE session_id = ?1",
            params![session_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?;

    let (metrics_opt, computed_opt, asr_device, asr_model, asr_seconds) = match metrics_row {
        Some((json, dev, model, secs)) => {
            let parsed = serde_json::from_str::<SessionMetrics>(&json).ok();
            let comp = parsed.as_ref().map(|m| {
                m.computed.clone().unwrap_or_else(|| {
                    compute_scores(
                        m,
                        session.marks_invalid,
                        &configs.scoring,
                        &configs.thresholds,
                    )
                })
            });
            (parsed, comp, Some(dev), Some(model), Some(secs))
        }
        None => (None, None, None, None, None),
    };

    let transcript: StoredTranscript = fs::read_to_string(session_dir.join("transcript.json"))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or(StoredTranscript {
            words: Vec::new(),
            segments: Vec::new(),
        });

    let trend = load_trend_entries(
        conn,
        session.session_number,
        configs.thresholds.trend_sessions,
        configs,
    )?;

    let report_md = render_report(&ReportContext {
        session: &session,
        repeat_of_session_number,
        topic_bank_cycle,
        topic_bank_done: used.len(),
        topic_bank_total: configs.topics.len(),
        app_version: env!("CARGO_PKG_VERSION"),
        reviews: &reviews,
        checklists: &configs.checklists,
        techniques: &configs.techniques,
        metrics: metrics_opt.as_ref(),
        computed: computed_opt.as_ref(),
        asr_device: asr_device.as_deref(),
        asr_model: asr_model.as_deref(),
        asr_seconds,
        segments: &transcript.segments,
        trend: &trend,
    });

    if session_dir.exists() {
        fs::write(session_dir.join("report.md"), &report_md)?;
    }

    Ok(report_md)
}

fn load_trend_entries(
    conn: &Connection,
    up_to_session_number: i64,
    limit: usize,
    configs: &AppConfigs,
) -> AppResult<Vec<TrendEntry>> {
    let mut stmt = conn.prepare(
        "SELECT s.id, s.scheme_version, s.marks_invalid, m.metrics_json
         FROM sessions s
         INNER JOIN metrics m ON m.session_id = s.id
         WHERE s.session_number <= ?1
         ORDER BY s.session_number DESC
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![up_to_session_number, limit as i64], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, u32>(1)?,
            row.get::<_, i32>(2)? != 0,
            row.get::<_, String>(3)?,
        ))
    })?;

    let mut entries = Vec::new();
    for item in rows {
        let (sid, scheme_version, marks_invalid, json) = item?;
        let parsed = serde_json::from_str::<SessionMetrics>(&json).ok();
        let reviews = get_reviews(conn, &sid)?;
        let pct = compute_manual_pillar_pct(&reviews, &configs.checklists);
        let tk = if scheme_version >= 1 {
            parsed.as_ref().map(|m| {
                m.computed
                    .as_ref()
                    .map(|c| c.timekeeper.total)
                    .unwrap_or_else(|| {
                        compute_scores(m, marks_invalid, &configs.scoring, &configs.thresholds)
                            .timekeeper
                            .total
                    })
            })
        } else {
            None
        };
        entries.push(TrendEntry {
            scheme_version,
            um_uh_per_min: parsed.as_ref().map(|m| m.um_uh_per_min),
            candidate_fillers_per_min: parsed.as_ref().map(|m| m.candidate_fillers_per_min),
            repeats_false_starts_per_min: parsed.as_ref().map(|m| m.repeats_false_starts_per_min),
            wpm_overall: parsed.as_ref().map(|m| m.wpm_overall),
            long_pause_count: parsed.as_ref().map(|m| m.long_pause_count),
            queen_pct: pct.as_ref().map(|p| p.queen),
            prince_pct: pct.as_ref().map(|p| p.prince),
            princess_pct: pct.as_ref().map(|p| p.princess),
            timekeeper_total: tk,
        });
    }
    entries.reverse();
    Ok(entries)
}

pub fn copy_text_to_windows_clipboard(text: &str) -> AppResult<()> {
    let mut child = Command::new("powershell")
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-NoProfile",
            "-Command",
            "[Console]::InputEncoding = [System.Text.Encoding]::UTF8; $input | Out-String | Set-Clipboard",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(AppError::io)?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(text.as_bytes()).map_err(AppError::io)?;
    }
    let output = child.wait_with_output().map_err(AppError::io)?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::io(format!("Clipboard copy failed: {err}")));
    }
    Ok(())
}
