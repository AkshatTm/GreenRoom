use std::fs;

use greenroom_lib::config_files::{
    bundled_configs, ensure_data_dirs, load_configs_with_logs, upgrade_config_files,
};
use greenroom_lib::db::{
    backfill_legacy_topic_ids, get_session_row, migrations, migrations_v1_only, open_database,
    open_memory_database,
};
use greenroom_lib::migration::migrate_speakmirror_data_with_free_space;
use greenroom_lib::settings::load_settings;
use rusqlite::{params, Connection};
use tempfile::tempdir;

#[test]
fn v2_database_migrates_cleanly_to_v3_with_legacy_backfill() {
    let tmp = tempdir().unwrap();
    let db_path = tmp.path().join("v2.db");
    {
        let mut conn = Connection::open(&db_path).unwrap();
        migrations_v1_only().to_latest(&mut conn).unwrap();
        conn.execute(
            "INSERT INTO sessions (
                id, session_number, created_at, local_date, topic, topic_category,
                research_seconds, target_seconds, research_notes, recording_file,
                recording_duration_ms, camera_name, mic_name, encoder, status
             ) VALUES (
                's-v2-1', 1, '2026-12-01T10:00:00Z', '2026-12-01',
                '  Will AI replace software engineers? ', 'Interview',
                180, 300, 'old notes', 'sessions/s-v2-1/recording.mp4',
                290000, 'Cam', 'Mic', 'h264_nvenc', 'exported'
             )",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO reviews (session_id, pass, ratings_json, notes, self_score, completed_at)
             VALUES ('s-v2-1', 'audio', '{\"A1\":0}', 'old note', 90, '2026-12-01T10:15:00Z')",
            [],
        )
        .unwrap();
    }

    let conn = open_database(&db_path).unwrap();
    let bundled = bundled_configs().unwrap();
    let updated = backfill_legacy_topic_ids(&conn, &bundled.topics).unwrap();
    assert_eq!(updated, 1);

    let row = get_session_row(&conn, "s-v2-1").unwrap();
    assert_eq!(row.scheme_version, 0);
    assert_eq!(row.topic_source, "legacy");
    assert_eq!(row.topic_id.as_deref(), Some("t002"));
    assert_eq!(row.topic_cycle, None);
}

#[test]
fn speakmirror_folder_migration_checkpoints_wal_skips_venv_and_renames_old_dir() {
    let tmp = tempdir().unwrap();
    let old_dir = tmp.path().join("com.akshattomar.speakmirror");
    let new_dir = tmp.path().join("com.akshattomar.greenroom");
    fs::create_dir_all(old_dir.join("sessions").join("s1")).unwrap();
    fs::create_dir_all(old_dir.join("config")).unwrap();
    fs::create_dir_all(old_dir.join("models").join("hub")).unwrap();
    fs::create_dir_all(old_dir.join("logs")).unwrap();
    fs::create_dir_all(old_dir.join("asr-env").join(".venv")).unwrap();

    fs::write(old_dir.join("sessions").join("s1").join("recording.mp4"), b"video-data").unwrap();
    fs::write(old_dir.join("config").join("thresholds.json"), b"{\"old\":true}").unwrap();
    fs::write(old_dir.join("models").join("hub").join("weights.bin"), vec![42u8; 4096]).unwrap();
    fs::write(old_dir.join("logs").join("asr.log"), b"log-line").unwrap();
    fs::write(old_dir.join("asr-env").join(".venv").join("python.exe"), b"skip-me").unwrap();

    let old_db_path = old_dir.join("speakmirror.db");
    {
        let mut conn = Connection::open(&old_db_path).unwrap();
        conn.pragma_update(None, "journal_mode", "WAL").unwrap();
        conn.pragma_update(None, "wal_autocheckpoint", 0).unwrap();
        migrations_v1_only().to_latest(&mut conn).unwrap();
        conn.execute(
            "INSERT INTO sessions (
                id, session_number, created_at, local_date, topic, topic_category,
                recording_file, recording_duration_ms
             ) VALUES (
                's1', 1, '2026-12-01T10:00:00Z', '2026-12-01',
                'Uniform Civil Code', 'Politics & governance',
                'sessions/s1/recording.mp4', 300000
             )",
            [],
        )
        .unwrap();
    }

    let mut progress_ticks = 0usize;
    let err = migrate_speakmirror_data_with_free_space(
        &old_dir,
        &new_dir,
        1024,
        "2026-12-07",
        &mut |_, _, _| progress_ticks += 1,
    )
    .unwrap_err();
    assert!(err.to_string().contains("Not enough free disk space"));
    assert!(old_dir.is_dir());
    assert!(!new_dir.join("greenroom.db").exists());

    let outcome = migrate_speakmirror_data_with_free_space(
        &old_dir,
        &new_dir,
        1024 * 1024 * 1024,
        "2026-12-07",
        &mut |copied, total, _| {
            assert!(copied <= total);
            progress_ticks += 1;
        },
    )
    .unwrap();

    assert!(outcome.migrated);
    assert_eq!(outcome.session_count, 1);
    assert!(progress_ticks > 0);
    assert!(!old_dir.exists());
    assert!(tmp
        .path()
        .join("com.akshattomar.speakmirror.migrated-2026-12-07")
        .is_dir());
    assert!(new_dir.join("greenroom.db").is_file());
    assert!(new_dir.join("sessions").join("s1").join("recording.mp4").is_file());
    assert!(new_dir.join("models").join("hub").join("weights.bin").is_file());
    assert!(!new_dir.join("asr-env").join(".venv").exists());

    let conn = open_database(&new_dir.join("greenroom.db")).unwrap();
    let row = get_session_row(&conn, "s1").unwrap();
    assert_eq!(row.topic, "Uniform Civil Code");
    assert_eq!(row.scheme_version, 0);
}

#[test]
fn config_upgrade_backs_up_v2_preserves_user_edits_and_falls_back_on_invalid() {
    let tmp = tempdir().unwrap();
    let dirs = ensure_data_dirs(tmp.path()).unwrap();
    let conn = open_memory_database().unwrap();

    fs::write(dirs.config.join("checklists.json"), "{\"v2\":true}").unwrap();
    let first_notice = upgrade_config_files(&conn, &dirs).unwrap();
    assert!(first_notice.is_none());
    assert!(dirs.config.join("backup-v2").join("checklists.json").is_file());
    let upgraded_checklists = fs::read_to_string(dirs.config.join("checklists.json")).unwrap();
    assert!(upgraded_checklists.contains("\"scheme_version\": 1"));

    let mut custom_fillers =
        fs::read_to_string(dirs.config.join("fillers_sound.json")).unwrap();
    custom_fillers = custom_fillers.replace("]", ", \"custom_um\"]");
    fs::write(dirs.config.join("fillers_sound.json"), &custom_fillers).unwrap();

    let mut hashes =
        greenroom_lib::settings::load_config_hashes(&conn).unwrap().unwrap();
    hashes.insert("fillers_sound.json".to_string(), "old-hash-mismatch".to_string());
    greenroom_lib::settings::save_config_hashes(&conn, &hashes).unwrap();

    let edit_notice = upgrade_config_files(&conn, &dirs).unwrap();
    assert!(edit_notice.is_some());
    assert!(dirs.config.join("fillers_sound.new.json").is_file());
    assert!(fs::read_to_string(dirs.config.join("fillers_sound.json"))
        .unwrap()
        .contains("custom_um"));
    let settings = load_settings(&conn).unwrap();
    assert!(settings.config_upgrade_notice.is_some());

    fs::write(dirs.config.join("topics.json"), "{broken json").unwrap();
    let loaded = load_configs_with_logs(&dirs.config, Some(&dirs.logs)).unwrap();
    assert_eq!(loaded.topics.len(), 150);
    assert!(!loaded.fallback_notices.is_empty());
    assert!(dirs.logs.join("app.log").is_file());
}

#[test]
fn migrates_real_machine_v2_database_copy_if_present() {
    let Ok(appdata) = std::env::var("APPDATA") else {
        return;
    };
    let real_db = std::path::PathBuf::from(appdata)
        .join("com.akshattomar.speakmirror")
        .join("speakmirror.db");
    if !real_db.is_file() {
        return;
    }
    let tmp = tempdir().unwrap();
    let copy_db = tmp.path().join("real_copy.db");
    fs::copy(&real_db, &copy_db).unwrap();
    let mut conn = Connection::open(&copy_db).unwrap();
    migrations().to_latest(&mut conn).unwrap();
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sessions", params![], |r| r.get(0))
        .unwrap();
    assert!(count >= 0);
}
