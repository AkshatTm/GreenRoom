pub mod asr;
pub mod capture;
pub mod commands;
pub mod config_files;
pub mod db;
pub mod error;
pub mod jobs;
pub mod metrics;
pub mod migration;
pub mod oauth;
pub mod pack;
pub mod progress;
pub mod report;
pub mod scoring;
pub mod settings;
pub mod sync;
pub mod topics;

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};

use crate::asr::AsrManager;
use crate::capture::CaptureManager;
use crate::commands::AppState;
use crate::config_files::{
    append_app_log, bundled_configs, ensure_data_dirs, upgrade_config_files, DataDirs,
};
use crate::db::{backfill_legacy_topic_ids, open_database};
use crate::jobs::JobQueue;
use crate::migration::{
    migrate_speakmirror_data, needs_migration, old_speakmirror_data_dir, MigrationStatus,
};
use crate::settings::{apply_settings_patch, load_settings, SettingsPatch};

fn finish_boot_after_migration(
    handle: &AppHandle,
    dirs: &DataDirs,
    migrated: bool,
) -> std::io::Result<()> {
    let dirs = ensure_data_dirs(&dirs.root).map_err(|e| std::io::Error::other(e.to_string()))?;
    let db_path = dirs.root.join("greenroom.db");
    let conn = open_database(&db_path).map_err(|e| std::io::Error::other(e.to_string()))?;
    if let Ok(bundled) = bundled_configs() {
        let _ = backfill_legacy_topic_ids(&conn, &bundled.topics);
    }
    let _ = upgrade_config_files(&conn, &dirs);

    if migrated {
        let _ = apply_settings_patch(
            &conn,
            SettingsPatch {
                setup_completed: Some(false),
                setup_skipped: Some(false),
                ..Default::default()
            },
        );
    }

    let initial_settings = load_settings(&conn).unwrap_or_default();
    let state = handle.state::<AppState>();
    if initial_settings.encoder.is_none() {
        if let Ok(probed) = state.capture.probe_encoder() {
            let _ = apply_settings_patch(
                &conn,
                SettingsPatch {
                    encoder: Some(Some(probed)),
                    ..Default::default()
                },
            );
        }
    }

    let warm_model = initial_settings.asr_model.clone();
    let warm_device = initial_settings.asr_device.clone();
    let warm_setup_done = initial_settings.setup_completed && !migrated;

    if let Ok(mut guard) = state.db.lock() {
        *guard = Some(conn);
    }

    state.jobs.start_background(handle.clone());

    if warm_setup_done {
        let warm_handle = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let state = warm_handle.state::<AppState>();
            if AsrManager::venv_python_path(&state.dirs).is_file() {
                let _ = state.asr.load_model(&state.dirs, &warm_model, &warm_device, |_, _| {});
                if let Ok(status) = state.asr.status(&state.dirs) {
                    let _ = warm_handle.emit("asr://status", status);
                }
            }
        });
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_root = app
                .path()
                .app_data_dir()
                .map_err(|e| std::io::Error::other(e.to_string()))?;

            let old_dir = old_speakmirror_data_dir(&data_root);
            let should_migrate = old_dir
                .as_deref()
                .map(|old| needs_migration(&data_root, old))
                .unwrap_or(false);

            let dirs = DataDirs {
                root: data_root.clone(),
                config: data_root.join("config"),
                sessions: data_root.join("sessions"),
                logs: data_root.join("logs"),
                asr_env: data_root.join("asr-env"),
                uv_cache: data_root.join("uv-cache"),
                uv_python: data_root.join("uv-python"),
                models: data_root.join("models"),
            };

            let initial_migration_status = if should_migrate {
                MigrationStatus {
                    state: "running".to_string(),
                    ..Default::default()
                }
            } else {
                MigrationStatus::default()
            };

            app.manage(AppState {
                db: Mutex::new(None),
                dirs: dirs.clone(),
                capture: CaptureManager::new(),
                asr: AsrManager::new(),
                jobs: JobQueue::new(),
                migration: Mutex::new(initial_migration_status),
            });

            let handle = app.handle().clone();
            if should_migrate {
                let old_path = old_dir.unwrap();
                let new_root = data_root.clone();
                let boot_dirs = dirs.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let outcome = migrate_speakmirror_data(&old_path, &new_root, |copied, total, file| {
                        let status = MigrationStatus {
                            state: "running".to_string(),
                            copied_bytes: copied,
                            total_bytes: total,
                            current_file: file.to_string(),
                            migrated_sessions: 0,
                            error: None,
                        };
                        let state = handle.state::<AppState>();
                        if let Ok(mut guard) = state.migration.lock() {
                            *guard = status.clone();
                        }
                        let _ = handle.emit("migration://progress", status);
                    });

                    match outcome {
                        Ok(res) => {
                            let _ = finish_boot_after_migration(&handle, &boot_dirs, res.migrated);
                            let done_status = MigrationStatus {
                                state: "done".to_string(),
                                copied_bytes: 1,
                                total_bytes: 1,
                                current_file: String::new(),
                                migrated_sessions: res.session_count,
                                error: None,
                            };
                            let state = handle.state::<AppState>();
                            if let Ok(mut guard) = state.migration.lock() {
                                *guard = done_status.clone();
                            }
                            let _ = handle.emit("migration://progress", done_status);
                        }
                        Err(err) => {
                            let msg = err.to_string();
                            append_app_log(&boot_dirs.logs, &format!("migration failed: {msg}"));
                            let _ = finish_boot_after_migration(&handle, &boot_dirs, false);
                            let err_status = MigrationStatus {
                                state: "error".to_string(),
                                copied_bytes: 0,
                                total_bytes: 0,
                                current_file: String::new(),
                                migrated_sessions: 0,
                                error: Some(msg),
                            };
                            let state = handle.state::<AppState>();
                            if let Ok(mut guard) = state.migration.lock() {
                                *guard = err_status.clone();
                            }
                            let _ = handle.emit("migration://progress", err_status);
                        }
                    }
                });
            } else {
                finish_boot_after_migration(&handle, &dirs, false)?;
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                state.asr.kill_for_exit();
                state.capture.shutdown_all();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_migration_status,
            commands::get_rubric,
            commands::get_topic_state,
            commands::draw_topic,
            commands::list_devices,
            commands::reprobe_encoder,
            commands::get_settings,
            commands::save_settings,
            commands::start_preview,
            commands::stop_preview,
            commands::start_mic_meter,
            commands::stop_mic_meter,
            commands::start_recording,
            commands::mark_hotkey,
            commands::stop_recording,
            commands::list_sessions,
            commands::get_session,
            commands::save_review,
            commands::save_focus_check,
            commands::get_results,
            commands::set_next_focus,
            commands::retry_processing,
            commands::build_report,
            commands::save_report_as,
            commands::save_evaluator_pack,
            commands::copy_report,
            commands::get_progress,
            commands::delete_session,
            commands::delete_legacy_sessions,
            commands::sync_export,
            commands::sync_import,
            commands::google_sign_in,
            commands::asr_status,
            commands::asr_setup,
            commands::asr_self_test,
            commands::open_data_folder,
            commands::open_config_folder,
            commands::open_session_folder,
            commands::open_pack_folder,
            commands::open_windows_privacy_settings,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Green Room");
}
