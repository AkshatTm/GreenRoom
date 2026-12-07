ADR 0001: Why Green Room captures webcam and microphone natively through FFmpeg instead of browser MediaRecorder APIs.

# ADR 0001: Native capture with FFmpeg

## Status
Accepted

## Context
The v1 web prototype recorded video in the browser using `getUserMedia` and `MediaRecorder`, producing WebM buffers in RAM. That approach suffered from memory growth on long takes, variable A/V drift, non-crash-safe file writes (losing a recording on crash), and fragile codec support inside WebView2. On Windows 11, a webcam also cannot be opened by two processes simultaneously.

## Decision
Use a single bundled `ffmpeg.exe` child process (DirectShow `-f dshow`) managed exclusively by Rust (`src-tauri/src/capture/mod.rs`), with zero browser capture APIs (`getUserMedia`, `MediaRecorder`, `enumerateDevices`) in `src/`.

- **Preview phase**: FFmpeg captures the camera and streams MJPEG frames over stdout to the UI via a Tauri binary `Channel`, while `cpal` (WASAPI shared mode) powers the microphone level meter.
- **Recording phase**: FFmpeg opens both video and audio in a single DirectShow command, writes a crash-safe fragmented MP4 (`-movflags +frag_keyframe+empty_moov+default_base_moof`) straight to disk using `h264_nvenc` (with `libx264` fallback), emits `-progress pipe:2` timestamps for hotkey marks and the Rust-enforced 10:00 recording cap, and tees a second MJPEG stream for the live stage preview.

## Consequences
- Recordings survive sudden crashes or camera disconnects with playable MP4 files on disk.
- A/V sync and hotkey timestamps (`I`/`C`) are anchored to FFmpeg's own `out_time_us` stream clock.
- The installer bundles FFmpeg 9.1 (GyanD essentials build, GPL-3.0) as an external child process, documented in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
