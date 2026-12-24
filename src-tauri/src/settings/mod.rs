use std::collections::BTreeMap;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Deserializer, Serialize};

use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OfferedTopic {
    pub topic_id: String,
    pub skips_used: u32,
    pub category_filter: Option<String>,
}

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
    #[serde(default)]
    pub max_topic_skips: Option<u32>,
    #[serde(default)]
    pub include_scheme_in_pack: bool,
    #[serde(default = "default_true")]
    pub framing_guide_default: bool,
    #[serde(default)]
    pub last_pack_folder: Option<String>,
    #[serde(default)]
    pub config_upgrade_notice: Option<String>,
    #[serde(default)]
    pub transcription: Option<bool>,
}

fn default_true() -> bool {
    true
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
            max_topic_skips: None,
            include_scheme_in_pack: false,
            framing_guide_default: true,
            last_pack_folder: None,
            config_upgrade_notice: None,
            transcription: None,
        }
    }
}

fn present<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    #[serde(default, deserialize_with = "present")]
    pub camera_name: Option<Option<String>>,
    #[serde(default, deserialize_with = "present")]
    pub mic_name: Option<Option<String>>,
    pub resolution: Option<String>,
    pub fps: Option<u32>,
    #[serde(default, deserialize_with = "present")]
    pub encoder: Option<Option<String>>,
    pub asr_model: Option<String>,
    pub asr_device: Option<String>,
    pub setup_completed: Option<bool>,
    pub setup_skipped: Option<bool>,
    #[serde(default, deserialize_with = "present")]
    pub max_topic_skips: Option<Option<u32>>,
    pub include_scheme_in_pack: Option<bool>,
    pub framing_guide_default: Option<bool>,
    #[serde(default, deserialize_with = "present")]
    pub last_pack_folder: Option<Option<String>>,
    #[serde(default, deserialize_with = "present")]
    pub config_upgrade_notice: Option<Option<String>>,
    #[serde(default)]
    pub transcription: Option<bool>,
}

const SETTINGS_KEY: &str = "app_settings";
const OFFERED_TOPIC_KEY: &str = "offered_topic";
const CONFIG_HASHES_KEY: &str = "config_hashes";
const INCLUDE_SCHEME_KEY: &str = "include_scheme_in_pack";
const FRAMING_GUIDE_KEY: &str = "framing_guide_default";
const LAST_PACK_FOLDER_KEY: &str = "last_pack_folder";
const CONFIG_UPGRADE_NOTICE_KEY: &str = "config_upgrade_notice";

fn get_raw_setting(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    let val = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![key],
            |row| row.get(0),
        )
        .optional()?;
    Ok(val)
}

fn set_raw_setting(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

fn delete_raw_setting(conn: &Connection, key: &str) -> AppResult<()> {
    conn.execute("DELETE FROM settings WHERE key = ?1", params![key])?;
    Ok(())
}

pub fn load_settings(conn: &Connection) -> AppResult<AppSettings> {
    let mut settings = match get_raw_setting(conn, SETTINGS_KEY)? {
        Some(json) => serde_json::from_str(&json).unwrap_or_default(),
        None => AppSettings::default(),
    };
    if let Some(raw) = get_raw_setting(conn, INCLUDE_SCHEME_KEY)? {
        if let Ok(parsed) = serde_json::from_str::<bool>(&raw) {
            settings.include_scheme_in_pack = parsed;
        }
    }
    if let Some(raw) = get_raw_setting(conn, FRAMING_GUIDE_KEY)? {
        if let Ok(parsed) = serde_json::from_str::<bool>(&raw) {
            settings.framing_guide_default = parsed;
        }
    }
    if let Some(raw) = get_raw_setting(conn, LAST_PACK_FOLDER_KEY)? {
        if !raw.trim().is_empty() {
            settings.last_pack_folder = Some(raw);
        }
    }
    if let Some(raw) = get_raw_setting(conn, CONFIG_UPGRADE_NOTICE_KEY)? {
        if !raw.trim().is_empty() {
            settings.config_upgrade_notice = Some(raw);
        }
    }
    Ok(settings)
}

pub fn save_settings(conn: &Connection, settings: &AppSettings) -> AppResult<()> {
    let json = serde_json::to_string(settings)?;
    set_raw_setting(conn, SETTINGS_KEY, &json)?;
    set_raw_setting(
        conn,
        INCLUDE_SCHEME_KEY,
        &serde_json::to_string(&settings.include_scheme_in_pack)?,
    )?;
    set_raw_setting(
        conn,
        FRAMING_GUIDE_KEY,
        &serde_json::to_string(&settings.framing_guide_default)?,
    )?;
    match &settings.last_pack_folder {
        Some(folder) if !folder.trim().is_empty() => {
            set_raw_setting(conn, LAST_PACK_FOLDER_KEY, folder)?;
        }
        _ => {
            delete_raw_setting(conn, LAST_PACK_FOLDER_KEY)?;
        }
    }
    match &settings.config_upgrade_notice {
        Some(notice) if !notice.trim().is_empty() => {
            set_raw_setting(conn, CONFIG_UPGRADE_NOTICE_KEY, notice)?;
        }
        _ => {
            delete_raw_setting(conn, CONFIG_UPGRADE_NOTICE_KEY)?;
        }
    }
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
    if let Some(val) = patch.transcription {
        current.transcription = Some(val);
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
    if let Some(val) = patch.max_topic_skips {
        current.max_topic_skips = val.map(|n| n.min(5));
    }
    if let Some(val) = patch.include_scheme_in_pack {
        current.include_scheme_in_pack = val;
    }
    if let Some(val) = patch.framing_guide_default {
        current.framing_guide_default = val;
    }
    if let Some(val) = patch.last_pack_folder {
        current.last_pack_folder = val;
    }
    if let Some(val) = patch.config_upgrade_notice {
        current.config_upgrade_notice = val;
    }
    save_settings(conn, &current)?;
    Ok(current)
}

pub fn load_offered_topic(conn: &Connection) -> AppResult<Option<OfferedTopic>> {
    match get_raw_setting(conn, OFFERED_TOPIC_KEY)? {
        Some(raw) => Ok(serde_json::from_str(&raw).ok()),
        None => Ok(None),
    }
}

pub fn save_offered_topic(conn: &Connection, offered: &OfferedTopic) -> AppResult<()> {
    let raw = serde_json::to_string(offered)?;
    set_raw_setting(conn, OFFERED_TOPIC_KEY, &raw)
}

pub fn clear_offered_topic(conn: &Connection) -> AppResult<()> {
    delete_raw_setting(conn, OFFERED_TOPIC_KEY)
}

pub fn load_config_hashes(conn: &Connection) -> AppResult<Option<BTreeMap<String, String>>> {
    match get_raw_setting(conn, CONFIG_HASHES_KEY)? {
        Some(raw) => Ok(serde_json::from_str(&raw).ok()),
        None => Ok(None),
    }
}

pub fn save_config_hashes(
    conn: &Connection,
    hashes: &BTreeMap<String, String>,
) -> AppResult<()> {
    let raw = serde_json::to_string(hashes)?;
    set_raw_setting(conn, CONFIG_HASHES_KEY, &raw)
}

pub fn set_config_upgrade_notice(conn: &Connection, notice: Option<&str>) -> AppResult<()> {
    let _ = apply_settings_patch(
        conn,
        SettingsPatch {
            config_upgrade_notice: Some(notice.map(String::from)),
            ..Default::default()
        },
    )?;
    Ok(())
}
