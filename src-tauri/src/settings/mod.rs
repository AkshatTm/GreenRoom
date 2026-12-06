use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub camera_name: Option<String>,
    pub mic_name: Option<String>,
    pub resolution: String,
    pub fps: u32,
    pub encoder: Option<String>,
    pub asr_model: String,
    pub asr_device: String,
    pub setup_completed: bool,
    pub setup_skipped: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            camera_name: None,
            mic_name: None,
            resolution: "720p".to_string(),
            fps: 30,
            encoder: None,
            asr_model: "turbo".to_string(),
            asr_device: "cuda".to_string(),
            setup_completed: false,
            setup_skipped: false,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub camera_name: Option<Option<String>>,
    pub mic_name: Option<Option<String>>,
    pub resolution: Option<String>,
    pub fps: Option<u32>,
    pub encoder: Option<Option<String>>,
    pub asr_model: Option<String>,
    pub asr_device: Option<String>,
    pub setup_completed: Option<bool>,
    pub setup_skipped: Option<bool>,
}

const SETTINGS_KEY: &str = "app_settings";

pub fn load_settings(conn: &Connection) -> AppResult<AppSettings> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![SETTINGS_KEY],
            |row| row.get(0),
        )
        .optional()?;
    match raw {
        Some(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
        None => Ok(AppSettings::default()),
    }
}

pub fn save_settings(conn: &Connection, settings: &AppSettings) -> AppResult<()> {
    let json = serde_json::to_string(settings)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![SETTINGS_KEY, json],
    )?;
    Ok(())
}

pub fn apply_settings_patch(conn: &Connection, patch: SettingsPatch) -> AppResult<AppSettings> {
    let mut current = load_settings(conn)?;
    if let Some(val) = patch.camera_name {
        current.camera_name = val;
    }
    if let Some(val) = patch.mic_name {
        current.mic_name = val;
    }
    if let Some(val) = patch.resolution {
        if val == "720p" || val == "1080p" {
            current.resolution = val;
        }
    }
    if let Some(val) = patch.fps {
        if val > 0 {
            current.fps = val;
        }
    }
    if let Some(val) = patch.encoder {
        current.encoder = val;
    }
    if let Some(val) = patch.asr_model {
        if matches!(val.as_str(), "small" | "medium" | "turbo" | "large") {
            current.asr_model = val;
        }
    }
    if let Some(val) = patch.asr_device {
        if matches!(val.as_str(), "cuda" | "cpu") {
            current.asr_device = val;
        }
    }
    if let Some(val) = patch.setup_completed {
        current.setup_completed = val;
    }
    if let Some(val) = patch.setup_skipped {
        current.setup_skipped = val;
    }
    save_settings(conn, &current)?;
    Ok(current)
}
