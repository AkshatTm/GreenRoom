# Green Room — Progress Log

## Current State
- **Active Phase**: v3 Phase F — **Pass (pending manual)** (Documentation, CI, Installer `3.0.0`, Offline Install & Migration Smoke Test, Release `v3.0.0`)
- **Release**: `v3.0.0` (supersedes broken `v2.0.0` dev-mode installer)

---

## v3 Spec Amendments
1. **Review keyboard shortcuts (SPEC 10.4, 15.5, 15.6, 15.9)**: `←`/`→` always seek ±5 s outside text boxes (and move cursor inside text boxes); `Alt+←`/`Alt+→` seek ±5 s from anywhere including text boxes; `D` toggles item details on the focused checklist row (single expanded row); `↑`/`↓` choose item; `0`/`1`/`2` rate; `Space` toggles focused red-flag checkbox; hint line updated to `Alt+P play/pause · ←/→ 5 s · ↑/↓ choose item · 0/1/2 rate · D details · Alt+T timestamp`.
2. **Computed score edge cases (SPEC 10A.2–10A.4)**: `RF-C4`/`RF-C5` use `d = floor(speaking_duration_s)` (same as Timekeeper); when ASR finishes with 0 words transcribed, all four metric bands are `null`, Timekeeper is `0/5`, `RF-C4` is `true`, `RF-C5` is `false`, and Summary/report show `"No speech detected. Check the mic and the transcript."`
3. **`evaluator_json.previous_focus` (SPEC 11.3)**: when there was no previous focus, `text`, `item_ids`, `done`, and `note` are all `null` (`item_ids` is `null`, not `[]`). When there was a previous focus, `done` is `"yes"`, `"partly"`, or `"no"`.
4. **`max_topic_skips` storage (SPEC 15.6)**: Settings UI value is stored in SQLite `settings` and defaults to `config/thresholds.json` when unset; the app never edits config files on disk.
5. **App logo (SPEC 23.1)**: `assets/brand/greenroom-icon.svg` is the single source of truth; app icons and brand assets are derived from it rather than generated from scratch.

---

## v3 Phase F — Documentation, CI, Installer & Release `v3.0.0` (**Pass (pending manual)**)

### Changes
- Completed the full SPEC Section 24.2 documentation suite (every file linked from `README.md`, one-line purpose at top, Mermaid diagrams, zero placeholders/TODOs):
  - Root: `README.md`, `LICENSE` (MIT), `THIRD_PARTY_NOTICES.md` (FFmpeg 9.1 GPL-3.0 + source link, CrisperWhisper non-commercial weights, uv, PyTorch, Inter OFL, direct deps), `CHANGELOG.md` (1.0.0, 2.0.0 known issue, 3.0.0 listing every Section 0.1 change), `CONTRIBUTING.md`, `SECURITY.md`.
  - `docs/`: `USER_GUIDE.md`, `ARCHITECTURE.md` (Mermaid system, capture sequence, processing state diagrams), `DATA_MODEL.md` (Mermaid status lifecycle, tables, migrations, settings), `CONFIG.md`, `SCORING.md` (worked numerical example), `ASR.md`, `DEVELOPMENT.md`, `TESTING.md`, `RELEASING.md`, `TROUBLESHOOTING.md`, `BRAND.md`.
  - ADRs: `docs/adr/0001-native-capture-with-ffmpeg.md`, `0002-crisperwhisper-python-worker.md`, `0003-custom-nsis-script.md`, `0004-topic-cycles.md`, `0005-rename-to-green-room.md`.
  - GitHub templates & CI: `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_request.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/workflows/ci.yml` (`windows-latest`, zero `#` comments).
- Verified version `3.0.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `asr/pyproject.toml`, `src-tauri/installer.nsi`, `scripts/build-installer.ps1`, About screen, and Report v3.
- Built per-user NSIS installer via `npm run build:installer` (`cargo build --release --features tauri/custom-protocol` + NSIS 3.13):
  - `dist/release/GreenRoom_3.0.0_x64-setup.exe`: **45,770,535 bytes** (43.65 MB, compressed 27.3% from 167.6 MB)
  - SHA-256 (`dist/release/SHA256SUMS.txt`): `1d9e33c6f15b41c1f0cd15eb375851c14ddc84881c0a6af2646e1ea0be97360b`
- Completed local offline install & live v2→v3 migration smoke test:
  - Verified `PORT_1420_LISTENING=False` and `HAS_REPO_BINARIES_PATH=False` on installed `%LOCALAPPDATA%\GreenRoom\GreenRoom.exe`.
  - Ran `GreenRoom_3.0.0_x64-setup.exe /S` (`INSTALLER_EXIT=0`), verified all bundled files (`GreenRoom.exe`, `ffmpeg.exe`, `uv.exe`, 7 `config/*.json`, `resources/selftest.wav`, `resources/MARKING_SCHEME.md`) and `HKCU\...\Uninstall\GreenRoom` (`DisplayVersion = 3.0.0`).
  - Launched `%LOCALAPPDATA%\GreenRoom\GreenRoom.exe` with no dev server running: captured rendered v3 Home window (`1294×838`, dark titlebar + brand icon + sidebar logo + embedded React UI); live migration checkpointed and copied `%APPDATA%\com.akshattomar.speakmirror` to `%APPDATA%\com.akshattomar.greenroom` (preserving `models/`, creating `config/backup-v2/` + 7 v3 configs) and renamed the old folder to `com.akshattomar.speakmirror.migrated-2026-12-07`.

### Verification & Gate Evidence
- `npm run test`: 68/68 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 47/47 passed (22 unit + 25 integration, including `rename_audit`)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `uv run --group dev pytest tests` (in `asr/`): 4/4 passed; CI command (`uv run --no-project --with pytest==9.2.0 pytest tests` with `PYTHONPATH=.`): 4/4 passed
- `cargo llvm-cov`: `scoring/mod.rs` 100.00% (`211/211` lines), `metrics/mod.rs` 98.60% (`352/357` lines, 0 uncovered source lines)
- Static audits: 0 code comments across all source files, 0 missing docs in SPEC 24.2, 0 TODO/placeholder hits.
- **Manual items deferred**: clean Windows 11 user account install, GitHub social preview image upload (`assets/brand/greenroom-social-preview.png` — GitHub web UI only), and hardware/voice checks under Needs Akshat.

---

## v3 Phase E — Summary, Home, History, Progress, Settings, Gallery & Visual QA (**Pass**)

### Changes
- Extended `src-tauri/src/progress/mod.rs`, `src-tauri/src/commands/mod.rs`, and `src/api/` with v3 progress series (`repeats_false_starts_per_min`, v3-only `queen_pct`/`prince_pct`/`princess_pct`/`timekeeper_total`), `latest_focus_item_ids`, `topic_cycle`, `topics_done`/`topics_total`, `per_category` coverage, and `open_pack_folder`.
- Updated `src/components/ui/Toast.tsx` and `src/components/AppContext.tsx` to support an action button on toasts (`"Evaluator pack saved"` + **Open folder**).
- Rebuilt all 6 remaining v3 screens per SPEC 15.6:
  - `src/screens/HomeScreen.tsx`: 4 MetricTiles (Streak, Topics done `37/150` + Cycle 1, Last Timekeeper, Last um/uh per min), Yesterday's focus with target item chips, last 3 sessions.
  - `src/screens/SummaryScreen.tsx`: Strip 1 metrics + zero-word notice banner, Strip 2 Computed scores (4 bands + Timekeeper breakdown), Strip 3 Manual pillars (Queen/Prince/Princess % + 3 pass scores), Player + Transcript, pinned compact bottom bar with Tomorrow's focus + `ItemMultiSelect` (max 3) + **Save evaluator pack…** (primary) + legacy lock/notice.
  - `src/screens/HistoryScreen.tsx`: wrapping category filter pills, 11-column table (`#`, `Date`, `ID`, `Topic`, `Category`, `Length`, `um/uh`, `WPM`, `Timekeeper`, `Status` with faint `Legacy` sub-label, `Actions`).
  - `src/screens/ProgressScreen.tsx`: 3 MetricTiles, 7 Recharts charts (`um/uh`, candidate fillers raw, repeats + false starts, WPM with 130–160 band, long pauses, Timekeeper 0–5 v3-only, Manual pillars 3-line Queen/Prince/Princess with end-point text labels v3-only), and 10-category **Topic coverage** panel.
  - `src/screens/SettingsScreen.tsx`: Devices (+ framing guide default toggle), Practice (max topic skips 0–5 in SQLite, include marking scheme in evaluator pack), Recording, Transcription, Data (config upgrade notice + fallback notices + **Delete legacy sessions** confirmation dialog with exact count), About (version `3.0.0` + GitHub doc links).
  - `src/screens/GalleryScreen.tsx`: updated every primitive and added all new v3 primitives (`PillarHeader`, expanded `ChecklistRow` with Focus badge, pre/post `RedFlagList`, `NotesGroup`, `TechniqueCard`, `ItemMultiSelect`, `CoverageRow`, action `Toast`).
- Completed 2-pass Visual QA loop at `1280×800` and `1100×720` across all 9 screens + keyboard-only Pass 1 test on `/review/mock-session-4` at `1100×720`:
  - Pass 1 caught and fixed: cramped middle player/waveform column on `/review/mock-session-4` at `1100×720`, horizontal table overflow on `/history`, horizontal pill overflow on `/practice` and `/history`, `28×28` vs `32×32` logo on `/setup`, and legacy v2 ratings in mock session #3.
  - Pass 2 confirmed zero overflow and clean layout on every screen at both `1280×800` and `1100×720`.
  - Keyboard-only Pass 1 test verified: `ArrowDown`/`ArrowUp` row focus, `D` single-row details expand/collapse, `0`/`1`/`2` rating updates, `Alt+T` `[0:00] ` cursor insertion in `Queen notes`, `Alt+P` transport toggle inside textarea, and `Tab` + `Space` red-flag checkbox toggle.
  - Replaced all 18 screenshots in `docs/screenshots/` (`{home,practice,review,summary,history,progress,settings,setup,gallery}-{1280x800,1100x720}.png`).

### Verification & Gate Evidence
- `npm run test`: 68/68 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 47/47 passed (22 unit + 25 integration)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `uv run --group dev pytest tests` (in `asr/`): 4/4 passed (`greenroom_asr`)
- `cargo llvm-cov` (`metrics/` and `scoring/` unchanged from Phase D: `scoring/mod.rs` 100.00%, `metrics/mod.rs` 98.60% / 0 uncovered source lines)
- Static design audit: 0 raw hex colours in `src/` components/screens, 0 browser capture APIs in `src/`.

---

## v3 Phase D — Metrics, Computed Scores, Report v3 & Evaluator Pack (**Pass (pending manual)**)

### Changes
- Updated `src-tauri/src/metrics/mod.rs` to drop punctuation-only ignored tokens before every metric (including speaking duration and pauses), fixed `wpm_by_minute` bucket overlap so leading/trailing silence never lowers a bucket, and added `candidate_total`, `repeats_false_starts_per_min`, `pauses_over_3s`, and persisted `computed` scores.
- Created `src-tauri/src/scoring/mod.rs` with half-up rounding (`round_half_up_i32`, `round_half_up_1dp`), config-driven metric bands (`pace`, `um_uh`, `repeats_false_starts`, `long_pauses`), Timekeeper (`duration`/`intro`/`conclusion`/`total` out of 5), automatic red flags `RF-C4`/`RF-C5` using `d = floor(speaking_duration_s)`, zero-word no-speech handling (all four bands `null`, Timekeeper `0/5`, `RF-C4 = true`, `RF-C5 = false`), manual pillar % (`Queen` 16/32, `Prince` 16/32, `Princess` 10/20), and lowest-rated item selection.
- Rewrote `src-tauri/src/report/mod.rs` to match Report Template v3 (SPEC 11.1–11.3) with `evaluator_json` containing every key (`null` for missing values, `previous_focus` all-null when none), `NO_SPEECH_NOTICE` when 0 words are transcribed, legacy session rejection, and mixed-era trend queries (metrics include legacy; pillars & Timekeeper v3 only).
- Created `src-tauri/src/pack/mod.rs` and wired `save_evaluator_pack` Tauri command: probes `libmp3lame` once, formats `S{num:03}_{local_date}_{topic_id|custom}_*` filenames, caches `sessions/<id>/audio.mp3` (44.1 kHz mono 64 kbps), falls back to `_audio.m4a` (`-c:a copy`) if `libmp3lame` is absent, optionally bundles `MARKING_SCHEME.md`, remembers `last_pack_folder`, transitions session status to `exported`, and rejects legacy sessions.
- Wired `ComputedScores`, `ManualPillarPct`, `PackExportResult`, and `saveEvaluatorPack` into `src/api/` and automatic red flag display after reveal in `src/screens/ReviewScreen.tsx`.
- Added/updated test suites: `src-tauri/tests/fixtures/multiminute_rates.json`, `src-tauri/tests/metrics_fixtures.rs`, `src-tauri/tests/scoring_boundaries.rs`, `src-tauri/tests/report_snapshot.rs` (two `insta` v3 snapshots + zero-word test), and `src-tauri/tests/pack_export.rs` (filenames, real `ffmpeg` MP3 creation/caching/decode verification, `m4a` fallback, optional scheme copy, legacy rejection).

### Verification & Gate Evidence
- `npm run test`: 68/68 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 47/47 passed (22 unit + 25 integration)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `uv run --group dev pytest tests` (in `asr/`): 4/4 passed (`greenroom_asr`)
- `cargo llvm-cov --manifest-path src-tauri/Cargo.toml --show-missing-lines`:
  - `src-tauri/src/scoring/mod.rs`: **100.00%** lines (`211/211`), **100.00%** functions (`15/15`), 0 uncovered lines
  - `src-tauri/src/metrics/mod.rs`: **98.60%** lines (`352/357`, 5 derive macro lines), **100.00%** functions (`30/30`), 0 uncovered source lines
- **Manual item deferred**: exporting an evaluator pack from a real human spoken recording (automated test verified MP3 encoding, caching, `ffmpeg` decode playability, and JSON parsing from a synthetic `ffmpeg` MP4; human spoken take covered under Needs Akshat #1 and #4).

---

## v3 Phase C — Practice Flow and Review v3 (**Pass**)

### Changes
- Built and exported all new v3 UI components in `src/components/ui/` using design tokens only: `PillarHeader`, `RedFlagList`, `NotesGroup` (`Alt+T` cursor timestamp insert), `TechniqueCard` (collapsible with `K`, technique tooltips), `ItemMultiSelect` (searchable 42 items, max 3), `CoverageRow`; updated `SegmentedRating` to the positive scale (`0 Missing` tally, `1 Partly` amber, `2 Strong` done; keys `0`/`1`/`2`) and `ChecklistRow` with item ID, Focus badge, and expandable What-to-check + 0/2 anchor drawer.
- Updated `src/screens/PracticeScreen.tsx`: framing guide overlay (`G`, never recorded, default from Settings), persisted `offered_topic` surviving restarts, scrollable 10-category filter pills with empty-pool recovery, `Skip topic · N left` (`R`), custom topic with required category (`W`), `3:00` / `1:00 drill` research length, repeat session badge, live plan-line status + `TechniqueCard` (`K`) + Yesterday's focus & target items on Research, and full v3 metadata passed to `stop_recording` (cancelling before save never consumes the topic).
- Updated `src/screens/ReviewScreen.tsx` and `src/components/ShortcutsDialog.tsx`: pillar-grouped 42 items with single-row expand (`D` or click), Focus target badges, `RedFlagList` (with `Space` toggle and read-only automatic rows for `RF-C4`/`RF-C5`), `NotesGroup` (`Alt+T`), global `Alt+P` play/pause and `Alt+←`/`Alt+→` 5 s seek, `←`/`→` 5 s seek outside text boxes, pinned header/footer, read-only lock after Pass 3 reveal, and `Yes` / `Partly` / `No` / `Skipped` focus check.
- Added `src/lib/review-helpers.ts` and `src/tests/review-ui.test.ts` (positive rating colours, pillar grouping, timestamp insertion, skip button state, plan-line status, full 3-pass 42-item + red flags + pillar notes roundtrip & lock).

### Verification & Gate Evidence
- `npm run test`: 68/68 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 36/36 passed
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `uv run --group dev pytest tests` (in `asr/`): 4/4 passed

---

## v3 Phase B — Rename, Brand Logo, Configs, Topic Bank & Migration 2 (**Pass**)

### Changes
- Renamed GitHub repository `AkshatTm/SpeakMirror` → `AkshatTm/GreenRoom` via `gh`, updated `origin`, set repository description and 12 topics.
- Replaced all product/code/package/crate/identifier/installer/Python-package (`greenroom_asr`) references from SpeakMirror to Green Room; added `src-tauri/tests/rename_audit.rs` to guard against regressions.
- Generated full Tauri icon set (`src-tauri/icons/*`) directly from `assets/brand/greenroom-icon.svg` via `npx tauri icon assets/brand/greenroom-icon.svg`, added pinned `@resvg/resvg-js@2.6.2` and `scripts/render-brand-assets.mjs` to render `assets/brand/greenroom-social-preview.png` (1280×640), wired SVG asset into `index.html` favicon, sidebar (`24 px`), and Setup header (`32 px`), and documented brand rules in `docs/BRAND.md`.
  - **Small-size legibility check**: inspected rendered `16×16`, `32×32`, and `44×44` PNGs; green arch doorway and red tally dot stay crisp and clearly separated at all three sizes (the 28%-opacity floor spill is subtle at `16×16`, as expected).
- Added verbatim v3 configs (`config/thresholds.json`, `config/topics.json` 150-topic bank, `config/checklists.json` 42 items + 20 red flags, `config/techniques.json`, `config/scoring.json`) and implemented Section 16.1 SHA-256 config upgrade (`backup-v2/`, `.new.json`, `config_upgrade_notice`, validation fallback + `logs/app.log`).
- Added `src-tauri/src/migration.rs` (Win32 `GetDiskFreeSpaceExW` free-space check, `PRAGMA wal_checkpoint(TRUNCATE)`, byte-level progress, skips `asr-env/`, verifies session count, renames old folder to `com.akshattomar.speakmirror.migrated-<date>`, marks ASR setup required) and blocking migration overlay in `src/components/AppContext.tsx`. Boot order strictly enforces: data migration → open DB → migrations 1 & 2 → legacy topic_id backfill → config upgrade → encoder probe → job queue & ASR worker.
- Added `MIGRATION_2_SQL` (leaving `MIGRATION_1_SQL` untouched) with nullable `repeat_of_session_id` FK and legacy `topic_id` backfill, plus `src-tauri/src/topics/mod.rs` (cycles, injectable RNG draw, skip limits, persisted `offered_topic`, plan-line parser) and new Tauri commands (`get_rubric`, `get_topic_state`, `draw_topic`, `delete_legacy_sessions`, `get_migration_status`).
- Updated `src/api/mock.ts` with v3 mock data (finished v3 session, in-review session, legacy session, cycle 1 with 37/150 done).

### Verification & Gate Evidence
- `npm run test`: 62/62 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 36/36 passed (21 unit + 15 integration: `config_validation` 4/4 including verbatim `MARKING_SCHEME.md` drift check, `migration_and_config_upgrade` 4/4 including WAL fixture & real machine check, `topics_and_plan` 3/3, `rename_audit` 1/1, `metrics_fixtures` 1/1, `report_snapshot` 1/1, `review_rules` 1/1)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `uv run --group dev pytest tests` (in `asr/`): 4/4 passed (`greenroom_asr`)

---

## v3 Phase A — Fix v2 Release Blockers (**Pass**)

### Changes
- Updated `scripts/build-installer.ps1` to pass `--features tauri/custom-protocol` to `cargo build --release`.
- Removed `env!("CARGO_MANIFEST_DIR")` and repo-relative `../../binaries` fallbacks from `src-tauri/src/capture/devices.rs` (`resolve_sidecar_path` resolves strictly from the executable directory).
- Added `uv-cache` and `uv-python` to `DataDirs` in `src-tauri/src/config_files.rs`; every `uv` invocation in `src-tauri/src/asr/mod.rs` sets `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR`, and `UV_PYTHON_PREFERENCE=only-managed`. Once models are cached under `<data>\models\hub`, the worker always launches with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1` (and shuts down/restarts offline after Setup downloads).
- Extracted and tested Rust recording-cap logic (`should_trigger_cap`) in `src-tauri/src/capture/mod.rs` with clean stdin `take()` on cap; removed immediate UI auto-stop in `src/screens/PracticeScreen.tsx` while keeping a 15 s UI safety fallback if `recording://stopped` does not arrive.
- Removed `tauri-plugin-shell`, `@tauri-apps/plugin-shell`, `.plugin(tauri_plugin_shell::init())`, and `shell:allow-execute` capability. Pinned `tokio = "=1.54.1"` and `tempfile = "=3.27.0"`.
- Moved v3 `SPEC.md`, `docs/MARKING_SCHEME.md`, `docs/topics.md`, and `assets/brand/greenroom-icon.svg` into place.

### Verification & Gate Evidence
- `npm run test`: 66/66 passed (`vitest run`)
- `npm run typecheck`: clean (`tsc --noEmit`)
- `npm run lint`: clean (`eslint src`)
- `cargo test --manifest-path src-tauri/Cargo.toml`: 24/24 passed (21 unit + 3 integration, including `rust_cap_stops_real_ffmpeg_process_via_q`, `sidecar_candidates_stay_relative_to_exe_dir`, `uv_env_vars_stay_inside_data_dir`, `worker_env_vars_toggle_offline_flags_and_detect_cached_models`)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: clean
- `pytest tests` (in `asr/`): 4/4 passed
- **No-dev-server release smoke test**: built `target/release/speakmirror.exe` with `--features tauri/custom-protocol`; confirmed `PORT_1420_LISTENING=False`, `HAS_REPO_BINARIES_PATH=False`, `HAS_EMBEDDED_INDEX_HTML=True`; copied exe + sidecars to an isolated temp folder with `src-tauri/binaries` temporarily renamed away; launched exe and captured rendered Setup screen window (`1294x838`, `WEBVIEW_COUNT=1`).
- **uv containment proof**: recorded newest depth-2 mtimes in `%LOCALAPPDATA%\uv` (`2026-12-07T11:35:08.7714391Z (builds-v0)`) and `%APPDATA%\uv` (`2026-12-03T10:10:58.2093026Z (python)`), ran bundled `uv.exe sync` into a temp data dir with `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR`, and `UV_PYTHON_PREFERENCE=only-managed` (installed CPython 3.11.16 + `.venv`), and verified both global `uv` mtimes were unchanged.

---

## Needs Akshat (v3 Manual Checks)
1. **Clean Windows 11 user account**: download and install `GreenRoom_3.0.0_x64-setup.exe` on a fresh Windows 11 account (no repo, no dev server), complete first-run Setup, run one full session (Device check → Topic → Research → Speak → 3-pass Review → Focus check → Summary), click **Save evaluator pack…**, and verify the `.mp3` plays and the report JSON parses.
2. **5:00 take with visible clap on `I` and `C`**: record a full 5-minute speech, clap visibly while pressing `I` and `C`, and verify A/V playback sync and hotkey marks within ±200 ms.
3. **Mid-take camera disconnect**: unplug or disable the webcam during recording, confirm the disconnect banner appears, and confirm the partial take reaches Review.
4. **One real 5-minute transcription**: speak naturally with deliberate `um`/`uh` fillers and repeats over 5 minutes; confirm fillers and repeats appear verbatim in the transcript and metrics match manual counts.
5. **Upgrade test with existing v2 sessions**: if you have another machine or backup with SpeakMirror 2.0.0 installed and recorded v2 sessions, run `GreenRoom_3.0.0_x64-setup.exe`, confirm the optional SpeakMirror removal checkbox works, and confirm old v2 sessions open as `Legacy`. (On this dev machine, folder migration from `com.akshattomar.speakmirror` to `com.akshattomar.greenroom` with `.migrated-2026-12-07` rename was verified live.)
6. **Upload GitHub social preview image**: open `https://github.com/AkshatTm/GreenRoom/settings`, scroll to **Social preview**, click **Edit → Upload an image**, and upload `assets/brand/greenroom-social-preview.png` (1280×640).
7. **Disk space cleanup (optional)**: once v3 Setup completes, you can delete old `%LOCALAPPDATA%\uv`, `%APPDATA%\uv`, and `%APPDATA%\com.akshattomar.speakmirror.migrated-2026-12-07` by hand to free several GB.

---

## v2 History (Archived — pre-v3)

## Step 0 — Toolchain, Skills & Repo Setup

### Toolchain Versions
- `rustc`: `1.98.1 (48a229cea 2026-09-01)`
- `cargo`: `1.98.1 (797e8a9bc 2026-08-05)`
- `node`: `v24.13.0`
- `npm`: `11.6.2`
- `git`: `2.56.1.windows.2`
- `gh`: `2.101.0 (2026-09-15)` (authenticated as `AkshatTm`)
- `uv`: `0.12.7 (61291a8ca 2026-08-27 x86_64-pc-windows-msvc)`
- `nvidia-smi`: `NVIDIA GeForce RTX 2050`, driver `617.14`, `4096 MiB`

### Skills Audit (`.agents/skills/`, gitignored)
**Kept (4):**
- `frontend-design` (`anthropics/skills`) — honors pinned design briefs; used for UI tasks and Phase 6.
- `impeccable` (`pbakaus/impeccable`) — honors pinned aesthetics; used for UI tasks and Phase 6.
- `humanizer` (`blader/humanizer`) — used only for README and UI copy.
- `stop-slop` (`hardikpandya/stop-slop`) — used only for README and UI copy.

**Dropped after reading `SKILL.md`:**
- `ponytail` (and sub-skills `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`, `ponytail-review`) — instructs adding code comments (`shortcut: ...`) which conflicts with SPEC.md's zero-comments rule, and alters response format.
- `design-taste-frontend` (Taste) — attaches a Stop hook (`gate.mjs`) and mandates marketing-page aesthetics (hero entrance animations, hover lifts, shaders) conflicting with SPEC.md Section 15.
- `grill-me` — asks interactive interview questions (conflicts with overnight mode).
- `teach` — asks questions and creates teaching workspace files (`MISSION.md`, `lessons/`).
- `handoff` — manual session handoff workflow superseded by `docs/PROGRESS.md`.
- `agent-reach` — external social-media scraper CLI requiring extra install/login; irrelevant to local-only app.

**Skipped (not installed):**
- `superpowers`, `caveman` — excluded by user prompt.
- `uiux-designer-914f95c8`, `emil-design-eng`, `banana-claude` — behind `antigravityskills.com` sign-in/paywall with no verified public GitHub skill repo.

---

## Needs Manual Check
*(Populated as hardware-dependent gates are reached.)*

---

## Phase 1 — Skeleton and Data

### Gate Checklist
- [x] Tauri 2 + Vite React 19 + TypeScript (strict) + Tailwind CSS 4 + `@fontsource-variable/inter` (`opsz.css`) + `src/design/tokens.css` wired
- [x] Layout shell (216 px sidebar, left-aligned 1120 px content area, focus-mode hiding) and all 9 routes (`/`, `/practice`, `/review/:id`, `/summary/:id`, `/history`, `/progress`, `/settings`, `/setup`, `/gallery`)
- [x] `src/api/` typed adapter with Tauri and mock (`npm run dev:mock`) implementations; verified HTTP 200 on `localhost:1420`
- [x] `rusqlite` (`bundled`) + `rusqlite_migration` schema for `sessions`, `reviews`, `jobs`, `metrics`, `settings`; config defaults copied to `%APPDATA%\com.akshattomar.speakmirror\config\` on first run
- [x] Pure TS modules (`config`, `timer`, `marks`, `scoring`, `review-flow`, `topics`, `format`, `transcript-decorate`) ported without importing `legacy/`
- [x] Vitest: 66/66 passed (`npm run test`)
- [x] Rust unit tests: 4/4 passed (`cargo test`)
- [x] Python ASR protocol tests: 4/4 passed (`pytest asr/tests`, `asr/uv.lock` pinned)
- [x] `tsc --noEmit`: clean (note: pinned `typescript@6.0.3` for `typescript-eslint@8.74.0` peer compatibility)
- [x] `eslint .`: clean (0 errors, 0 warnings)
- [x] `cargo clippy --all-targets -- -D warnings`: clean
- [x] Zero browser capture APIs and zero code comments verified across `src/`, `src-tauri/src/`, and `asr/`

### How to Run
- Browser mock mode: `npm run dev:mock`
- Desktop dev mode: `powershell -ExecutionPolicy Bypass -File scripts/fetch-sidecars.ps1` then `npm run tauri dev`

---

## Phase 2 — Native Capture and Session Flow

### Gate Checklist
- [x] DirectShow device discovery (`ffmpeg -list_devices true -f dshow -i dummy`) verified on target hardware (`Integrated Camera`, `Microphone Array (Realtek(R) Audio)`, `Headset (realme Buds Air8)`)
- [x] Startup encoder probe verified on RTX 2050 (`h264_nvenc` succeeds; `libx264` fallback wired)
- [x] Preview mode: single-owner `CaptureManager`, MJPEG SOI/EOI splitter across chunk boundaries (unit tested), binary Tauri v2 `Channel` to `<canvas>`, horizontally mirrored in UI only
- [x] `cpal` WASAPI shared-mode mic level meter (~20 Hz RMS -> dBFS) with case-insensitive device matching and default-mic fallback notice
- [x] Recording mode: dual-output ffmpeg (`recording.mp4` fragmented MP4 with `-g 30 -frag_duration 1000000 -movflags +frag_keyframe+empty_moov+default_base_moof` + live MJPEG preview), `-audio_buffer_size 50`, `-progress pipe:2` (`t0` on first `out_time_us > 0`), graceful stop via `"q\n"` (10 s timeout), 10:00 cap + 9:00 warning, disconnect detection
- [x] Real hardware capture test passed: 7 s webcam+mic NVENC recording produced 2.1 MB MP4 + 571 KB MJPEG + 183 KB 16 kHz mono WAV; mid-take hard-kill test produced 1.57 MB playable fragmented MP4 (`decodeExit=0`)
- [x] Hotkey marks (`I`/`C`) computed from `out_time_us + offset` with `marks_invalid` validation (unit tested)
- [x] Post-stop saving pipeline (duration probe, 16 kHz mono WAV extraction, 2,000-pair waveform `peaks.json`, DB insert with `previous_focus` carry-over, job enqueue)
- [x] Zero browser capture APIs (`getUserMedia`, `MediaRecorder`, `enumerateDevices`) anywhere in `src/`
- [x] Rust tests: 12/12 passed; `cargo clippy --all-targets -- -D warnings`: clean

### Needs Manual Check (Phase 2)
- Record a full 5:00 take on the laptop, clap visibly while pressing `I` and `C`, and verify A/V sync and mark accuracy within ±200 ms.
- Unplug/disable the webcam mid-take to verify the disconnect banner and partial take continuation to Review.

---

## Phase 3 — Review

### Gate Checklist
- [x] Review player using Tauri asset protocol (`convertFileSrc`, scoped strictly to `$APPDATA/sessions/**`)
- [x] Audio-only pass hides video and renders 2,000-peak `WaveformCanvas` with playhead and click-to-seek; Video-only pass mutes `<video>`; Both pass plays normally
- [x] Playback speeds (`0.75×`, `1×`, `1.25×`), seek slider, keyboard shortcuts (`Space`, `←`/`→` 5 s, `↑`/`↓` checklist row, `0`/`1`/`2` rate)
- [x] Stepper rail with locked/current/done states, strictly ordered passes, completeness validation with `"Rate this"` inline error, read-only lock after Pass 3 reveal
- [x] Focus check saves `yes` / `no` / `skipped` (when no previous focus) and advances session status cleanly
- [x] History screen with human status labels, Open folder, and Delete to Windows Recycle Bin (`trash` crate) with confirmation dialog
- [x] Section 22 items 1, 3, 6, 7, 8, 11, 12 verified and covered by `src-tauri/tests/review_rules.rs`
- [x] Vitest 66/66, Rust 13/13, ESLint, `tsc --noEmit`, `cargo clippy -D warnings` all green

---

## Phase 4 — Transcription and Metrics

### Gate Checklist
- [x] Python ASR worker (`asr/`) pinned with `asr/uv.lock` (`crisperwhisper[transformers]==2.1.0`, `torch==2.9.1+cu128`, Python 3.11)
- [x] Worker JSON-lines stdin/stdout protocol (`ping`, `load`, `transcribe`, `shutdown`, `pong`, `progress`, `result`, `error`) with OOM fallback (`requested -> medium CUDA -> CPU float32`); 4/4 `pytest` tests passing
- [x] Rust `AsrManager` supervisor (warm background worker, `HF_HOME` in `%APPDATA%\...\models`, `logs/asr.log` telemetry, `asr_setup`, `asr_self_test`, `asr_status`)
- [x] Persistent FIFO `JobQueue` (`queued -> transcribing -> computing -> done|error`), automatic resume on restart, ETA estimation from last 5 RTFs, `job://update` events, `retry_processing`
- [x] Rust deterministic metrics engine (`src-tauri/src/metrics/mod.rs`) covering all 18 Section 8.2 metrics and Section 8.3 segmentation
- [x] Fixture suite (`src-tauri/tests/metrics_fixtures.rs`: `empty`, `single_word`, `fillers_and_repeats`, `invalid_marks`): all passing
- [x] Summary screen with metric tiles, skeleton loading shapes (no shimmer), synced clickable transcript with distinct highlight shapes + legend, results strictly locked (`code: "locked"`) until Pass 3 is saved
- [x] Real RTX 2050 CUDA `pong` + `selftest.wav` verification PASSED:
  - `pong`: `{"device": "cuda", "gpu": "NVIDIA GeForce RTX 2050", "model_loaded": true, "model": "turbo"}`
  - `transcribe` (`selftest.wav`, `crisperwhisper[transformers]==2.1.0` without `align` extra): returned `"So [UM] today I want to test the the SpeechMirror microphone and transcription system."` with 14 word-level timestamps on `cuda` (`float16`), preserving both `[UM]` and repeated `"the the"`.
  - Added `HF_HUB_DISABLE_XET=1` in `asr/speakmirror_asr/worker.py` after diagnosing an `hf-xet` stall behind local proxies.

---

## Phase 5 — Report and Progress

### Gate Checklist
- [x] Rust report generator (`src-tauri/src/report/mod.rs`) matching SPEC.md Section 11 verbatim (`n/a` for empties, `m:ss` durations, sorted candidate fillers, up to 7 processed sessions trend joined by ` → `)
- [x] `insta` snapshot test (`src-tauri/tests/report_snapshot.rs`) passing and verified with zero `{{` placeholders
- [x] `build_report` (writes `sessions/<id>/report.md`), `save_report_as` (native Windows save dialog), `copy_report` (UTF-8 Windows clipboard), `open_session_folder`, and `exported` status transition
- [x] Progress engine (`src-tauri/src/progress/mod.rs`) with local-date streak calculation (tested across month boundaries, duplicates, and gaps) and weekly session counter
- [x] Progress screen with 5 Recharts small-multiple line charts (`1.5 px --cue`, dots on hover only, `130–160 WPM` comfortable band, `< 2` sessions empty state)
- [x] Home screen with 3 MetricTiles, Yesterday's focus panel, last 3 sessions, and tomorrow's focus carry-over wired end-to-end
- [x] Rust 19/19 tests, Vitest 66/66, `pytest` 4/4, `tsc --noEmit`, `eslint src`, `cargo clippy --all-targets -- -D warnings`: all green

---

## Phase 6 — Design Pass, Visual QA, Installer & Release

### Gate Checklist
- [x] All 16 Section 15.5 UI primitives built in `src/components/ui/` and showcased across states on `/gallery`
- [x] Exact `src/design/tokens.css`, Tailwind 4 `@theme` disabling default Tailwind color palettes, Inter Variable (`@fontsource-variable/inter/opsz.css`), tabular numbers, sentence case, left-aligned content
- [x] Zero raw hex values in components/screens, zero shadows, zero decorative gradients, zero ALL-CAPS labels, zero monospace, zero code comments
- [x] Accessibility floor: visible `--focus-ring`, `?` Keyboard shortcuts dialog, non-color highlight shapes (`bg-hl-sound`, dotted amber underline, violet outline, pause chip), `prefers-reduced-motion` support
- [x] Visual QA loop (Section 15.11) completed across 3 passes on all 9 screens at `1280×800` and `1100×720` (18 screenshots saved in `docs/screenshots/`):
  - Pass 1 caught & fixed: unlayered `button { color: inherit }` overriding primary/danger/ghost text colors, `bg-transparent` overriding `bg-hl-sound` on `[UM]` tokens, Recharts default entrance animation hiding lines on initial render + fractional Y-axis ticks on `Long pauses`, mirrored text inside mock camera canvas, `History` table overflow at `1100×720`, and `Review` 3-column width balance at `1100×720`.
  - Pass 2 & Pass 3 verified every fix across both viewports with zero clipping and crisp contrast.
- [x] `README.md` written with prerequisites, `scripts/fetch-sidecars.ps1`, mock/dev/release build steps, and data folder documentation
- [x] NSIS per-user installer built with bundled `ffmpeg` and `uv` sidecars via `scripts/build-installer.ps1` (`src-tauri/installer.nsi` + official NSIS 3.13 without `nsis_tauri_utils.dll` to avoid a Windows Defender false positive on the Tauri NSIS plugin):
  - `dist/release/SpeakMirror_2.0.0_x64-setup.exe` (`46,138,088` bytes, compressed from `169.1 MB`)
  - SHA-256: `60259dfbfd1faf125a0f28f387e5e458b4882018a9d1debade2419c8c8da1157`
  - `dist/release/SHA256SUMS.txt` generated alongside
- [x] Tagged `v2.0.0` and published GitHub Release: https://github.com/AkshatTm/SpeakMirror/releases/tag/v2.0.0 (`SpeakMirror_2.0.0_x64-setup.exe` + `SHA256SUMS.txt`)

---

## Consolidated "Needs Manual Check" List
1. **5:00 live recording & clap A/V sync test (Phase 2/4)**: Record a full 5:00 speech on the laptop, clap visibly while pressing `I` and `C`, confirm A/V playback sync, confirm marks land within ±200 ms of the clap, and verify verbatim transcription on a full 5-minute take.
2. **Mid-take camera disconnect (Phase 2)**: Unplug or disable the webcam mid-recording to confirm the disconnect notice appears and the partial take proceeds smoothly to Review.
3. **Clean Windows 11 user account install (Phase 6)**: Install `SpeakMirror_2.0.0_x64-setup.exe` on a clean Windows 11 user account, complete the first-run Setup screen, and run one full end-to-end session (Device check → Topic → Research → Speak → 3-pass Review → Focus check → Summary → Export).
4. **Replace `selftest.wav` (optional)**: `src-tauri/resources/selftest.wav` is currently a Windows SAPI clip; replace with your own voice clip anytime if desired.
