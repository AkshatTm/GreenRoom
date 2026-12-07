use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppResult;

const DEFAULT_THRESHOLDS: &str = include_str!("../../config/thresholds.json");
const DEFAULT_TOPICS: &str = include_str!("../../config/topics.json");
const DEFAULT_CHECKLISTS: &str = include_str!("../../config/checklists.json");
const DEFAULT_FILLERS_SOUND: &str = include_str!("../../config/fillers_sound.json");
const DEFAULT_FILLERS_CANDIDATE: &str = include_str!("../../config/fillers_candidate.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThresholdsConfig {
    pub research_seconds: u32,
    pub target_seconds: u32,
    pub count_in_seconds: u32,
    pub amber_warning_seconds: u32,
    pub long_pause_seconds: f64,
    pub segment_gap_seconds: f64,
    pub max_recording_seconds: u32,
    pub recording_cap_warning_seconds: u32,
    pub playback_speeds: Vec<f64>,
    pub seek_step_seconds: u32,
    pub trend_sessions: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChecklistItemConfig {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChecklistPassConfig {
    pub pass: String,
    pub checklist: String,
    pub title: String,
    pub items: Vec<ChecklistItemConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChecklistsConfig {
    pub passes: Vec<ChecklistPassConfig>,
}

#[derive(Debug, Clone)]
pub struct AppConfigs {
    pub thresholds: ThresholdsConfig,
    pub checklists: ChecklistsConfig,
    pub fillers_sound: Vec<String>,
    pub fillers_candidate: Vec<String>,
}

pub fn ensure_config_files(config_dir: &Path) -> AppResult<()> {
    fs::create_dir_all(config_dir)?;
    let defaults: [(&str, &str); 5] = [
        ("thresholds.json", DEFAULT_THRESHOLDS),
        ("topics.json", DEFAULT_TOPICS),
        ("checklists.json", DEFAULT_CHECKLISTS),
        ("fillers_sound.json", DEFAULT_FILLERS_SOUND),
        ("fillers_candidate.json", DEFAULT_FILLERS_CANDIDATE),
    ];
    for (name, contents) in defaults {
        let dest = config_dir.join(name);
        if !dest.exists() {
            fs::write(dest, contents)?;
        }
    }
    Ok(())
}

pub fn load_configs(config_dir: &Path) -> AppResult<AppConfigs> {
    ensure_config_files(config_dir)?;
    let thresholds: ThresholdsConfig =
        serde_json::from_str(&fs::read_to_string(config_dir.join("thresholds.json"))?)?;
    let checklists: ChecklistsConfig =
        serde_json::from_str(&fs::read_to_string(config_dir.join("checklists.json"))?)?;
    let fillers_sound: Vec<String> =
        serde_json::from_str(&fs::read_to_string(config_dir.join("fillers_sound.json"))?)?;
    let fillers_candidate: Vec<String> =
        serde_json::from_str(&fs::read_to_string(config_dir.join("fillers_candidate.json"))?)?;
    Ok(AppConfigs {
        thresholds,
        checklists,
        fillers_sound,
        fillers_candidate,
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
