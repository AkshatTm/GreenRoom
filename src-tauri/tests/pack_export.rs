use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use greenroom_lib::capture::devices::CREATE_NO_WINDOW;
use greenroom_lib::db::SessionRow;
use greenroom_lib::pack::{
    probe_ffmpeg_has_libmp3lame, session_file_prefix, write_evaluator_pack_with_encoder,
};

fn bundled_ffmpeg() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("binaries")
        .join("ffmpeg-x86_64-pc-windows-msvc.exe")
}

fn generate_sample_mp4(ffmpeg: &Path, target: &Path) {
    let out = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=2:size=320x240:rate=15",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
        ])
        .arg(target)
        .output()
        .expect("run ffmpeg to create sample mp4");
    assert!(
        out.status.success(),
        "ffmpeg sample mp4 failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

fn make_session(number: i64, local_date: &str, topic_id: Option<&str>, scheme_version: u32) -> SessionRow {
    SessionRow {
        id: format!("sess-{number}"),
        session_number: number,
        created_at: format!("{local_date}T23:55:00Z"),
        local_date: local_date.to_string(),
        topic: "Sample topic".to_string(),
        topic_category: "Technology".to_string(),
        topic_id: topic_id.map(str::to_string),
        topic_source: if topic_id.is_some() {
            "bank".to_string()
        } else {
            "custom".to_string()
        },
        topic_cycle: topic_id.map(|_| 1),
        topic_skips: 0,
        repeat_of_session_id: None,
        scheme_version,
        plan_line: None,
        stance: None,
        planned_techniques: Vec::new(),
        research_seconds: 180,
        target_seconds: 300,
        research_notes: String::new(),
        recording_file: format!("sessions/sess-{number}/recording.mp4"),
        recording_duration_ms: 2_000,
        intro_mark_ms: None,
        conclusion_mark_ms: None,
        marks_invalid: false,
        camera_name: "Camera".to_string(),
        mic_name: "Mic".to_string(),
        encoder: "libx264".to_string(),
        status: "reviewed".to_string(),
        previous_focus: None,
        previous_focus_item_ids: Vec::new(),
        focus_done: Some("skipped".to_string()),
        focus_note: None,
        next_focus: None,
        next_focus_item_ids: Vec::new(),
        transcript_revealed_at: Some(format!("{local_date}T23:59:00Z")),
    }
}

#[test]
fn formats_session_file_prefixes_with_local_date() {
    let bank = make_session(12, "2026-04-17", Some("t054"), 1);
    assert_eq!(session_file_prefix(&bank), "S012_2026-04-17_t054");

    let custom = make_session(5, "2026-04-18", None, 1);
    assert_eq!(session_file_prefix(&custom), "S005_2026-04-18_custom");
}

#[test]
fn writes_evaluator_pack_mp3_caches_and_reuses_and_decodes() {
    let ffmpeg = bundled_ffmpeg();
    assert!(ffmpeg.exists(), "bundled ffmpeg missing at {:?}", ffmpeg);
    assert!(
        probe_ffmpeg_has_libmp3lame(&ffmpeg),
        "bundled ffmpeg should include libmp3lame"
    );

    let tmp = TempDir::new().unwrap();
    let session_dir = tmp.path().join("session");
    let dest_dir = tmp.path().join("export");
    fs::create_dir_all(&session_dir).unwrap();
    fs::create_dir_all(&dest_dir).unwrap();

    generate_sample_mp4(&ffmpeg, &session_dir.join("recording.mp4"));

    let session = make_session(12, "2026-04-17", Some("t054"), 1);
    let report = "# Green Room Session Report — 2026-04-17 — Session #12\n";

    let first = write_evaluator_pack_with_encoder(
        &session,
        &session_dir,
        &dest_dir,
        report,
        true,
        &ffmpeg,
        true,
    )
    .unwrap();

    assert_eq!(first.audio_format, "mp3");
    assert!(first.report_path.ends_with("S012_2026-04-17_t054_report.md"));
    assert!(first.audio_path.ends_with("S012_2026-04-17_t054_audio.mp3"));
    assert!(first
        .scheme_path
        .as_deref()
        .is_some_and(|p| p.ends_with("MARKING_SCHEME.md")));

    let cached_mp3 = session_dir.join("audio.mp3");
    assert!(cached_mp3.exists());
    let first_mtime = fs::metadata(&cached_mp3).unwrap().modified().unwrap();

    let decode = Command::new(&ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-hide_banner", "-loglevel", "error", "-i"])
        .arg(&first.audio_path)
        .args(["-f", "null", "-"])
        .output()
        .unwrap();
    assert!(
        decode.status.success(),
        "exported mp3 failed ffmpeg decode check: {}",
        String::from_utf8_lossy(&decode.stderr)
    );

    let dest_dir_2 = tmp.path().join("export2");
    fs::create_dir_all(&dest_dir_2).unwrap();
    let second = write_evaluator_pack_with_encoder(
        &session,
        &session_dir,
        &dest_dir_2,
        report,
        false,
        &ffmpeg,
        true,
    )
    .unwrap();
    assert!(second.scheme_path.is_none());
    let second_mtime = fs::metadata(&cached_mp3).unwrap().modified().unwrap();
    assert_eq!(first_mtime, second_mtime);
}

#[test]
fn falls_back_to_m4a_when_libmp3lame_unavailable_and_rejects_legacy() {
    let ffmpeg = bundled_ffmpeg();
    let tmp = TempDir::new().unwrap();
    let session_dir = tmp.path().join("session");
    let dest_dir = tmp.path().join("export");
    fs::create_dir_all(&session_dir).unwrap();
    fs::create_dir_all(&dest_dir).unwrap();

    generate_sample_mp4(&ffmpeg, &session_dir.join("recording.mp4"));

    let custom = make_session(7, "2026-04-19", None, 1);
    let res = write_evaluator_pack_with_encoder(
        &custom,
        &session_dir,
        &dest_dir,
        "# Report\n",
        false,
        &ffmpeg,
        false,
    )
    .unwrap();

    assert_eq!(res.audio_format, "m4a");
    assert!(res.audio_path.ends_with("S007_2026-04-19_custom_audio.m4a"));
    assert!(Path::new(&res.audio_path).exists());

    let legacy = make_session(1, "2026-04-01", None, 0);
    let err = write_evaluator_pack_with_encoder(
        &legacy,
        &session_dir,
        &dest_dir,
        "# Legacy\n",
        false,
        &ffmpeg,
        true,
    )
    .unwrap_err();
    assert_eq!(err.code(), "invalid_input");
}
