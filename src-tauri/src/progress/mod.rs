use std::collections::HashSet;

use chrono::{Datelike, Duration, Local, NaiveDate};
use rusqlite::Connection;

use crate::commands::{ProgressData, ProgressPoint};
use crate::config_files::{AppConfigs, TOPIC_CATEGORIES};
use crate::db::{get_reviews, latest_next_focus_with_items, overall_self_score};
use crate::error::AppResult;
use crate::metrics::SessionMetrics;
use crate::scoring::{compute_manual_pillar_pct, compute_scores};
use crate::topics::{active_cycle_and_used, CategoryCoverage};

pub fn compute_streak_days(local_dates: &[String], today: NaiveDate) -> i64 {
    let dates: HashSet<NaiveDate> = local_dates
        .iter()
        .filter_map(|raw| NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d").ok())
        .collect();
    if dates.is_empty() {
        return 0;
    }

    let mut cursor = if dates.contains(&today) {
        today
    } else if let Some(yesterday) = today.pred_opt() {
        if dates.contains(&yesterday) {
            yesterday
        } else {
            return 0;
        }
    } else {
        return 0;
    };

    let mut streak = 0i64;
    while dates.contains(&cursor) {
        streak += 1;
        match cursor.pred_opt() {
            Some(prev) => cursor = prev,
            None => break,
        }
    }
    streak
}

pub fn count_sessions_this_week(local_dates: &[String], today: NaiveDate) -> i64 {
    let days_from_monday = i64::from(today.weekday().num_days_from_monday());
    let week_start = today - Duration::days(days_from_monday);
    local_dates
        .iter()
        .filter_map(|raw| NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d").ok())
        .filter(|d| *d >= week_start && *d <= today)
        .count() as i64
}

pub fn load_progress_data(
    conn: &Connection,
    configs: &AppConfigs,
    today: Option<NaiveDate>,
) -> AppResult<ProgressData> {
    let today_date = today.unwrap_or_else(|| Local::now().date_naive());
    let mut stmt = conn.prepare(
        "SELECT s.id, s.session_number, s.local_date, s.scheme_version, s.marks_invalid,
                s.transcript_revealed_at, m.metrics_json
         FROM sessions s
         LEFT JOIN metrics m ON m.session_id = s.id
         ORDER BY s.session_number ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, i64>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, u32>(3)?,
            row.get::<_, i64>(4)? != 0,
            row.get::<_, Option<String>>(5)?,
            row.get::<_, Option<String>>(6)?,
        ))
    })?;

    let mut all_dates = Vec::new();
    let mut points = Vec::new();

    for entry in rows {
        let (id, session_number, local_date, scheme_version, marks_invalid, revealed_at, metrics_json) =
            entry?;
        all_dates.push(local_date.clone());

        let reviews = get_reviews(conn, &id)?;
        let score = overall_self_score(&reviews, &configs.checklists);
        let parsed_metrics = if revealed_at.is_some() {
            metrics_json
                .as_deref()
                .and_then(|json| serde_json::from_str::<SessionMetrics>(json).ok())
        } else {
            None
        };

        let manual = if scheme_version >= 1 && revealed_at.is_some() {
            compute_manual_pillar_pct(&reviews, &configs.checklists)
        } else {
            None
        };

        let timekeeper_total = if scheme_version >= 1 {
            parsed_metrics.as_ref().map(|m| {
                m.computed
                    .clone()
                    .unwrap_or_else(|| {
                        compute_scores(m, marks_invalid, &configs.scoring, &configs.thresholds)
                    })
                    .timekeeper
                    .total
            })
        } else {
            None
        };

        let repeats_rate = parsed_metrics.as_ref().map(|m| {
            if m.repeats_false_starts_per_min > 0.0
                || (m.repeat_count == 0 && m.false_start_count == 0)
            {
                m.repeats_false_starts_per_min
            } else if m.speaking_duration_s > 0.0 {
                ((m.repeat_count + m.false_start_count) as f64) / (m.speaking_duration_s / 60.0)
            } else {
                0.0
            }
        });

        if parsed_metrics.is_some() || score.is_some() {
            points.push(ProgressPoint {
                session_number,
                local_date,
                scheme_version,
                um_uh_per_min: parsed_metrics.as_ref().map(|m| m.um_uh_per_min),
                candidate_fillers_per_min: parsed_metrics
                    .as_ref()
                    .map(|m| m.candidate_fillers_per_min),
                repeats_false_starts_per_min: repeats_rate,
                wpm_overall: parsed_metrics.as_ref().map(|m| m.wpm_overall),
                long_pause_count: parsed_metrics.as_ref().map(|m| m.long_pause_count as i64),
                self_score: score,
                queen_pct: manual.as_ref().map(|p| p.queen),
                prince_pct: manual.as_ref().map(|p| p.prince),
                princess_pct: manual.as_ref().map(|p| p.princess),
                timekeeper_total,
            });
        }
    }

    let streak_days = compute_streak_days(&all_dates, today_date);
    let sessions_this_week = count_sessions_this_week(&all_dates, today_date);
    let (latest_focus, latest_focus_item_ids) = latest_next_focus_with_items(conn)?;
    let (topic_cycle, used_ids) = active_cycle_and_used(conn, &configs.topics)?;

    let per_category = TOPIC_CATEGORIES
        .iter()
        .map(|cat| {
            let total = configs
                .topics
                .iter()
                .filter(|t| t.category == *cat)
                .count();
            let done = configs
                .topics
                .iter()
                .filter(|t| t.category == *cat && used_ids.contains(&t.id))
                .count();
            CategoryCoverage {
                category: (*cat).to_string(),
                done,
                total,
            }
        })
        .collect();

    Ok(ProgressData {
        streak_days,
        sessions_this_week,
        latest_focus,
        latest_focus_item_ids,
        topic_cycle,
        topics_done: used_ids.len(),
        topics_total: configs.topics.len(),
        per_category,
        points,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn streak_counts_consecutive_days_and_handles_month_boundaries() {
        let dates: Vec<String> = vec![
            "2026-11-29",
            "2026-11-30",
            "2026-12-01",
            "2026-12-01",
            "2026-12-02",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        assert_eq!(compute_streak_days(&dates, d("2026-12-02")), 4);
        assert_eq!(compute_streak_days(&dates, d("2026-12-03")), 4);
        assert_eq!(compute_streak_days(&dates, d("2026-12-04")), 0);
    }

    #[test]
    fn counts_sessions_in_current_week() {
        let dates: Vec<String> = vec!["2026-11-29", "2026-11-30", "2026-12-02", "2026-12-06"]
            .into_iter()
            .map(String::from)
            .collect();
        assert_eq!(count_sessions_this_week(&dates, d("2026-12-06")), 3);
    }
}
