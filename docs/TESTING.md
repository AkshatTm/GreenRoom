All automated test suites, commands, coverage measurements, snapshot workflow, and manual hardware verification scripts for Green Room.

# Testing guide

## Automated test suites

Run the full check suite locally before every commit:

```powershell
npm run test
npm run typecheck
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
Push-Location asr; uv run --group dev pytest tests; Pop-Location
```

### Current verified counts (v3.0.0)

| Suite | Command | Count | What it covers |
|---|---|---|---|
| Frontend unit & UI logic | `npm run test` (`vitest run`) | 100 tests (12 files) | Config validation, positive rating scale & colours, pillar grouping, timer/cap states, hotkey marks, transcript decoration, review flow & 3-pass 42-item roundtrip, plan-line status, skip limits, browser capture and storage, sync |
| TypeScript strict check | `npm run typecheck` (`tsc --noEmit`) | 0 errors | Full frontend type safety |
| ESLint | `npm run lint` (`eslint src`) | 0 errors, 0 warnings | React hooks and TS lint rules |
| Rust unit tests | `cargo test --manifest-path src-tauri/Cargo.toml` | 41 tests | MJPEG framing, FFmpeg dshow parsing, sidecar exe-dir isolation, hotkey marks, Rust cap trigger + real FFmpeg `q` stop, postprocess peaks, `uv` containment & HF offline env vars, metrics normalization/segments, DB migrations/locks/focus carry-over, streak & weekly counts |
| Rust integration tests | `cargo test --manifest-path src-tauri/Cargo.toml` | 36 tests (11 files) | Verbatim `MARKING_SCHEME.md` drift checks (`config_validation`), 5 metrics fixtures (`metrics_fixtures`), boundary & 42-item pillar tests (`scoring_boundaries`), 2 `insta` Report v3 snapshots + zero-word test (`report_snapshot`), real FFmpeg MP3 pack export & M4A fallback (`pack_export`), v2→v3 DB & folder WAL migration + SHA-256 config upgrade (`migration_and_config_upgrade`), topic cycles/skips/plan parser (`topics_and_plan`), review lock & focus rules (`review_rules`), repository rename audit (`rename_audit`), sync (`sync`), settings patch (`settings_patch`) |
| Rust Clippy | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | 0 warnings | All targets strict lint |
| Python ASR protocol | `Push-Location asr; uv run --group dev pytest tests; Pop-Location` | 4 tests | JSON-lines request/response schema and error handling |

## Line coverage (`cargo llvm-cov`)

Measure Rust coverage for `metrics/` and `scoring/`:

```powershell
cargo llvm-cov --manifest-path src-tauri/Cargo.toml --show-missing-lines
```

Recorded v3.0.0 numbers:
Coverage figures were measured on version 3.0.0 and have not been rerun for 4.1.0.

- `src-tauri/src/scoring/mod.rs`: **100.00%** lines (`211/211`), **100.00%** functions (`15/15`), `0` uncovered lines.
- `src-tauri/src/metrics/mod.rs`: **98.60%** lines (`352/357`; 5 LLVM derive macro lines), **100.00%** functions (`30/30`), `0` uncovered source lines.

## Updating `insta` report snapshots

Report v3 snapshots live in `src-tauri/tests/snapshots/`. Only update snapshots when the report format intentionally changes:

```powershell
$env:INSTA_UPDATE='always'
cargo test --manifest-path src-tauri/Cargo.toml --test report_snapshot
Remove-Item Env:INSTA_UPDATE
git diff src-tauri/tests/snapshots/
```

Review the entire diff line by line before committing.

## Manual test scripts (hardware & clean account)

These checks require a real webcam, microphone, human voice, or a second Windows 11 user account and are tracked under **Needs Akshat** in [docs/PROGRESS.md](PROGRESS.md):

1. **Clean Windows 11 user account**: install `GreenRoom_4.1.0_x64-setup.exe`, verify UI opens with no dev server running, complete Setup (Python env + CrisperWhisper download + self-test), run one full session (Device check → Topic → Research → Speak → 3-pass Review → Focus check → Summary), click **Save evaluator pack…**, confirm the `.mp3` plays and the report JSON parses.
2. **5:00 clap A/V sync & hotkey marks**: record a full 5:00 take, clap visibly while pressing `I` (at ~0:40) and `C` (at ~4:20); play back in Review and Summary and confirm audio/video remain in sync and marks land within ±200 ms of each clap.
3. **Mid-take camera disconnect**: start recording, unplug or disable the webcam mid-take, confirm the disconnect banner appears and the partial recording proceeds cleanly to Review.
4. **Full 5:00 verbatim transcription**: speak naturally with deliberate `um`/`uh` fillers and a repeated word over 5 minutes; confirm fillers and repeats appear verbatim in the transcript and metrics match manual counts.
5. **Upgrade over v2 install**: on a machine with v2.0.0 installed and existing sessions, run `GreenRoom_4.1.0_x64-setup.exe`, confirm the optional old-app removal prompt appears, launch Green Room, confirm migration copies sessions into `%APPDATA%\com.akshattomar.greenroom`, renames the old v2 data folder with `.migrated-<date>`, and displays old sessions as `Legacy`.
