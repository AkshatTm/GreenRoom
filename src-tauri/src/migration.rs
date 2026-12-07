use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use chrono::Local;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

#[link(name = "kernel32")]
extern "system" {
    fn GetDiskFreeSpaceExW(
        lp_directory_name: *const u16,
        lp_free_bytes_available_to_caller: *mut u64,
        lp_total_number_of_bytes: *mut u64,
        lp_total_number_of_free_bytes: *mut u64,
    ) -> i32;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationStatus {
    pub state: String,
    pub copied_bytes: u64,
    pub total_bytes: u64,
    pub current_file: String,
    pub migrated_sessions: i64,
    pub error: Option<String>,
}

impl Default for MigrationStatus {
    fn default() -> Self {
        Self {
            state: "idle".to_string(),
            copied_bytes: 0,
            total_bytes: 0,
            current_file: String::new(),
            migrated_sessions: 0,
            error: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct MigrationOutcome {
    pub migrated: bool,
    pub session_count: i64,
    pub renamed_old_dir: Option<PathBuf>,
}

const MIN_DISK_HEADROOM_BYTES: u64 = 50 * 1024 * 1024;
const COPY_ITEMS: [&str; 4] = ["sessions", "config", "models", "logs"];

pub fn old_speakmirror_data_dir(greenroom_data_dir: &Path) -> Option<PathBuf> {
    greenroom_data_dir
        .parent()
        .map(|p| p.join("com.akshattomar.speakmirror"))
}

pub fn needs_migration(greenroom_data_dir: &Path, old_dir: &Path) -> bool {
    !greenroom_data_dir.join("greenroom.db").is_file() && old_dir.is_dir()
}

pub fn available_disk_space_bytes(path: &Path) -> AppResult<u64> {
    let probe_path = if path.exists() {
        path.to_path_buf()
    } else if let Some(parent) = path.parent() {
        parent.to_path_buf()
    } else {
        path.to_path_buf()
    };
    let wide: Vec<u16> = OsStr::new(&probe_path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut free_available: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_available,
            &mut total_bytes,
            &mut total_free,
        )
    };
    if ok == 0 {
        return Err(AppError::io("Could not determine free disk space"));
    }
    Ok(free_available)
}

type CopyEntry = (PathBuf, PathBuf, u64);

fn collect_copy_plan(old_dir: &Path, new_dir: &Path) -> AppResult<(Vec<CopyEntry>, u64)> {
    let mut files = Vec::new();
    let mut total = 0u64;

    let old_db = old_dir.join("speakmirror.db");
    if old_db.is_file() {
        let len = fs::metadata(&old_db)?.len();
        total = total.saturating_add(len);
        files.push((old_db, new_dir.join("greenroom.db"), len));
    }

    for folder in COPY_ITEMS {
        let src_root = old_dir.join(folder);
        if src_root.is_dir() {
            walk_dir(&src_root, &new_dir.join(folder), &mut files, &mut total)?;
        }
    }

    Ok((files, total))
}

fn walk_dir(
    src: &Path,
    dst: &Path,
    files: &mut Vec<(PathBuf, PathBuf, u64)>,
    total: &mut u64,
) -> AppResult<()> {
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        let target = dst.join(entry.file_name());
        let meta = entry.metadata()?;
        if meta.is_dir() {
            walk_dir(&path, &target, files, total)?;
        } else if meta.is_file() {
            let len = meta.len();
            *total = total.saturating_add(len);
            files.push((path, target, len));
        }
    }
    Ok(())
}

fn checkpoint_and_count_sessions(db_path: &Path) -> AppResult<i64> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
    let has_sessions: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sessions'",
        [],
        |row| row.get(0),
    )?;
    if has_sessions == 0 {
        return Ok(0);
    }
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))?;
    Ok(count)
}

fn count_sessions_readonly(db_path: &Path) -> AppResult<i64> {
    let conn = Connection::open(db_path)?;
    let has_sessions: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sessions'",
        [],
        |row| row.get(0),
    )?;
    if has_sessions == 0 {
        return Ok(0);
    }
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))?;
    Ok(count)
}

fn build_migrated_name(old_dir: &Path, date_str: &str) -> PathBuf {
    let parent = old_dir.parent().unwrap_or_else(|| Path::new("."));
    let base_name = format!("com.akshattomar.speakmirror.migrated-{date_str}");
    let first = parent.join(&base_name);
    if !first.exists() {
        return first;
    }
    for n in 2..=999 {
        let candidate = parent.join(format!("{base_name}-{n}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{base_name}-copy"))
}

pub fn migrate_speakmirror_data<F>(
    old_dir: &Path,
    new_dir: &Path,
    mut on_progress: F,
) -> AppResult<MigrationOutcome>
where
    F: FnMut(u64, u64, &str),
{
    migrate_speakmirror_data_with_free_space(
        old_dir,
        new_dir,
        available_disk_space_bytes(new_dir)?,
        &Local::now().format("%Y-%m-%d").to_string(),
        &mut on_progress,
    )
}

pub fn migrate_speakmirror_data_with_free_space<F>(
    old_dir: &Path,
    new_dir: &Path,
    free_bytes: u64,
    date_str: &str,
    on_progress: &mut F,
) -> AppResult<MigrationOutcome>
where
    F: FnMut(u64, u64, &str),
{
    if !needs_migration(new_dir, old_dir) {
        return Ok(MigrationOutcome {
            migrated: false,
            session_count: 0,
            renamed_old_dir: None,
        });
    }

    let old_db = old_dir.join("speakmirror.db");
    let expected_sessions = if old_db.is_file() {
        checkpoint_and_count_sessions(&old_db)?
    } else {
        0
    };

    let (files, total_bytes) = collect_copy_plan(old_dir, new_dir)?;
    let required = total_bytes.saturating_add(MIN_DISK_HEADROOM_BYTES);
    if free_bytes < required {
        return Err(AppError::io(format!(
            "Not enough free disk space to move SpeakMirror data ({} MB required, {} MB available). Your SpeakMirror folder was left untouched.",
            required / (1024 * 1024),
            free_bytes / (1024 * 1024)
        )));
    }

    fs::create_dir_all(new_dir)?;
    let mut copied_bytes = 0u64;
    let mut buf = vec![0u8; 256 * 1024];

    let copy_result: AppResult<()> = (|| {
        for (src, dst, _size) in &files {
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent)?;
            }
            let rel = src
                .strip_prefix(old_dir)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| src.to_string_lossy().to_string());
            let mut reader = File::open(src)?;
            let mut writer = File::create(dst)?;
            loop {
                let n = reader.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                writer.write_all(&buf[..n])?;
                copied_bytes = copied_bytes.saturating_add(n as u64);
                on_progress(copied_bytes, total_bytes, &rel);
            }
            writer.flush()?;
        }
        Ok(())
    })();

    if let Err(err) = copy_result {
        let _ = fs::remove_file(new_dir.join("greenroom.db"));
        return Err(err);
    }

    let new_db = new_dir.join("greenroom.db");
    if old_db.is_file() {
        let actual_sessions = match count_sessions_readonly(&new_db) {
            Ok(c) => c,
            Err(err) => {
                let _ = fs::remove_file(&new_db);
                return Err(AppError::db(format!(
                    "Migrated database verification failed: {err}"
                )));
            }
        };
        if actual_sessions != expected_sessions {
            let _ = fs::remove_file(&new_db);
            return Err(AppError::db(format!(
                "Migrated session count mismatch (expected {expected_sessions}, found {actual_sessions})"
            )));
        }
    }

    let renamed = build_migrated_name(old_dir, date_str);
    fs::rename(old_dir, &renamed)?;

    Ok(MigrationOutcome {
        migrated: true,
        session_count: expected_sessions,
        renamed_old_dir: Some(renamed),
    })
}
