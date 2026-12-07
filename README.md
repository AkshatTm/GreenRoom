<p align="left">
  <img src="assets/brand/greenroom-icon.svg" alt="Green Room icon" width="48" height="48" />
</p>

# Green Room

Local-only Windows 11 desktop app for speech practice: native webcam capture, verbatim CrisperWhisper transcripts, 3-pass self-review, and evaluator-ready packs.

![Green Room Home screen](docs/screenshots/home-1280x800.png)

## Features

- **Native Windows capture**: single-process FFmpeg DirectShow recording directly to crash-safe fragmented MP4 (`h264_nvenc` with `libx264` fallback), WASAPI mic meter, optional framing guide (`G`), hotkey section marks (`I`/`C`), and Rust-enforced 10:00 recording cap.
- **150-topic bank and technique planner**: 10 categories with non-repeating cycles, persisted offered topic across restarts, skip limits, `3:00` / `1:00 drill` research modes, live `Plan: ... | Stance: ...` parser, and collapsible technique reference (`K`).
- **Honest 3-pass self-review (Marking Scheme v1)**: Audio-only (waveform), Video-only (muted), and Both passes across 42 positive-scale items (`0 Missing`, `1 Partly`, `2 Strong`) grouped by pillar (`Queen`, `Prince`, `Princess`), expandable anchors (`D`), per-pass red flags, pillar notes with `Alt+T` timestamps, and locked transcripts until Pass 3 is saved.
- **Verbatim local transcription**: isolated `uv`-managed Python worker running CrisperWhisper (`[UM]`, `[UH]`, repeats, false starts, word timestamps) with CUDA → CPU OOM fallback and offline mode after setup.
- **Deterministic metrics, computed scores, and evaluator packs**: WPM overall & per minute, filler/repeat rates, pauses, 4 metric bands (0–4), Timekeeper (0–5), automatic `RF-C4`/`RF-C5` flags, manual pillar %, Report Template v3 with structured `evaluator_json`, and one-click **Save evaluator pack…** (`.md` + cached `.mp3`).
- **Progress and History**: category filters, 7 trend charts (including v3-only Timekeeper and 3-line Manual pillars), 10-category topic coverage bars, and safe copy-never-delete migration from v2 (see [ADR 0005](docs/adr/0005-rename-to-green-room.md)).

## System requirements

- **OS**: Windows 11 (x64)
- **GPU**: NVIDIA GPU with ≥ 4 GB VRAM recommended (tested on RTX 2050 4 GB with `turbo` fp16); CPU fallback supported (`libx264` + `float32`)
- **Disk space**: ~170 MB for the app + ~4.5–6 GB inside `%APPDATA%\com.akshattomar.greenroom\` for the Python environment and CrisperWhisper model weights
- **Hardware**: Webcam and microphone accessible to desktop apps

## Install from Releases (with checksum check)

1. Download `GreenRoom_3.0.0_x64-setup.exe` and `SHA256SUMS.txt` from [GitHub Releases](https://github.com/AkshatTm/GreenRoom/releases/latest).
2. Verify the SHA-256 checksum in PowerShell:

```powershell
Get-FileHash .\GreenRoom_3.0.0_x64-setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

3. Run `GreenRoom_3.0.0_x64-setup.exe` (per-user install to `%LOCALAPPDATA%\GreenRoom`, no admin prompt). If you previously installed v2, the installer offers to remove the old app while keeping all your sessions, which Green Room copies safely on first launch (see [ADR 0005](docs/adr/0005-rename-to-green-room.md)).

## First-run setup

On first launch, **Setup** checks your NVIDIA driver, installs an isolated Python 3.11 + CUDA PyTorch environment via bundled `uv.exe`, downloads CrisperWhisper `turbo` into `%APPDATA%\com.akshattomar.greenroom\models\`, and runs a 5-second self-test clip. After setup completes, Green Room runs offline (`HF_HUB_OFFLINE=1`). You may click **Skip for now** to practise and self-review before downloading the model.

## Daily practice loop

1. Run a session in Green Room (`Device check → Topic → Research → Speak → 3-pass Review → Focus check`).
2. On Summary, click **Save evaluator pack…** to export `S###_YYYY-MM-DD_<topic>_report.md` and `…_audio.mp3`.
3. Share the report, audio, and [docs/MARKING_SCHEME.md](docs/MARKING_SCHEME.md) with your AI evaluator to receive a 100-point coaching report and next focus.
4. Paste the evaluator's focus into **Tomorrow's focus**, tag up to 3 target item IDs (`A1`–`C11`), and click **Save focus** — Green Room highlights those items on your next session.

## Documentation

| Document | Purpose |
|---|---|
| [User guide](docs/USER_GUIDE.md) | Every screen, practice flow, keyboard shortcuts, evaluator pack, and backup/restore |
| [Marking scheme](docs/MARKING_SCHEME.md) | Verbatim Marking Scheme v1 rubric, items, anchors, red flags, techniques, and bands |
| [Topic bank](docs/topics.md) | Human-readable list of all 150 topics across 10 categories |
| [Scoring reference](docs/SCORING.md) | Metric definitions, rounding rules, bands, Timekeeper, pillar %, and worked example |
| [Configuration reference](docs/CONFIG.md) | All 7 JSON config files, schemas, SHA-256 upgrade flow, and adding topics |
| [Architecture](docs/ARCHITECTURE.md) | System diagram, capture sequence, processing state machine, modules, IPC, and security |
| [Data model](docs/DATA_MODEL.md) | SQLite tables, migrations, session status diagram, folder layout, and settings keys |
| [ASR worker](docs/ASR.md) | JSON-lines protocol, VRAM/OOM fallback, isolated `uv` layout, and offline mode |
| [Development guide](docs/DEVELOPMENT.md) | Prerequisites, `dev:mock`, `tauri dev`, coding standards, and extension guides |
| [Testing guide](docs/TESTING.md) | Test suites, `cargo llvm-cov` coverage numbers, snapshots, and manual test scripts |
| [Releasing guide](docs/RELEASING.md) | Version bumps, installer build, checksums, smoke test, and GitHub Releases |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Camera/mic privacy, GPU OOM, setup failures, SmartScreen, A/V sync, and logs |
| [Brand guide](docs/BRAND.md) | Logo files, sizes, clear space, and token colour mapping |
| [Progress log](docs/PROGRESS.md) | Build phases, gate evidence, coverage records, and manual verification checklist |
| [Architecture Decision Records](docs/adr/0001-native-capture-with-ffmpeg.md) | [0001 FFmpeg](docs/adr/0001-native-capture-with-ffmpeg.md) · [0002 CrisperWhisper](docs/adr/0002-crisperwhisper-python-worker.md) · [0003 NSIS](docs/adr/0003-custom-nsis-script.md) · [0004 Topic cycles](docs/adr/0004-topic-cycles.md) · [0005 Rename](docs/adr/0005-rename-to-green-room.md) |
| [Changelog](CHANGELOG.md) | Release history from 1.0.0 to 3.0.0 |
| [Contributing](CONTRIBUTING.md) | Branching, Conventional Commits, and pre-PR checks |
| [Security policy](SECURITY.md) | Local-only privacy guarantees and vulnerability reporting |
| [Third-party notices](THIRD_PARTY_NOTICES.md) | Licences for bundled sidecars, model weights, fonts, and dependencies |

## Tech stack

Tauri 2 · Rust (`rusqlite`, `cpal`, `tokio`, `trash`, `sha2`) · React 19 · TypeScript 6 · Tailwind CSS 4 · Recharts · FFmpeg 9.1 · uv 0.12.7 · Python 3.11 · CrisperWhisper 2.1.0 (`transformers` + PyTorch CUDA) · NSIS 3.13.

## Licence

- **Green Room source code**: [MIT License](LICENSE).
- **Bundled FFmpeg 9.1** (GyanD essentials build, invoked as an external process): **GPL-3.0** — source at https://ffmpeg.org/download.html.
- **CrisperWhisper standard weights** (downloaded on first-run Setup): **Non-commercial / personal use only** (Nyra Health).

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the complete list of third-party components and licences.
