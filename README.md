# Green Room

Local Windows 11 desktop app for solo speech practice. You pick a topic, take 3 minutes to research, speak for 5 minutes on camera, review the take in three passes (audio only, video only, both), and export one Markdown report for external coaching.

Everything runs on your machine. No LLM API calls, no accounts, no cloud sync, and no telemetry. The only network traffic happens during first-run setup, when the app downloads the Python transcription environment and the CrisperWhisper model into your app data folder.

## System requirements

- Windows 11 x64 (Windows 10 22H2 x64 may work but is not targeted)
- Webcam and microphone (captured directly through bundled `ffmpeg` and WASAPI, never browser APIs)
- NVIDIA GPU with 4 GB VRAM or more recommended (tested on RTX 2050 with CUDA `float16` and `h264_nvenc`); falls back to `libx264` and CPU transcription when needed

## Install from Release

1. Download `GreenRoom_3.0.0_x64-setup.exe` and `SHA256SUMS.txt` from the GitHub Releases page.
2. Verify the installer hash in PowerShell:
   ```powershell
   Get-FileHash .\GreenRoom_3.0.0_x64-setup.exe -Algorithm SHA256
   ```
3. Run the per-user installer and launch **Green Room**.
4. Complete the first-run **Setup** screen to install the offline Python environment (~2.8 GB) and CrisperWhisper 2.0 `turbo` weights (~1.6 GB), then run the built-in self-test. You can click **Skip for now** to record and review before setting up transcription.

## Build from source

Prerequisites: Node.js 22+, Rust toolchain (`x86_64-pc-windows-msvc`), Visual Studio C++ Build Tools, and WebView2 Runtime.

1. Install frontend dependencies:
   ```powershell
   npm install
   ```
2. Download and SHA-256 verify the pinned `ffmpeg` and `uv` sidecars into `src-tauri/binaries/`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/fetch-sidecars.ps1
   ```
3. Run the desktop app in development mode:
   ```powershell
   npm run tauri dev
   ```
4. Or run the UI in a normal browser with mock data and a simulated camera (for UI work):
   ```powershell
   npm run dev:mock
   ```
5. Build the Windows per-user NSIS installer (bundles `GreenRoom.exe`, `ffmpeg.exe`, `uv.exe`, config defaults, `MARKING_SCHEME.md`, and `selftest.wav` and writes `SHA256SUMS.txt`):
   ```powershell
   npm run build:installer
   ```
   The installer and checksum file are written to `dist/release/`. You can also run `npm run tauri build` directly if your environment allows Tauri's bundled NSIS utility plugin.

## Tests and checks

```powershell
npm run test
npm run typecheck
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
uv run --directory asr --python 3.11 --with pytest==9.2.0 --no-project python -m pytest tests
```

## Data and config files

User data is stored in `%APPDATA%\com.akshattomar.greenroom\`:

- `greenroom.db` — SQLite database for sessions, reviews, jobs, metrics, and settings
- `config/` — editable JSON files (`thresholds.json`, `topics.json`, `checklists.json`, `techniques.json`, `scoring.json`, `fillers_sound.json`, `fillers_candidate.json`) copied from defaults on first launch
- `sessions/<id>/` — `recording.mp4`, `audio.wav`, `peaks.json`, `transcript.json`, and `report.md`
- `asr-env/` and `models/` — local `uv` Python environment and Hugging Face model cache
- `logs/asr.log` — transcription timing and device telemetry

Deleting a session from History moves its folder to the Windows Recycle Bin.
