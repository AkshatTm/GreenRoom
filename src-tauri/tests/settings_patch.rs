use greenroom_lib::db::open_memory_database;
use greenroom_lib::settings::{apply_settings_patch, load_settings, SettingsPatch};

fn patch(json: &str) -> SettingsPatch {
    serde_json::from_str(json).unwrap()
}

#[test]
fn a_json_null_clears_each_nullable_setting() {
    let conn = open_memory_database().unwrap();
    apply_settings_patch(
        &conn,
        patch(
            r#"{"cameraName":"Cam","micName":"Mic","encoder":"libx264","maxTopicSkips":3,
                "lastPackFolder":"C:\\packs","configUpgradeNotice":"Updated"}"#,
        ),
    )
    .unwrap();

    apply_settings_patch(
        &conn,
        patch(
            r#"{"cameraName":null,"micName":null,"encoder":null,"maxTopicSkips":null,
                "lastPackFolder":null,"configUpgradeNotice":null}"#,
        ),
    )
    .unwrap();

    let settings = load_settings(&conn).unwrap();
    assert_eq!(settings.camera_name, None);
    assert_eq!(settings.mic_name, None);
    assert_eq!(settings.encoder, None);
    assert_eq!(settings.max_topic_skips, None);
    assert_eq!(settings.last_pack_folder, None);
    assert_eq!(settings.config_upgrade_notice, None);
}

#[test]
fn an_absent_field_leaves_the_setting_alone() {
    let conn = open_memory_database().unwrap();
    apply_settings_patch(
        &conn,
        patch(
            r#"{"cameraName":"Cam","micName":"Mic","encoder":"libx264","maxTopicSkips":3,
                "lastPackFolder":"C:\\packs","configUpgradeNotice":"Updated"}"#,
        ),
    )
    .unwrap();

    apply_settings_patch(&conn, patch("{}")).unwrap();

    let settings = load_settings(&conn).unwrap();
    assert_eq!(settings.camera_name.as_deref(), Some("Cam"));
    assert_eq!(settings.mic_name.as_deref(), Some("Mic"));
    assert_eq!(settings.encoder.as_deref(), Some("libx264"));
    assert_eq!(settings.max_topic_skips, Some(3));
    assert_eq!(settings.last_pack_folder.as_deref(), Some("C:\\packs"));
    assert_eq!(settings.config_upgrade_notice.as_deref(), Some("Updated"));
}
