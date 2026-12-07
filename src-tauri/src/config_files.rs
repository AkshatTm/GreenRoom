use std::collections::{BTreeMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};
use crate::settings::{load_config_hashes, save_config_hashes, set_config_upgrade_notice};

pub const DEFAULT_THRESHOLDS: &str = include_str!("../../config/thresholds.json");
pub const DEFAULT_TOPICS: &str = include_str!("../../config/topics.json");
pub const DEFAULT_CHECKLISTS: &str = include_str!("../../config/checklists.json");
pub const DEFAULT_TECHNIQUES: &str = include_str!("../../config/techniques.json");
pub const DEFAULT_SCORING: &str = include_str!("../../config/scoring.json");
pub const DEFAULT_FILLERS_SOUND: &str = include_str!("../../config/fillers_sound.json");
pub const DEFAULT_FILLERS_CANDIDATE: &str = include_str!("../../config/fillers_candidate.json");
pub const BUNDLED_MARKING_SCHEME: &str = include_str!("../../docs/MARKING_SCHEME.md");

pub const TOPIC_CATEGORIES: [&str; 10] = [
    "Interview",
    "Technology",
    "Current affairs",
    "Politics & governance",
    "Environment & nature",
    "Social",
    "Business & economy",
    "Education & youth",
    "Abstract",
    "Proverbs & philosophy",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThresholdsConfig {
    pub research_seconds: u32,
    #[serde(default = "default_research_options")]
    pub research_seconds_options: Vec<u32>,
    pub target_seconds: u32,
    pub count_in_seconds: u32,
    pub amber_warning_seconds: u32,
    pub long_pause_seconds: f64,
    #[serde(default = "default_pauses_over")]
    pub pauses_over_seconds: f64,
    pub segment_gap_seconds: f64,
    pub max_recording_seconds: u32,
    pub recording_cap_warning_seconds: u32,
    pub playback_speeds: Vec<f64>,
    pub seek_step_seconds: u32,
    pub trend_sessions: usize,
    #[serde(default = "default_max_skips")]
    pub max_topic_skips: u32,
    #[serde(default = "default_auto_under")]
    pub auto_flag_under_seconds: u32,
    #[serde(default = "default_auto_over")]
    pub auto_flag_over_seconds: u32,
}

fn default_research_options() -> Vec<u32> {
    vec![180, 60]
}

fn default_pauses_over() -> f64 {
    3.0
}

fn default_max_skips() -> u32 {
    2
}

fn default_auto_under() -> u32 {
    240
}

fn default_auto_over() -> u32 {
    330
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TopicEntry {
    pub id: String,
    pub category: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScaleOption {
    pub value: i32,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PillarDef {
    pub id: String,
    pub label: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChecklistItemConfig {
    pub id: String,
    pub pillar: String,
    pub label: String,
    pub check: String,
    pub anchor_0: String,
    pub anchor_2: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RedFlagConfig {
    pub id: String,
    pub label: String,
    pub auto: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChecklistPassConfig {
    pub pass: String,
    pub title: String,
    pub instruction: String,
    pub items: Vec<ChecklistItemConfig>,
    pub red_flags: Vec<RedFlagConfig>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChecklistsConfig {
    pub scheme_version: u32,
    pub scale: Vec<ScaleOption>,
    pub pillars: Vec<PillarDef>,
    pub passes: Vec<ChecklistPassConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TechniqueDef {
    pub id: String,
    pub stands_for: String,
    pub best_for: String,
    pub done_right: String,
    pub misuse: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CategoryTechniqueRow {
    pub category: String,
    pub opening: String,
    pub body_primary: String,
    pub body_secondary: String,
    pub points: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TechniquesConfig {
    pub scheme_version: u32,
    pub techniques: Vec<TechniqueDef>,
    pub categories: Vec<CategoryTechniqueRow>,
    pub layering_rule: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScoreRangeBand {
    pub score: i32,
    pub ranges: Vec<[i32; 2]>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MaxCountBand {
    pub score: i32,
    pub max: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TimekeeperDurationBand {
    pub points: i32,
    pub ranges: Vec<[i64; 2]>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TimekeeperConfig {
    pub duration: Vec<TimekeeperDurationBand>,
    pub section_min_seconds: i64,
    pub section_max_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScoringConfig {
    pub scheme_version: u32,
    pub pace_bands: Vec<ScoreRangeBand>,
    pub um_uh_max_per_band: Vec<f64>,
    pub repeats_false_starts_max_per_band: Vec<f64>,
    pub crutch_max_per_band: Vec<f64>,
    pub long_pause_bands: Vec<MaxCountBand>,
    pub timekeeper: TimekeeperConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RubricBundle {
    pub thresholds: ThresholdsConfig,
    pub checklists: ChecklistsConfig,
    pub techniques: TechniquesConfig,
    pub scoring: ScoringConfig,
    pub fillers_sound: Vec<String>,
    pub fillers_candidate: Vec<String>,
    pub categories: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct AppConfigs {
    pub thresholds: ThresholdsConfig,
    pub topics: Vec<TopicEntry>,
    pub checklists: ChecklistsConfig,
    pub techniques: TechniquesConfig,
    pub scoring: ScoringConfig,
    pub fillers_sound: Vec<String>,
    pub fillers_candidate: Vec<String>,
    pub fallback_notices: Vec<String>,
}

impl AppConfigs {
    pub fn to_rubric_bundle(&self) -> RubricBundle {
        RubricBundle {
            thresholds: self.thresholds.clone(),
            checklists: self.checklists.clone(),
            techniques: self.techniques.clone(),
            scoring: self.scoring.clone(),
            fillers_sound: self.fillers_sound.clone(),
            fillers_candidate: self.fillers_candidate.clone(),
            categories: TOPIC_CATEGORIES.iter().map(|c| (*c).to_string()).collect(),
        }
    }
}

pub const BUNDLED_CONFIG_FILES: [(&str, &str); 7] = [
    ("thresholds.json", DEFAULT_THRESHOLDS),
    ("topics.json", DEFAULT_TOPICS),
    ("checklists.json", DEFAULT_CHECKLISTS),
    ("techniques.json", DEFAULT_TECHNIQUES),
    ("scoring.json", DEFAULT_SCORING),
    ("fillers_sound.json", DEFAULT_FILLERS_SOUND),
    ("fillers_candidate.json", DEFAULT_FILLERS_CANDIDATE),
];

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut out = String::with_capacity(digest.len() * 2);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn append_app_log(logs_dir: &Path, line: &str) {
    let _ = fs::create_dir_all(logs_dir);
    let log_path = logs_dir.join("app.log");
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
        let _ = writeln!(file, "[{}] {line}", Utc::now().to_rfc3339());
    }
}

pub fn validate_topic_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    bytes.len() == 4
        && bytes[0] == b't'
        && bytes[1].is_ascii_digit()
        && bytes[2].is_ascii_digit()
        && bytes[3].is_ascii_digit()
}

pub fn validate_topics(raw: &str) -> AppResult<Vec<TopicEntry>> {
    let topics: Vec<TopicEntry> = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid topics.json: {e}")))?;
    if topics.is_empty() {
        return Err(AppError::invalid_input("topics.json cannot be empty"));
    }
    let known: HashSet<&str> = TOPIC_CATEGORIES.iter().copied().collect();
    let mut seen_ids = HashSet::new();
    for entry in &topics {
        if !validate_topic_id(&entry.id) {
            return Err(AppError::invalid_input(format!(
                "Invalid topic id: {}",
                entry.id
            )));
        }
        if !seen_ids.insert(entry.id.clone()) {
            return Err(AppError::invalid_input(format!(
                "Duplicate topic id: {}",
                entry.id
            )));
        }
        if entry.text.trim().is_empty() {
            return Err(AppError::invalid_input(format!(
                "Topic {} has empty text",
                entry.id
            )));
        }
        if !known.contains(entry.category.as_str()) {
            return Err(AppError::invalid_input(format!(
                "Topic {} has unknown category {}",
                entry.id, entry.category
            )));
        }
    }
    Ok(topics)
}

pub fn validate_thresholds(raw: &str) -> AppResult<ThresholdsConfig> {
    let cfg: ThresholdsConfig = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid thresholds.json: {e}")))?;
    if cfg.research_seconds == 0
        || cfg.target_seconds == 0
        || cfg.count_in_seconds == 0
        || cfg.max_recording_seconds == 0
        || cfg.seek_step_seconds == 0
        || cfg.trend_sessions == 0
        || cfg.long_pause_seconds <= 0.0
        || cfg.pauses_over_seconds <= 0.0
        || cfg.segment_gap_seconds <= 0.0
        || cfg.playback_speeds.is_empty()
        || cfg.research_seconds_options.is_empty()
    {
        return Err(AppError::invalid_input(
            "thresholds.json contains non-positive or empty values",
        ));
    }
    Ok(cfg)
}

pub fn validate_checklists(raw: &str) -> AppResult<ChecklistsConfig> {
    let cfg: ChecklistsConfig = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid checklists.json: {e}")))?;
    if cfg.passes.len() != 3 {
        return Err(AppError::invalid_input(
            "checklists.json must define 3 passes",
        ));
    }
    if cfg.scale.len() != 3 {
        return Err(AppError::invalid_input(
            "checklists.json must define 3 scale options",
        ));
    }
    let pillar_ids: HashSet<&str> = cfg.pillars.iter().map(|p| p.id.as_str()).collect();
    let mut item_ids = HashSet::new();
    let mut flag_ids = HashSet::new();
    for pass in &cfg.passes {
        if pass.items.is_empty() {
            return Err(AppError::invalid_input(format!(
                "Pass {} has no items",
                pass.pass
            )));
        }
        for item in &pass.items {
            if item.id.trim().is_empty()
                || item.label.trim().is_empty()
                || item.check.trim().is_empty()
                || item.anchor_0.trim().is_empty()
                || item.anchor_2.trim().is_empty()
            {
                return Err(AppError::invalid_input(format!(
                    "Checklist item {} has empty required fields",
                    item.id
                )));
            }
            if !pillar_ids.contains(item.pillar.as_str()) {
                return Err(AppError::invalid_input(format!(
                    "Checklist item {} references unknown pillar {}",
                    item.id, item.pillar
                )));
            }
            if !item_ids.insert(item.id.clone()) {
                return Err(AppError::invalid_input(format!(
                    "Duplicate checklist item id {}",
                    item.id
                )));
            }
        }
        for flag in &pass.red_flags {
            if flag.id.trim().is_empty() || flag.label.trim().is_empty() {
                return Err(AppError::invalid_input("Red flag has empty id or label"));
            }
            if !flag_ids.insert(flag.id.clone()) {
                return Err(AppError::invalid_input(format!(
                    "Duplicate red flag id {}",
                    flag.id
                )));
            }
        }
    }
    Ok(cfg)
}

pub fn validate_techniques(raw: &str) -> AppResult<TechniquesConfig> {
    let cfg: TechniquesConfig = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid techniques.json: {e}")))?;
    if cfg.techniques.len() != 7 {
        return Err(AppError::invalid_input(
            "techniques.json must define 7 techniques",
        ));
    }
    let known: HashSet<&str> = TOPIC_CATEGORIES.iter().copied().collect();
    let covered: HashSet<&str> = cfg.categories.iter().map(|c| c.category.as_str()).collect();
    for cat in known {
        if !covered.contains(cat) {
            return Err(AppError::invalid_input(format!(
                "techniques.json missing category {cat}"
            )));
        }
    }
    Ok(cfg)
}

pub fn validate_scoring(raw: &str) -> AppResult<ScoringConfig> {
    let cfg: ScoringConfig = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid scoring.json: {e}")))?;
    if cfg.pace_bands.len() != 4
        || cfg.um_uh_max_per_band.len() != 4
        || cfg.repeats_false_starts_max_per_band.len() != 4
        || cfg.crutch_max_per_band.len() != 4
        || cfg.long_pause_bands.len() != 4
        || cfg.timekeeper.duration.len() != 3
    {
        return Err(AppError::invalid_input(
            "scoring.json band tables have unexpected lengths",
        ));
    }
    Ok(cfg)
}

pub fn validate_word_list(raw: &str, name: &str) -> AppResult<Vec<String>> {
    let list: Vec<String> = serde_json::from_str(raw)
        .map_err(|e| AppError::invalid_input(format!("Invalid {name}: {e}")))?;
    Ok(list)
}

pub fn ensure_config_files(config_dir: &Path) -> AppResult<()> {
    fs::create_dir_all(config_dir)?;
    for (name, contents) in BUNDLED_CONFIG_FILES {
        let dest = config_dir.join(name);
        if !dest.exists() {
            fs::write(dest, contents)?;
        }
    }
    Ok(())
}

pub fn upgrade_config_files(conn: &Connection, dirs: &DataDirs) -> AppResult<Option<String>> {
    fs::create_dir_all(&dirs.config)?;
    let existing_hashes = load_config_hashes(conn)?;
    let mut next_hashes = BTreeMap::new();
    let mut notices: Vec<String> = Vec::new();

    match existing_hashes {
        None => {
            let has_existing_files = fs::read_dir(&dirs.config)?
                .flatten()
                .any(|entry| entry.path().is_file());
            if has_existing_files {
                let backup_dir = dirs.config.join("backup-v2");
                fs::create_dir_all(&backup_dir)?;
                for entry in fs::read_dir(&dirs.config)?.flatten() {
                    let path = entry.path();
                    if path.is_file() {
                        if let Some(name) = path.file_name() {
                            fs::copy(&path, backup_dir.join(name))?;
                        }
                    }
                }
            }
            for (name, bundled) in BUNDLED_CONFIG_FILES {
                let dest = dirs.config.join(name);
                fs::write(&dest, bundled)?;
                next_hashes.insert(name.to_string(), sha256_hex(bundled.as_bytes()));
            }
            save_config_hashes(conn, &next_hashes)?;
        }
        Some(recorded) => {
            for (name, bundled) in BUNDLED_CONFIG_FILES {
                let dest = dirs.config.join(name);
                let bundled_hash = sha256_hex(bundled.as_bytes());
                if !dest.exists() {
                    fs::write(&dest, bundled)?;
                    next_hashes.insert(name.to_string(), bundled_hash);
                    continue;
                }
                let disk_bytes = fs::read(&dest)?;
                let disk_hash = sha256_hex(&disk_bytes);
                if disk_hash == bundled_hash {
                    next_hashes.insert(name.to_string(), bundled_hash);
                    continue;
                }
                match recorded.get(name) {
                    Some(prev_hash) if prev_hash == &disk_hash => {
                        fs::write(&dest, bundled)?;
                        next_hashes.insert(name.to_string(), bundled_hash);
                    }
                    Some(prev_hash) => {
                        let stem = name.strip_suffix(".json").unwrap_or(name);
                        let new_name = format!("{stem}.new.json");
                        fs::write(dirs.config.join(&new_name), bundled)?;
                        next_hashes.insert(name.to_string(), prev_hash.clone());
                        notices.push(format!(
                            "Kept your edited {name} and wrote the new default next to it as {new_name}."
                        ));
                    }
                    None => {
                        fs::write(&dest, bundled)?;
                        next_hashes.insert(name.to_string(), bundled_hash);
                    }
                }
            }
            save_config_hashes(conn, &next_hashes)?;
        }
    }

    let notice_opt = if notices.is_empty() {
        None
    } else {
        let joined = notices.join(" ");
        append_app_log(&dirs.logs, &format!("config upgrade: {joined}"));
        Some(joined)
    };
    set_config_upgrade_notice(conn, notice_opt.as_deref())?;
    Ok(notice_opt)
}

fn load_or_fallback<T, F>(
    config_dir: &Path,
    logs_dir: Option<&Path>,
    file_name: &str,
    bundled: &str,
    validator: F,
    notices: &mut Vec<String>,
) -> AppResult<T>
where
    F: Fn(&str) -> AppResult<T>,
{
    let path = config_dir.join(file_name);
    if let Ok(raw) = fs::read_to_string(&path) {
        match validator(&raw) {
            Ok(parsed) => return Ok(parsed),
            Err(err) => {
                let msg = format!(
                    "{file_name} failed validation ({err}). Using bundled default instead."
                );
                if let Some(dir) = logs_dir {
                    append_app_log(dir, &msg);
                }
                notices.push(msg);
            }
        }
    }
    validator(bundled)
}

pub fn load_configs_with_logs(config_dir: &Path, logs_dir: Option<&Path>) -> AppResult<AppConfigs> {
    ensure_config_files(config_dir)?;
    let mut notices = Vec::new();
    let thresholds = load_or_fallback(
        config_dir,
        logs_dir,
        "thresholds.json",
        DEFAULT_THRESHOLDS,
        validate_thresholds,
        &mut notices,
    )?;
    let topics = load_or_fallback(
        config_dir,
        logs_dir,
        "topics.json",
        DEFAULT_TOPICS,
        validate_topics,
        &mut notices,
    )?;
    let checklists = load_or_fallback(
        config_dir,
        logs_dir,
        "checklists.json",
        DEFAULT_CHECKLISTS,
        validate_checklists,
        &mut notices,
    )?;
    let techniques = load_or_fallback(
        config_dir,
        logs_dir,
        "techniques.json",
        DEFAULT_TECHNIQUES,
        validate_techniques,
        &mut notices,
    )?;
    let scoring = load_or_fallback(
        config_dir,
        logs_dir,
        "scoring.json",
        DEFAULT_SCORING,
        validate_scoring,
        &mut notices,
    )?;
    let fillers_sound = load_or_fallback(
        config_dir,
        logs_dir,
        "fillers_sound.json",
        DEFAULT_FILLERS_SOUND,
        |s| validate_word_list(s, "fillers_sound.json"),
        &mut notices,
    )?;
    let fillers_candidate = load_or_fallback(
        config_dir,
        logs_dir,
        "fillers_candidate.json",
        DEFAULT_FILLERS_CANDIDATE,
        |s| validate_word_list(s, "fillers_candidate.json"),
        &mut notices,
    )?;
    Ok(AppConfigs {
        thresholds,
        topics,
        checklists,
        techniques,
        scoring,
        fillers_sound,
        fillers_candidate,
        fallback_notices: notices,
    })
}

pub fn load_configs(config_dir: &Path) -> AppResult<AppConfigs> {
    load_configs_with_logs(config_dir, None)
}

pub fn bundled_configs() -> AppResult<AppConfigs> {
    Ok(AppConfigs {
        thresholds: validate_thresholds(DEFAULT_THRESHOLDS)?,
        topics: validate_topics(DEFAULT_TOPICS)?,
        checklists: validate_checklists(DEFAULT_CHECKLISTS)?,
        techniques: validate_techniques(DEFAULT_TECHNIQUES)?,
        scoring: validate_scoring(DEFAULT_SCORING)?,
        fillers_sound: validate_word_list(DEFAULT_FILLERS_SOUND, "fillers_sound.json")?,
        fillers_candidate: validate_word_list(
            DEFAULT_FILLERS_CANDIDATE,
            "fillers_candidate.json",
        )?,
        fallback_notices: Vec::new(),
    })
}

pub fn ensure_data_dirs(data_dir: &Path) -> AppResult<DataDirs> {
    let config_dir = data_dir.join("config");
    let sessions_dir = data_dir.join("sessions");
    let logs_dir = data_dir.join("logs");
    let asr_env_dir = data_dir.join("asr-env");
    let uv_cache_dir = data_dir.join("uv-cache");
    let uv_python_dir = data_dir.join("uv-python");
    let models_dir = data_dir.join("models");
    for dir in [
        data_dir,
        &config_dir,
        &sessions_dir,
        &logs_dir,
        &asr_env_dir,
        &uv_cache_dir,
        &uv_python_dir,
        &models_dir,
    ] {
        fs::create_dir_all(dir)?;
    }
    ensure_config_files(&config_dir)?;
    Ok(DataDirs {
        root: data_dir.to_path_buf(),
        config: config_dir,
        sessions: sessions_dir,
        logs: logs_dir,
        asr_env: asr_env_dir,
        uv_cache: uv_cache_dir,
        uv_python: uv_python_dir,
        models: models_dir,
    })
}

#[derive(Debug, Clone)]
pub struct DataDirs {
    pub root: PathBuf,
    pub config: PathBuf,
    pub sessions: PathBuf,
    pub logs: PathBuf,
    pub asr_env: PathBuf,
    pub uv_cache: PathBuf,
    pub uv_python: PathBuf,
    pub models: PathBuf,
}
