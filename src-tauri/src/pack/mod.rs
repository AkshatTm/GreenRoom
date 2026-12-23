use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::capture::devices::{resolve_sidecar_path, CREATE_NO_WINDOW};
use crate::config_files::BUNDLED_MARKING_SCHEME;
use crate::db::SessionRow;
use crate::error::{AppError, AppResult};
use crate::sync::ensure_recorded_here;

static HAS_MP3_ENCODER: OnceLock<bool> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackExportResult {
    pub folder: String,
    pub report_path: String,
    pub audio_path: String,
    pub scheme_path: Option<String>,
    pub audio_format: String,
}

pub fn session_file_prefix(session: &SessionRow) -> String {
    let topic_slug = session.topic_id.as_deref().unwrap_or("custom");
    format!(
        "S{:03}_{}_{}",
        session.session_number, session.local_date, topic_slug
    )
}

pub fn check_ffmpeg_has_libmp3lame(ffmpeg: &Path) -> bool {
    *HAS_MP3_ENCODER.get_or_init(|| probe_ffmpeg_has_libmp3lame(ffmpeg))
}

pub fn probe_ffmpeg_has_libmp3lame(ffmpeg: &Path) -> bool {
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-hide_banner", "-encoders"])
        .output();
    match output {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            stdout.contains("libmp3lame")
        }
        _ => false,
    }
}

fn encode_mp3(ffmpeg: &Path, recording_mp4: &Path, target_mp3: &Path) -> AppResult<()> {
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(recording_mp4)
        .args([
            "-vn",
            "-acodec",
            "libmp3lame",
            "-ar",
            "44100",
            "-ac",
            "1",
            "-b:a",
            "64k",
        ])
        .arg(target_mp3)
        .output()
        .map_err(AppError::io)?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::capture(format!(
            "Failed to encode audio.mp3: {stderr}"
        )));
    }
    Ok(())
}

fn copy_m4a(ffmpeg: &Path, recording_mp4: &Path, target_m4a: &Path) -> AppResult<()> {
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(recording_mp4)
        .args(["-vn", "-c:a", "copy"])
        .arg(target_m4a)
        .output()
        .map_err(AppError::io)?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::capture(format!(
            "Failed to extract audio.m4a: {stderr}"
        )));
    }
    Ok(())
}

pub fn write_evaluator_pack(
    session: &SessionRow,
    session_dir: &Path,
    dest_dir: &Path,
    report_md: &str,
    include_scheme: bool,
) -> AppResult<PackExportResult> {
    let ffmpeg = resolve_sidecar_path("ffmpeg")?;
    let has_mp3 = check_ffmpeg_has_libmp3lame(&ffmpeg);
    write_evaluator_pack_with_encoder(
        session,
        session_dir,
        dest_dir,
        report_md,
        include_scheme,
        &ffmpeg,
        has_mp3,
    )
}

pub fn write_evaluator_pack_with_encoder(
    session: &SessionRow,
    session_dir: &Path,
    dest_dir: &Path,
    report_md: &str,
    include_scheme: bool,
    ffmpeg: &Path,
    has_libmp3lame: bool,
) -> AppResult<PackExportResult> {
    if session.scheme_version == 0 {
        return Err(AppError::invalid_input(
            "Made with the old checklist. Not compatible with Marking Scheme v1.",
        ));
    }

    ensure_recorded_here(&session.recording_file)?;

    fs::create_dir_all(dest_dir)?;
    let prefix = session_file_prefix(session);
    let report_path = dest_dir.join(format!("{prefix}_report.md"));
    fs::write(&report_path, report_md)?;

    let recording_mp4 = session_dir.join("recording.mp4");
    if !recording_mp4.is_file() {
        return Err(AppError::not_found(
            "Recording file missing from session folder",
        ));
    }

    let (audio_path, audio_format): (PathBuf, String) = if has_libmp3lame {
        let cached_mp3 = session_dir.join("audio.mp3");
        if !cached_mp3.is_file() || fs::metadata(&cached_mp3)?.len() == 0 {
            encode_mp3(ffmpeg, &recording_mp4, &cached_mp3)?;
        }
        let target = dest_dir.join(format!("{prefix}_audio.mp3"));
        fs::copy(&cached_mp3, &target)?;
        (target, "mp3".to_string())
    } else {
        let cached_m4a = session_dir.join("audio.m4a");
        if !cached_m4a.is_file() || fs::metadata(&cached_m4a)?.len() == 0 {
            copy_m4a(ffmpeg, &recording_mp4, &cached_m4a)?;
        }
        let target = dest_dir.join(format!("{prefix}_audio.m4a"));
        fs::copy(&cached_m4a, &target)?;
        (target, "m4a".to_string())
    };

    let scheme_path = if include_scheme {
        let path = dest_dir.join("MARKING_SCHEME.md");
        fs::write(&path, BUNDLED_MARKING_SCHEME)?;
        Some(path.to_string_lossy().to_string())
    } else {
        None
    };

    Ok(PackExportResult {
        folder: dest_dir.to_string_lossy().to_string(),
        report_path: report_path.to_string_lossy().to_string(),
        audio_path: audio_path.to_string_lossy().to_string(),
        scheme_path,
        audio_format,
    })
}
