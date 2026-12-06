# SpeakMirror v2 — Progress Log

## Current State
- **Active Phase**: All 6 phases complete — Release `v2.0.0` published
- **Release URL**: https://github.com/AkshatTm/SpeakMirror/releases/tag/v2.0.0

---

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
