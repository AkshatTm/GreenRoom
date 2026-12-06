pub mod asr;
pub mod capture;
pub mod commands;
pub mod config_files;
pub mod db;
pub mod error;
pub mod jobs;
pub mod metrics;
pub mod progress;
pub mod report;
pub mod settings;

use std::sync::Mutex;

use tauri::{Emitter, Manager};

use crate::asr::AsrManager;
use crate::capture::CaptureManager;
use crate::commands::AppState;
use crate::config_files::ensure_data_dirs;
use crate::db::open_database;
use crate::jobs::JobQueue;
use crate::settings::{apply_settings_patch, load_settings, SettingsPatch};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let data_root = app
                .path()
                .app_data_dir()
                .map_err(|e| std::io::Error::other(e.to_string()))?;
            let dirs = ensure_data_dirs(&data_root)
                .map_err(|e| std::io::Error::other(e.to_string()))?;
            let db_path = dirs.root.join("speakmirror.db");
            let conn = open_database(&db_path)
                .map_err(|e| std::io::Error::other(e.to_string()))?;
            let capture = CaptureManager::new();
            let asr = AsrManager::new();
            let jobs = JobQueue::new();

            let initial_settings = load_settings(&conn).unwrap_or_default();
            if initial_settings.encoder.is_none() {
                if let Ok(probed) = capture.probe_encoder() {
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
            let warm_setup_done = initial_settings.setup_completed;

            app.manage(AppState {
                db: Mutex::new(conn),
                dirs,
                capture,
                asr,
                jobs,
            });

            let handle = app.handle().clone();
            app.state::<AppState>().jobs.start_background(handle.clone());

            if warm_setup_done {
                let warm_handle = handle.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let state = warm_handle.state::<AppState>();
                    if AsrManager::venv_python_path(&state.dirs).is_file() {
                        let _ = state.asr.load_model(
                            &state.dirs,
                            &warm_model,
                            &warm_device,
                            |_, _| {},
                        );
                        if let Ok(status) = state.asr.status(&state.dirs) {
                            let _ = warm_handle.emit("asr://status", status);
                        }
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                state.capture.shutdown_all();
                state.asr.shutdown();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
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
            commands::copy_report,
            commands::get_progress,
            commands::delete_session,
            commands::asr_status,
            commands::asr_setup,
            commands::asr_self_test,
            commands::open_data_folder,
            commands::open_config_folder,
            commands::open_session_folder,
            commands::open_windows_privacy_settings,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run SpeakMirror");
}
