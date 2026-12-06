use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};

use rusqlite::{params, Connection, OptionalExtension};

use crate::capture::devices::CREATE_NO_WINDOW;
use crate::config_files::{AppConfigs, ChecklistsConfig};
use crate::db::{get_reviews, get_session_row, overall_self_score, ReviewRecord, SessionRow};
use crate::error::{AppError, AppResult};
use crate::jobs::StoredTranscript;
use crate::metrics::{SessionMetrics, TranscriptSegment};

pub struct ReportContext<'a> {
    pub session: &'a SessionRow,
    pub reviews: &'a [ReviewRecord],
    pub checklists: &'a ChecklistsConfig,
    pub metrics: Option<&'a SessionMetrics>,
    pub asr_device: Option<&'a str>,
    pub asr_model: Option<&'a str>,
    pub asr_seconds: Option<f64>,
    pub segments: &'a [TranscriptSegment],
    pub trend: &'a [TrendEntry],
}

#[derive(Debug, Clone)]
pub struct TrendEntry {
    pub um_uh_per_min: Option<f64>,
    pub candidate_fillers_per_min: Option<f64>,
    pub wpm_overall: Option<f64>,
    pub long_pause_count: Option<usize>,
    pub self_score: Option<i32>,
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
        .map(|v| format!("{v:.1}"))
        .unwrap_or_else(|| "n/a".to_string())
}

fn rating_label(value: Option<i32>) -> &'static str {
    match value {
        Some(0) => "Never (0)",
        Some(1) => "Sometimes (1)",
        Some(2) => "Often (2)",
        _ => "n/a",
    }
}

fn render_pass_rows(
    checklists: &ChecklistsConfig,
    pass_name: &str,
    review: Option<&ReviewRecord>,
) -> String {
    let Some(def) = checklists.passes.iter().find(|p| p.pass == pass_name) else {
        return "| n/a | n/a |".to_string();
    };
    def.items
        .iter()
        .map(|item| {
            let rating = review.and_then(|r| r.ratings.get(&item.id).copied());
            format!("| {} | {} |", item.label, rating_label(rating))
        })
        .collect::<Vec<_>>()
        .join("\n")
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

fn render_transcript(segments: &[TranscriptSegment]) -> String {
    if segments.is_empty() {
        return "n/a".to_string();
    }
    segments
        .iter()
        .map(|seg| format!("[{}] {}", format_mm_ss(seg.start), seg.text.trim()))
        .collect::<Vec<_>>()
        .join("\n")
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
    let score_overall = overall_self_score(ctx.reviews, ctx.checklists)
        .map(|s| s.to_string())
        .unwrap_or_else(|| "n/a".to_string());

    let speaking_duration = format_opt_mm_ss(ctx.metrics.map(|m| m.speaking_duration_s));
    let overtime = format_opt_mm_ss(ctx.metrics.map(|m| m.overtime_s));
    let undertime = format_opt_mm_ss(ctx.metrics.map(|m| m.undertime_s));
    let asr_device = non_empty_or_na(ctx.asr_device);
    let asr_model = non_empty_or_na(ctx.asr_model);
    let asr_seconds = format_opt_dec(ctx.asr_seconds);

    let wpm_overall = format_opt_dec(ctx.metrics.map(|m| m.wpm_overall));
    let wpm_by_minute = match ctx.metrics {
        Some(m) if !m.wpm_by_minute.is_empty() => m
            .wpm_by_minute
            .iter()
            .map(|v| format!("{v:.1}"))
            .collect::<Vec<_>>()
            .join(", "),
        _ => "n/a".to_string(),
    };
    let um_uh_count = ctx
        .metrics
        .map(|m| m.um_uh_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let um_uh_per_min = format_opt_dec(ctx.metrics.map(|m| m.um_uh_per_min));
    let repeat_count = ctx
        .metrics
        .map(|m| m.repeat_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let false_start_count = ctx
        .metrics
        .map(|m| m.false_start_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let long_pause_count = ctx
        .metrics
        .map(|m| m.long_pause_count.to_string())
        .unwrap_or_else(|| "n/a".to_string());
    let longest_pause_s = format_opt_dec(ctx.metrics.and_then(|m| m.longest_pause_s));
    let longest_pause_at = format_opt_mm_ss(ctx.metrics.and_then(|m| m.longest_pause_at_s));
    let start_delay = format_opt_mm_ss(ctx.metrics.map(|m| m.start_delay_s));
    let candidate_breakdown = ctx
        .metrics
        .map(|m| format_candidate_breakdown(&m.candidate_filler_counts))
        .unwrap_or_else(|| "n/a".to_string());
    let intro_duration = format_opt_mm_ss(ctx.metrics.and_then(|m| m.intro_duration_s));
    let body_duration = format_opt_mm_ss(ctx.metrics.map(|m| m.body_duration_s));
    let conclusion_duration = format_opt_mm_ss(ctx.metrics.and_then(|m| m.conclusion_duration_s));

    let trend_um_uh = join_trend(ctx.trend, |e| e.um_uh_per_min.map(|v| format!("{v:.1}")));
    let trend_candidates = join_trend(ctx.trend, |e| {
        e.candidate_fillers_per_min.map(|v| format!("{v:.1}"))
    });
    let trend_wpm = join_trend(ctx.trend, |e| e.wpm_overall.map(|v| format!("{v:.1}")));
    let trend_pauses = join_trend(ctx.trend, |e| e.long_pause_count);
    let trend_self_score = join_trend(ctx.trend, |e| e.self_score);

    format!(
        "# Speech Session Report — {date} — Session #{session_number}

## Setup
- Mode: Solo speech
- Topic: {topic} ({topic_category})
- Research: {research} | Target: {target} | Actual speaking: {speaking_duration}
- Overtime: {overtime} | Undertime: {undertime}
- Transcribed on: {asr_device} ({asr_model}) in {asr_seconds}s

## Research notes
{research_notes}

## Self-review (Vinh Giang passes)

### 🎧 Pass 1 — Audio only (self-score {score_a}/100)
| Red flag | Rating |
|---|---|
{rows_a}
Notes: {notes_a}

### 🎥 Pass 2 — Video only (self-score {score_b}/100)
| Red flag | Rating |
|---|---|
{rows_b}
Notes: {notes_b}

### 🎬 Pass 3 — Both (self-score {score_c}/100)
| Red flag | Rating |
|---|---|
{rows_c}
Notes: {notes_c}

Overall self-score: {score_overall}/100

## Measured metrics (computed by code)
- Words per minute: {wpm_overall} | by minute: {wpm_by_minute}
- um/uh: {um_uh_count} ({um_uh_per_min}/min)
- Repeats: {repeat_count} | False starts: {false_start_count}
- Long pauses (>2s): {long_pause_count} | Longest: {longest_pause_s}s at {longest_pause_at}
- Start delay: {start_delay}
- Candidate fillers: {candidate_breakdown}
- Sections: intro {intro_duration}, body {body_duration}, conclusion {conclusion_duration}

## Trend (last 7 sessions, oldest → newest)
| Metric | Trend |
|---|---|
| um/uh per min | {trend_um_uh} |
| Candidate fillers per min | {trend_candidates} |
| WPM | {trend_wpm} |
| Long pauses | {trend_pauses} |
| Self-score | {trend_self_score} |

## Yesterday's focus
- Focus: {previous_focus}
- Worked on it: {focus_done} — {focus_note}

## Transcript (verbatim, timestamps every sentence)
{transcript_with_timestamps}
",
        date = non_empty_or_na(Some(&ctx.session.local_date)),
        session_number = ctx.session.session_number,
        topic = non_empty_or_na(Some(&ctx.session.topic)),
        topic_category = non_empty_or_na(Some(&ctx.session.topic_category)),
        research = format_mm_ss(f64::from(ctx.session.research_seconds)),
        target = format_mm_ss(f64::from(ctx.session.target_seconds)),
        speaking_duration = speaking_duration,
        overtime = overtime,
        undertime = undertime,
        asr_device = asr_device,
        asr_model = asr_model,
        asr_seconds = asr_seconds,
        research_notes = non_empty_or_na(Some(&ctx.session.research_notes)),
        score_a = score_a,
        rows_a = render_pass_rows(ctx.checklists, "audio", review_a),
        notes_a = non_empty_or_na(review_a.map(|r| r.notes.as_str())),
        score_b = score_b,
        rows_b = render_pass_rows(ctx.checklists, "video", review_b),
        notes_b = non_empty_or_na(review_b.map(|r| r.notes.as_str())),
        score_c = score_c,
        rows_c = render_pass_rows(ctx.checklists, "both", review_c),
        notes_c = non_empty_or_na(review_c.map(|r| r.notes.as_str())),
        score_overall = score_overall,
        wpm_overall = wpm_overall,
        wpm_by_minute = wpm_by_minute,
        um_uh_count = um_uh_count,
        um_uh_per_min = um_uh_per_min,
        repeat_count = repeat_count,
        false_start_count = false_start_count,
        long_pause_count = long_pause_count,
        longest_pause_s = longest_pause_s,
        longest_pause_at = longest_pause_at,
        start_delay = start_delay,
        candidate_breakdown = candidate_breakdown,
        intro_duration = intro_duration,
        body_duration = body_duration,
        conclusion_duration = conclusion_duration,
        trend_um_uh = trend_um_uh,
        trend_candidates = trend_candidates,
        trend_wpm = trend_wpm,
        trend_pauses = trend_pauses,
        trend_self_score = trend_self_score,
        previous_focus = non_empty_or_na(ctx.session.previous_focus.as_deref()),
        focus_done = non_empty_or_na(ctx.session.focus_done.as_deref()),
        focus_note = non_empty_or_na(ctx.session.focus_note.as_deref()),
        transcript_with_timestamps = render_transcript(ctx.segments),
    )
}

pub fn build_and_write_report(
    conn: &Connection,
    session_dir: &Path,
    session_id: &str,
    configs: &AppConfigs,
) -> AppResult<String> {
    let session = get_session_row(conn, session_id)?;
    let reviews = get_reviews(conn, session_id)?;

    let metrics_row: Option<(String, String, String, f64)> = conn
        .query_row(
            "SELECT metrics_json, asr_device, asr_model, asr_seconds
             FROM metrics WHERE session_id = ?1",
            params![session_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?;

    let (metrics_opt, asr_device, asr_model, asr_seconds) = match metrics_row {
        Some((json, dev, model, secs)) => (
            serde_json::from_str::<SessionMetrics>(&json).ok(),
            Some(dev),
            Some(model),
            Some(secs),
        ),
        None => (None, None, None, None),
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
        &configs.checklists,
    )?;

    let report_md = render_report(&ReportContext {
        session: &session,
        reviews: &reviews,
        checklists: &configs.checklists,
        metrics: metrics_opt.as_ref(),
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
    checklists: &ChecklistsConfig,
) -> AppResult<Vec<TrendEntry>> {
    let mut stmt = conn.prepare(
        "SELECT s.id, m.metrics_json
         FROM sessions s
         INNER JOIN metrics m ON m.session_id = s.id
         WHERE s.session_number <= ?1
         ORDER BY s.session_number DESC
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![up_to_session_number, limit as i64], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;

    let mut entries = Vec::new();
    for item in rows {
        let (sid, json) = item?;
        let parsed = serde_json::from_str::<SessionMetrics>(&json).ok();
        let reviews = get_reviews(conn, &sid)?;
        let score = overall_self_score(&reviews, checklists);
        entries.push(TrendEntry {
            um_uh_per_min: parsed.as_ref().map(|m| m.um_uh_per_min),
            candidate_fillers_per_min: parsed.as_ref().map(|m| m.candidate_fillers_per_min),
            wpm_overall: parsed.as_ref().map(|m| m.wpm_overall),
            long_pause_count: parsed.as_ref().map(|m| m.long_pause_count),
            self_score: score,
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
