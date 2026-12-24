Release history for Green Room following Keep a Changelog format.

# Changelog

All notable changes to Green Room are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- The licence changed from MIT to all rights reserved. See `LICENSE`.

## [4.1.2] - 2026-12-24

- The speech model is no longer loaded when the app starts. It loads when a take needs transcribing, and closes after two idle minutes or before a recording starts.
- New **Transcribe takes** switch in Settings. It starts off on computers with less than 11 GB of memory.

## [4.1.1] - 2026-12-23

- Fixed the Windows app stopping the camera and microphone after about a second, which left takes roughly one second long.
- Fixed sound running about a second ahead of the picture. Gaps in the microphone stream are now filled with silence.
- The app log now records why a take ended unexpectedly.

## [4.1.0] - 2026-12-23

- The Windows app can sign in with Google. It opens your browser and returns to the app.
- Signing out works while offline.
- A session synced from another device now says its recording is elsewhere.
- The website gained privacy and terms pages and search metadata.

## [4.0.0] - 2026-12-23

### Fixed
- **A session could restart just as you were about to speak.** Entering the count-in swapped the page layout, which reset the practice screen to Device check. This affected 2.0.0 and 3.0.0.
- The window no longer freezes while the camera starts or stops, and a camera that never starts now reports why.
- A failed audio extraction or save no longer loses the take.
- Going back to research after its timer reached 0:00 started the count-in again, over and over.

### Added
- **Browser edition**: the full practice and review flow on the web, with real recording and on-device storage. There is no transcript or speech measurement in the browser. See `docs/WEB.md`.
- **Optional accounts**: sign in to sync topics, notes, reviews and scores between the browser and Windows. Recordings stay on the device.
- Delete a session from Home, History, Review or Summary, and several at once in History.
- Session timers: separate research and speaking times, from 1 to 60 minutes or no limit.
- Camera modes are negotiated with the device, and a failed recording start can be retried.
- A 3D stage door on Home that opens during the count-in. It stays still when reduced motion is on.

### Changed
- New design: neutral black, near-white actions and colour used only as a signal. The typeface is now Hanken Grotesk. The rules are in `DESIGN.md`.
- Every screen works down to phone width.

## [3.0.0] - 2026-12-07

### Added
- **Marking Scheme v1 integration**: bundled verbatim `config/checklists.json` (42 positive-scale items across 3 passes, 20 red flags including automatic `RF-C4`/`RF-C5`, pillar notes), `config/techniques.json` (7 techniques + 10-category recommendation matrix), and `config/scoring.json` (metric bands and Timekeeper tables) with automated verbatim drift tests against `docs/MARKING_SCHEME.md`.
- **150-topic bank and cycles (`config/topics.json`)**: 10 ordered categories, cycle rollover without repeats until every topic is completed, persisted offered topic across restarts, configurable skip limit (`max_topic_skips`, default 2, 0–5 in Settings), custom topics with required category, repeat sessions (`repeat_of_session_id`), and legacy text-to-ID backfill.
- **Practice flow upgrades**: framing guide overlay (`G`, default in Settings, never recorded), `3:00` and `1:00 drill` research lengths, live plan-line parser (`Plan: ... | Stance: ...`) with status indicator, collapsible `TechniqueCard` (`K`) with technique tooltips, and Yesterday's focus target item chips.
- **Review v3**: pillar grouping (`Queen`, `Prince`, `Princess`) with `n/m rated` headers, positive rating scale (`0 Missing` tally, `1 Partly` amber, `2 Strong` done), expandable item details with `What to check` and `0 Missing` / `2 Strong` anchors (`D` toggles focused row, single open row), `Focus` badges on target items, per-pass red flag checkboxes (`Space`), automatic read-only `RF-C4`/`RF-C5` rows, per-pillar notes with `Alt+T` cursor timestamp insert, global `Alt+P` play/pause and `Alt+←`/`Alt+→` 5 s seek from inside text boxes, and `Yes` / `Partly` / `No` / `Skipped` focus check.
- **Computed scores (`src-tauri/src/scoring/`)**: half-up rounding, 4 metric bands (0–4: Pace, um/uh, Repeats + false starts, Long pauses), Timekeeper score (0–5: duration + intro + conclusion), automatic `RF-C4`/`RF-C5` using `d = floor(speaking_duration_s)`, zero-word no-speech handling (`null` bands, `0/5` Timekeeper, notice banner), manual pillar percentages (`Queen` /32, `Prince` /32, `Princess` /20), and lowest-rated items summary.
- **Report Template v3 and Evaluator Pack (`src-tauri/src/pack/`)**: exact Report v3 layout with `evaluator_json` block containing every key, **Save evaluator pack…** exporting `S{num:03}_{YYYY-MM-DD}_{topic_id|custom}_report.md`, cached mono 44.1 kHz 64 kbps MP3 audio (`m4a` fallback if `libmp3lame` is absent), optional bundled `MARKING_SCHEME.md`, remembered export folder, and toast with **Open folder** action.
- **Progress and History upgrades**: History category filter pills, `Topic ID`, `Category`, and `Timekeeper` columns, faint `Legacy` label on v2 sessions; Progress 3-tile header, `Repeats + false starts per min`, v3-only `Timekeeper (0–5)` and 3-line `Manual pillars (%)` charts, and 10-category `Topic coverage` panel.
- **Data migration and config upgrades**: automatic copy-never-delete migration from `%APPDATA%\com.akshattomar.speakmirror` to `%APPDATA%\com.akshattomar.greenroom` with WAL checkpoint, free-space check, blocking progress panel, session-count verification, and `.migrated-<date>` rename; SHA-256 config upgrade with `backup-v2/`, `.new.json` preservation for user-edited files, validation fallback notices, and **Delete legacy sessions** in Settings → Data.
- **Brand identity and documentation**: custom `assets/brand/greenroom-icon.svg` icons across window, installer, favicon, sidebar, Setup, and social preview; full documentation suite (`docs/USER_GUIDE.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `CONFIG.md`, `SCORING.md`, `ASR.md`, `DEVELOPMENT.md`, `TESTING.md`, `RELEASING.md`, `TROUBLESHOOTING.md`, `BRAND.md`, 5 ADRs, `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `CONTRIBUTING.md`) and Windows CI workflow.

### Changed
- **Renamed product from SpeakMirror to Green Room** across UI, executable (`GreenRoom.exe`), crate/npm/Python packages (`greenroom`, `greenroom_asr`), Tauri identifier (`com.akshattomar.greenroom`), data folder, install folder (`%LOCALAPPDATA%\GreenRoom`), NSIS installer (`GreenRoom_3.0.0_x64-setup.exe`, with optional silent removal of old SpeakMirror install while keeping app data), report headings, and repository (`AkshatTm/GreenRoom`).
- **Metrics engine fixes**: drop punctuation-only tokens (`-`, `...`, `—`) before every metric including pauses and speaking duration; fix `wpm_by_minute` so leading/trailing silence never lowers bucket rates; add `candidate_total`, `repeats_false_starts_per_min`, and `pauses_over_3s`.
- **Legacy v2 session compatibility**: existing v2 sessions open read-only as `scheme_version = 0` (`Legacy`), remain viewable with their audio/video/transcript, are included in raw metric trends, are excluded from v3 pillar/Timekeeper trends, disable v3 report export with an explanatory notice, and can be removed in bulk from Settings → Data.

### Fixed
- **Release binary bundled UI**: fixed `scripts/build-installer.ps1` to pass `--features tauri/custom-protocol` so the installed executable loads the embedded frontend instead of `http://localhost:1420`.
- **Sidecar isolation**: removed `env!("CARGO_MANIFEST_DIR")` and repo-relative sidecar fallbacks so installed builds never reference build-machine paths.
- **Strict app-data containment and offline mode**: forced `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR`, and `UV_PYTHON_PREFERENCE=only-managed` inside the app data folder, and enforced `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1` once models are cached.
- **Recording cap enforcement**: moved the 10:00 `max_recording_seconds` stop into Rust capture (clean `q` shutdown with `reason = "cap"`), keeping only a 15 s UI safety fallback.
- **Removed `tauri-plugin-shell`**: dropped the unused shell plugin and its capability; pinned `tokio` and `tempfile` to exact versions.

## [2.0.0] - 2026-12-06

### Added
- Native Windows 11 desktop application built with Tauri 2, React 19, TypeScript, Rust, FFmpeg DirectShow capture, SQLite, and a local Python CrisperWhisper ASR worker.
- 3-pass self-review workflow (Audio, Video, Both), focus carry-over, deterministic metrics engine, Markdown report export, progress charts, and NSIS installer.

### Known Issues
- The published `SpeakMirror_2.0.0_x64-setup.exe` installer was built without `--features tauri/custom-protocol` and attempts to connect to `http://localhost:1420` instead of loading embedded assets. Upgrade to **Green Room 3.0.0**.

## [1.0.0] - 2026-11-28

### Added
- Initial browser-only prototype (archived under `legacy/`).
