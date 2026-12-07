use std::collections::HashSet;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config_files::{TopicEntry, TOPIC_CATEGORIES};
use crate::error::{AppError, AppResult};
use crate::settings::{
    clear_offered_topic, load_offered_topic, save_offered_topic, OfferedTopic,
};

pub const TECHNIQUE_IDS: [&str; 7] = [
    "KWA",
    "SPELT",
    "SCAMPER",
    "POPBEANS",
    "VAP",
    "PEEP",
    "STARL",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCoverage {
    pub category: String,
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OfferedTopicView {
    pub topic: TopicEntry,
    pub skips_used: u32,
    pub skips_left: u32,
    pub category_filter: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TopicState {
    pub cycle: i64,
    pub done: usize,
    pub total: usize,
    pub per_category: Vec<CategoryCoverage>,
    pub offered: Option<OfferedTopicView>,
    pub filtered_pool_empty: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedPlan {
    pub plan_line: Option<String>,
    pub stance: Option<String>,
    pub planned_techniques: Vec<String>,
}

pub fn parse_plan_line(research_notes: &str) -> ParsedPlan {
    let Some(first_line) = research_notes
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
    else {
        return ParsedPlan {
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
        };
    };

    let Some(pipe_idx) = first_line.find('|') else {
        return ParsedPlan {
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
        };
    };

    let left = first_line[..pipe_idx].trim();
    let right = first_line[pipe_idx + 1..].trim();

    let Some(plan_part) = strip_label_prefix(left, "plan") else {
        return ParsedPlan {
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
        };
    };
    let Some(stance_part) = strip_label_prefix(right, "stance") else {
        return ParsedPlan {
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
        };
    };

    let plan_trimmed = plan_part.trim();
    let stance_trimmed = stance_part.trim();
    if plan_trimmed.is_empty() || stance_trimmed.is_empty() {
        return ParsedPlan {
            plan_line: None,
            stance: None,
            planned_techniques: Vec::new(),
        };
    }

    let normalized_plan = plan_trimmed.replace("->", "→");
    let mut planned = Vec::new();
    let mut seen = HashSet::new();
    for word in normalized_plan.split(|c: char| !c.is_ascii_alphanumeric()) {
        if word.is_empty() {
            continue;
        }
        let upper = word.to_ascii_uppercase();
        if let Some(&canonical) = TECHNIQUE_IDS.iter().find(|&&id| id == upper) {
            if seen.insert(canonical) {
                planned.push(canonical.to_string());
            }
        }
    }

    ParsedPlan {
        plan_line: Some(first_line.to_string()),
        stance: Some(stance_trimmed.to_string()),
        planned_techniques: planned,
    }
}

fn strip_label_prefix<'a>(text: &'a str, expected_label: &str) -> Option<&'a str> {
    let colon_idx = text.find(':')?;
    let label = text[..colon_idx].trim();
    if label.eq_ignore_ascii_case(expected_label) {
        Some(&text[colon_idx + 1..])
    } else {
        None
    }
}

pub fn active_cycle_and_used(
    conn: &Connection,
    topics: &[TopicEntry],
) -> AppResult<(i64, HashSet<String>)> {
    let max_cycle: i64 = conn.query_row(
        "SELECT COALESCE(MAX(topic_cycle), 1) FROM sessions WHERE topic_source = 'bank'",
        [],
        |row| row.get(0),
    )?;
    let cycle = max_cycle.max(1);
    let used = used_topic_ids_in_cycle(conn, cycle)?;
    let bank_ids: HashSet<&str> = topics.iter().map(|t| t.id.as_str()).collect();
    let valid_used: HashSet<String> = used
        .into_iter()
        .filter(|id| bank_ids.contains(id.as_str()))
        .collect();
    if !topics.is_empty() && valid_used.len() >= topics.len() {
        Ok((cycle + 1, HashSet::new()))
    } else {
        Ok((cycle, valid_used))
    }
}

fn used_topic_ids_in_cycle(conn: &Connection, cycle: i64) -> AppResult<HashSet<String>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT topic_id FROM sessions
         WHERE topic_source = 'bank' AND topic_cycle = ?1 AND topic_id IS NOT NULL",
    )?;
    let rows = stmt.query_map(params![cycle], |row| row.get::<_, String>(0))?;
    let mut set = HashSet::new();
    for item in rows {
        set.insert(item?);
    }
    Ok(set)
}

fn build_coverage(topics: &[TopicEntry], used: &HashSet<String>) -> Vec<CategoryCoverage> {
    TOPIC_CATEGORIES
        .iter()
        .map(|category| {
            let total = topics.iter().filter(|t| t.category == *category).count();
            let done = topics
                .iter()
                .filter(|t| t.category == *category && used.contains(&t.id))
                .count();
            CategoryCoverage {
                category: (*category).to_string(),
                done,
                total,
            }
        })
        .collect()
}

fn default_random_index(len: usize) -> usize {
    if len <= 1 {
        return 0;
    }
    let bytes = *Uuid::new_v4().as_bytes();
    let num = u64::from_le_bytes([
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    ]);
    (num as usize) % len
}

pub fn get_topic_state(
    conn: &Connection,
    topics: &[TopicEntry],
    max_skips: u32,
) -> AppResult<TopicState> {
    get_topic_state_with_rng(conn, topics, max_skips, default_random_index)
}

pub fn get_topic_state_with_rng<F>(
    conn: &Connection,
    topics: &[TopicEntry],
    max_skips: u32,
    mut choose_idx: F,
) -> AppResult<TopicState>
where
    F: FnMut(usize) -> usize,
{
    let (cycle, used) = active_cycle_and_used(conn, topics)?;
    let per_category = build_coverage(topics, &used);
    let total = topics.len();
    let done = used.len();

    let saved = load_offered_topic(conn)?;
    let mut offered_view = None;
    let mut filtered_pool_empty = false;

    if let Some(ref existing) = saved {
        if let Some(topic) = topics.iter().find(|t| t.id == existing.topic_id) {
            let filter_matches = existing
                .category_filter
                .as_deref()
                .map(|f| topic.category == f)
                .unwrap_or(true);
            if !used.contains(&topic.id) && filter_matches {
                offered_view = Some(OfferedTopicView {
                    topic: topic.clone(),
                    skips_used: existing.skips_used,
                    skips_left: max_skips.saturating_sub(existing.skips_used),
                    category_filter: existing.category_filter.clone(),
                });
            }
        }
    }

    if offered_view.is_none() {
        let skips_used = saved.as_ref().map(|s| s.skips_used).unwrap_or(0);
        let category_filter = saved.and_then(|s| s.category_filter);
        let pool = eligible_pool(topics, &used, category_filter.as_deref(), None);
        if pool.is_empty() {
            filtered_pool_empty = category_filter.is_some();
        } else {
            let idx = choose_idx(pool.len()).min(pool.len() - 1);
            let chosen = pool[idx].clone();
            let record = OfferedTopic {
                topic_id: chosen.id.clone(),
                skips_used,
                category_filter: category_filter.clone(),
            };
            save_offered_topic(conn, &record)?;
            offered_view = Some(OfferedTopicView {
                topic: chosen,
                skips_used,
                skips_left: max_skips.saturating_sub(skips_used),
                category_filter,
            });
        }
    }

    Ok(TopicState {
        cycle,
        done,
        total,
        per_category,
        offered: offered_view,
        filtered_pool_empty,
    })
}

pub fn draw_topic(
    conn: &Connection,
    topics: &[TopicEntry],
    category_filter: Option<String>,
    is_skip: bool,
    max_skips: u32,
) -> AppResult<TopicState> {
    draw_topic_with_rng(
        conn,
        topics,
        category_filter,
        is_skip,
        max_skips,
        default_random_index,
    )
}

pub fn draw_topic_with_rng<F>(
    conn: &Connection,
    topics: &[TopicEntry],
    category_filter: Option<String>,
    is_skip: bool,
    max_skips: u32,
    mut choose_idx: F,
) -> AppResult<TopicState>
where
    F: FnMut(usize) -> usize,
{
    let clean_filter = category_filter
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"));

    if let Some(ref cat) = clean_filter {
        if !TOPIC_CATEGORIES.contains(&cat.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Unknown topic category: {cat}"
            )));
        }
    }

    let saved = load_offered_topic(conn)?;
    let prev_skips = saved.as_ref().map(|s| s.skips_used).unwrap_or(0);
    let prev_id = saved.as_ref().map(|s| s.topic_id.as_str());

    let next_skips = if is_skip {
        if prev_skips >= max_skips {
            return Err(AppError::invalid_input(
                "No topic skips left for this session",
            ));
        }
        prev_skips + 1
    } else {
        prev_skips
    };

    let (cycle, used) = active_cycle_and_used(conn, topics)?;
    let per_category = build_coverage(topics, &used);
    let total = topics.len();
    let done = used.len();

    let exclude_id = if is_skip { prev_id } else { None };
    let mut pool = eligible_pool(topics, &used, clean_filter.as_deref(), exclude_id);
    if pool.is_empty() && exclude_id.is_some() {
        pool = eligible_pool(topics, &used, clean_filter.as_deref(), None);
    }

    if pool.is_empty() {
        return Ok(TopicState {
            cycle,
            done,
            total,
            per_category,
            offered: None,
            filtered_pool_empty: clean_filter.is_some(),
        });
    }

    let idx = choose_idx(pool.len()).min(pool.len() - 1);
    let chosen = pool[idx].clone();
    let record = OfferedTopic {
        topic_id: chosen.id.clone(),
        skips_used: next_skips,
        category_filter: clean_filter.clone(),
    };
    save_offered_topic(conn, &record)?;

    Ok(TopicState {
        cycle,
        done,
        total,
        per_category,
        offered: Some(OfferedTopicView {
            topic: chosen,
            skips_used: next_skips,
            skips_left: max_skips.saturating_sub(next_skips),
            category_filter: clean_filter,
        }),
        filtered_pool_empty: false,
    })
}

pub fn consume_offered_skips(conn: &Connection) -> AppResult<u32> {
    let skips = load_offered_topic(conn)?.map(|o| o.skips_used).unwrap_or(0);
    clear_offered_topic(conn)?;
    Ok(skips)
}

fn eligible_pool<'a>(
    topics: &'a [TopicEntry],
    used: &HashSet<String>,
    category_filter: Option<&str>,
    exclude_id: Option<&str>,
) -> Vec<&'a TopicEntry> {
    topics
        .iter()
        .filter(|t| !used.contains(&t.id))
        .filter(|t| category_filter.map(|c| t.category == c).unwrap_or(true))
        .filter(|t| exclude_id.map(|id| t.id != id).unwrap_or(true))
        .collect()
}
