Local-only privacy model, stored data locations, network boundaries, and vulnerability reporting for Green Room.

# Security policy

## Local-only design

Green Room keeps recordings on your device, both as a Windows 11 app and in the browser. Accounts are optional.

- **No telemetry or analytics**: Green Room sends zero usage metrics, crash reports, or transcripts anywhere.
- **Cloud only if you sign in**: without an account, all sessions, videos, audio tracks, transcripts, SQLite records, and reports stay on disk under `%APPDATA%\com.akshattomar.greenroom\`.
- **Network use (setup only)**: the only network requests occur when you explicitly run the **Setup** screen to download Python 3.11 + PyTorch/CrisperWhisper packages (via `uv`) and the Hugging Face CrisperWhisper model weights into `%APPDATA%\com.akshattomar.greenroom\models\`. Once models are downloaded, the ASR worker launches with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`.
- **Content Security Policy**: the WebView2 UI runs under a strict Tauri CSP (`default-src 'self'`) that blocks remote origins and scopes the Tauri `asset:` protocol strictly to `$APPDATA/sessions/**`.
- **Minimal process surface**: Green Room does not include `tauri-plugin-shell`. The Rust core spawns only the bundled `ffmpeg.exe`, `uv.exe`, and the managed Python worker inside `%APPDATA%\com.akshattomar.greenroom\asr-env\`.

## Browser edition

The website is static files with no analytics and no upload of recordings. Recordings, notes, reviews and settings are kept in IndexedDB in your browser. A Content Security Policy limits scripts and network requests to the site itself. The host, Vercel, sees ordinary page requests, as any web host does. Clearing site data deletes everything.

## Optional sync

When you sign in, session text, ratings and scores are stored in a Supabase project, readable only by your account under row-level security. They are not end-to-end encrypted, so the project owner can read them. Details are in [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

## What data is stored on disk

Inside `%APPDATA%\com.akshattomar.greenroom\`:

- `greenroom.db` — SQLite database storing session metadata, research notes, 3-pass self-reviews, focus notes, metrics, and settings.
- `sessions/<id>/` — `recording.mp4`, `audio.wav`, `peaks.json`, `transcript.json`, `report.md`, and cached `audio.mp3` (created on first evaluator pack export).
- `config/` — local copies of the 7 JSON configuration files.
- `asr-env/`, `uv-cache/`, `uv-python/`, `models/` — Python environment and model weights.
- `logs/` — `app.log` and `asr.log` (diagnostics only; never transmitted).

Deleting a session in Green Room moves its folder to the Windows Recycle Bin and removes its SQLite rows.

## Supported versions

| Version | Supported |
|---|---|
| 4.0.x | Yes |
| 3.0.0 | No (a session could restart at the count-in; upgrade) |
| 2.0.0 | No (superseded; broken dev-mode installer) |
| 1.x | No |

## Reporting a vulnerability

If you discover a security vulnerability (for example, a command injection vector, CSP bypass, or path traversal in IPC commands), please do not open a public issue. Use GitHub's **Security → Advisories → Report a vulnerability** flow on https://github.com/AkshatTm/GreenRoom/security/advisories with reproduction steps and the Green Room version.
