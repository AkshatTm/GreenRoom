use greenroom_lib::asr::{default_transcription, total_memory_bytes};
use greenroom_lib::db::open_database;
use greenroom_lib::settings::{apply_settings_patch, load_settings, SettingsPatch};

const GIB: u64 = 1024 * 1024 * 1024;

#[test]
fn transcription_starts_off_on_small_computers_only() {
    assert!(!default_transcription(4 * GIB));
    assert!(!default_transcription(8 * GIB));
    assert!(default_transcription(12 * GIB));
    assert!(default_transcription(16 * GIB));
    assert!(total_memory_bytes() > GIB);
}

#[test]
fn the_transcription_choice_is_saved() {
    let dir = tempfile::tempdir().unwrap();
    let conn = open_database(&dir.path().join("t.db")).unwrap();
    assert_eq!(load_settings(&conn).unwrap().transcription, None);
    apply_settings_patch(
        &conn,
        SettingsPatch {
            transcription: Some(false),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(load_settings(&conn).unwrap().transcription, Some(false));
}
