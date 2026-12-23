use std::fs;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

use crate::capture::devices::CREATE_NO_WINDOW;
use crate::error::{AppError, AppResult};

pub fn probe_media_duration_ms(ffmpeg: &Path, media_path: &Path) -> AppResult<i64> {
    let meta = fs::metadata(media_path)?;
    if meta.len() == 0 {
        return Err(AppError::capture("Recording file is empty"));
    }

    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-hide_banner", "-i"])
        .arg(media_path)
        .args(["-f", "null", "-"])
        .output()
        .map_err(AppError::io)?;

    let stderr = String::from_utf8_lossy(&output.stderr);
    if let Some(ms) = parse_ffmpeg_duration_ms(&stderr) {
        return Ok(ms);
    }
    Err(AppError::capture(
        "Could not determine recording duration from video file",
    ))
}

pub fn parse_ffmpeg_duration_ms(stderr: &str) -> Option<i64> {
    let mut last_time_ms: Option<i64> = None;
    for line in stderr.lines() {
        if let Some(pos) = line.find("time=") {
            let rest = &line[pos + 5..];
            let token = rest.split_whitespace().next().unwrap_or("");
            if let Some(ms) = parse_hms_to_ms(token) {
                last_time_ms = Some(ms);
            }
        }
    }
    if last_time_ms.is_some() {
        return last_time_ms;
    }
    for line in stderr.lines() {
        if let Some(pos) = line.find("Duration:") {
            let rest = line[pos + 9..].trim();
            let token = rest.split(',').next().unwrap_or("").trim();
            if let Some(ms) = parse_hms_to_ms(token) {
                return Some(ms);
            }
        }
    }
    None
}

fn parse_hms_to_ms(token: &str) -> Option<i64> {
    let mut parts = token.split(':');
    let hours: f64 = parts.next()?.parse().ok()?;
    let minutes: f64 = parts.next()?.parse().ok()?;
    let seconds: f64 = parts.next()?.parse().ok()?;
    let total_seconds = hours * 3600.0 + minutes * 60.0 + seconds;
    if !total_seconds.is_finite() || total_seconds < 0.0 {
        return None;
    }
    Some((total_seconds * 1000.0).round() as i64)
}

pub fn extract_audio_wav(ffmpeg: &Path, recording_mp4: &Path, audio_wav: &Path) -> AppResult<()> {
    let output = Command::new(ffmpeg)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(recording_mp4)
        .args(["-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1"])
        .arg(audio_wav)
        .output()
        .map_err(AppError::io)?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::capture(format!(
            "Failed to extract audio.wav: {err}"
        )));
    }
    Ok(())
}

pub fn ensure_audio_wav(ffmpeg: &Path, session_dir: &Path) -> AppResult<()> {
    let audio_wav = session_dir.join("audio.wav");
    if audio_wav.is_file() {
        return Ok(());
    }
    extract_audio_wav(ffmpeg, &session_dir.join("recording.mp4"), &audio_wav)
}

pub fn build_waveform_peaks(wav_path: &Path, target_buckets: usize) -> AppResult<Vec<[f32; 2]>> {
    let bytes = fs::read(wav_path)?;
    let samples = read_pcm16_samples(&bytes)?;
    Ok(compute_peaks_from_samples(&samples, target_buckets))
}

pub fn read_pcm16_samples(wav_bytes: &[u8]) -> AppResult<Vec<i16>> {
    if wav_bytes.len() < 44 || &wav_bytes[0..4] != b"RIFF" || &wav_bytes[8..12] != b"WAVE" {
        return Err(AppError::capture("Invalid WAV file header"));
    }
    let mut offset = 12;
    while offset + 8 <= wav_bytes.len() {
        let chunk_id = &wav_bytes[offset..offset + 4];
        let chunk_size = u32::from_le_bytes([
            wav_bytes[offset + 4],
            wav_bytes[offset + 5],
            wav_bytes[offset + 6],
            wav_bytes[offset + 7],
        ]) as usize;
        offset += 8;
        if chunk_id == b"data" {
            let end = (offset + chunk_size).min(wav_bytes.len());
            let data = &wav_bytes[offset..end];
            let mut samples = Vec::with_capacity(data.len() / 2);
            for pair in data.as_chunks::<2>().0 {
                samples.push(i16::from_le_bytes([pair[0], pair[1]]));
            }
            return Ok(samples);
        }
        offset = offset.saturating_add(chunk_size);
        if chunk_size % 2 == 1 {
            offset = offset.saturating_add(1);
        }
    }
    Err(AppError::capture("WAV file missing data chunk"))
}

pub fn compute_peaks_from_samples(samples: &[i16], target_buckets: usize) -> Vec<[f32; 2]> {
    if samples.is_empty() || target_buckets == 0 {
        return Vec::new();
    }
    let buckets = target_buckets;
    let mut peaks = Vec::with_capacity(buckets);
    let len = samples.len();
    for i in 0..buckets {
        let start = (i * len) / buckets;
        let end = (((i + 1) * len) / buckets).max(start + 1).min(len);
        let mut min_s = 0.0_f32;
        let mut max_s = 0.0_f32;
        for &s in &samples[start..end] {
            let norm = (s as f32) / 32768.0;
            if norm < min_s {
                min_s = norm;
            }
            if norm > max_s {
                max_s = norm;
            }
        }
        peaks.push([min_s, max_s]);
    }
    peaks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_duration_and_time_from_ffmpeg_stderr() {
        let out = "Duration: 00:01:23.45, start: 0.000000\nframe=100 time=00:01:24.10 bitrate=N/A";
        assert_eq!(parse_ffmpeg_duration_ms(out), Some(84_100));
        let only_header = "Duration: 00:05:00.00, start: 0.0";
        assert_eq!(parse_ffmpeg_duration_ms(only_header), Some(300_000));
    }

    #[test]
    fn builds_exact_bucket_count_peaks() {
        let samples: Vec<i16> = (0..16_000)
            .map(|i| if i % 2 == 0 { 16384 } else { -16384 })
            .collect();
        let peaks = compute_peaks_from_samples(&samples, 2000);
        assert_eq!(peaks.len(), 2000);
        assert!(peaks[0][0] < -0.49 && peaks[0][1] > 0.49);
    }
}
