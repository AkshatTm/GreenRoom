System architecture, capture sequence, processing state machine, module map, threading, IPC, and security model for Green Room.

# Architecture

## System diagram

```mermaid
flowchart LR
    UI["React 19 + TypeScript UI (WebView2)"]
    Core["Rust Core (Tauri 2)"]
    DB[("SQLite (greenroom.db)")]
    FS[("App Data (%APPDATA%\\com.akshattomar.greenroom)")]
    FF["ffmpeg.exe (DirectShow + NVENC/x264 + MP3)"]
    CPAL["cpal (WASAPI mic meter)"]
    UV["uv.exe (setup only)"]
    PY["Python Worker (greenroom_asr + CrisperWhisper)"]

    UI <-->|"Tauri invoke / events / Channels"| Core
    Core <--> DB
    Core <--> FS
    Core <-->|"stdin q / stdout MJPEG / stderr progress"| FF
    Core <--> CPAL
    Core -->|"setup uv sync"| UV
    Core <-->|"JSON lines stdin/stdout"| PY
    PY -->|"read audio.wav / models"| FS
```

## Capture sequence

Only one FFmpeg process owns the camera at any time. Preview stops cleanly before recording starts, and recording tees a live MJPEG preview stream alongside the crash-safe fragmented MP4 file.

```mermaid
sequenceDiagram
    participant UI as React UI
    participant Rust as CaptureManager (Rust)
    participant FF as ffmpeg.exe
    participant Mic as cpal WASAPI

    UI->>Rust: start_preview(Channel) + start_mic_meter(Channel)
    Rust->>FF: dshow video -> MJPEG stdout
    Rust->>Mic: open WASAPI input stream
    loop Preview & Research
        FF-->>Rust: MJPEG frames (SOI/EOI split)
        Rust-->>UI: binary JPEG bytes (Channel)
        Mic-->>UI: dBFS samples (~20 Hz)
    end
    UI->>Rust: stop_preview + stop_mic_meter (Count-in)
    Rust->>FF: stop preview child
    UI->>Rust: start_recording(Channel)
    Rust->>FF: dshow video+audio -> fragmented MP4 + MJPEG + progress pipe:2
    FF-->>Rust: first out_time_us > 0 (t0)
    Rust-->>UI: recording://started
    UI->>Rust: mark_hotkey("intro" | "conclusion")
    alt User stops or Rust recording cap triggers
        Rust->>FF: write "q\n" to stdin (10 s graceful wait)
        Rust-->>UI: recording://stopped (reason: user | cap | disconnected)
    end
    UI->>Rust: stop_recording(input, onStage Channel)
    Rust->>FF: probe duration + extract 16 kHz mono audio.wav
    Rust->>Rust: compute 2,000 waveform peaks -> peaks.json
    Rust->>Rust: insert session row + enqueue ASR job
    Rust-->>UI: session_id -> navigate to Review
```

## Processing state machine

Jobs persist in SQLite (`jobs` table) and run strictly one at a time, FIFO. Restarting the app resets any interrupted `transcribing` or `computing` job back to `queued`.

```mermaid
stateDiagram-v2
    [*] --> queued: session saved / retry clicked / restart recovery
    queued --> transcribing: JobQueue pops next FIFO job
    transcribing --> computing: ASR worker returns word timestamps
    computing --> done: metrics + computed scores saved
    transcribing --> error: worker error / model missing / bad audio
    computing --> error: unexpected storage error
    error --> queued: user clicks Retry
    done --> [*]
```

## Module map

### Sync

`src/lib/cloud/sync.ts` compares each session with what was last seen on both sides, through `syncExport`, `syncImport` and `deleteSession` on `GreenRoomApi`, and `src-tauri/src/sync/` implements the desktop side. See [ACCOUNTS.md](ACCOUNTS.md).

### Frontend (`src/`)
- `src/api/`: typed `GreenRoomApi` interface (`types.ts`), Tauri IPC adapter (`tauri.ts`), browser adapter (`web.ts`, `VITE_API=web`), and sample-data adapter (`mock.ts`, `VITE_API=mock`).
- `src/components/ui/`: design-system primitives built strictly on CSS design tokens (`Button`, `Kbd`, `SegmentedRating`, `ChecklistRow`, `PillarHeader`, `RedFlagList`, `NotesGroup`, `TechniqueCard`, `ItemMultiSelect`, `CoverageRow`, `Panel`, `Stage`, `TimerDisplay`, `TimeBar`, `LevelMeter`, `StepperRail`, `StatusChip`, `MetricTile`, `TranscriptLine`, `Toast`, `Dialog`, `EmptyState`).
- `src/components/`: `AppContext.tsx` (rubric, toast, streak, shortcuts dialog, blocking migration overlay), `LayoutShell.tsx` (sidebar, or bottom tabs on phones; focus mode), `scene/StageDoor.tsx` (Three.js door, loaded on demand), `ShortcutsDialog.tsx`, `review/WaveformCanvas.tsx`.
- `src/lib/`: pure TypeScript helpers (`config.ts`, `scoring.ts`, `review-flow.ts`, `review-helpers.ts`, `timer.ts`, `marks.ts`, `topics.ts`, `transcript-decorate.ts`, `format.ts`).
- `src/screens/`: all 9 routes plus the website's `LandingScreen` (`HomeScreen`, `PracticeScreen`, `ReviewScreen`, `SummaryScreen`, `HistoryScreen`, `ProgressScreen`, `SettingsScreen`, `SetupScreen`, `GalleryScreen`).
- `src/design/tokens.css`: exact CSS custom properties and Tailwind 4 `@theme` bindings.

### Rust core (`src-tauri/src/`)
- `lib.rs`: startup orchestration (v2-to-v3 data migration → SQLite open & migrations 1–2 → legacy topic backfill → SHA-256 config upgrade → encoder probe → background job queue & warm ASR worker → Tauri builder).
- `commands/mod.rs`: every `#[tauri::command]` handler and IPC payload struct.
- `capture/`: `mod.rs` (`CaptureManager` & Rust cap enforcement), `devices.rs` (DirectShow discovery, NVENC probe, exe-dir sidecar resolution), `mjpeg.rs` (streaming SOI/EOI frame parser), `marks.rs` (`out_time_us` hotkey mark tracker), `mic_meter.rs` (`cpal` WASAPI RMS meter), `postprocess.rs` (duration probe, WAV extraction, 2,000-pair peaks).
- `asr/mod.rs`: `AsrManager` supervisor, `uv` containment env vars, offline Hugging Face flags, setup stream, self-test, JSON-lines worker I/O.
- `jobs/mod.rs`: persistent FIFO `JobQueue`, ETA estimation from last 5 RTFs, `SessionResults` assembly.
- `metrics/mod.rs`: deterministic speech metrics (word normalization, punctuation ignoring, WPM overall & per-minute overlap, fillers, repeats, false starts, pauses, sections).
- `scoring/mod.rs`: config-driven metric bands (0–4), Timekeeper (0–5), auto red flags (`RF-C4`/`RF-C5`), manual pillar %, lowest-rated items.
- `topics/mod.rs`: topic bank cycle engine, injectable RNG draw, skip limits, persisted offered topic, plan-line parser.
- `report/mod.rs`: Report Template v3 renderer, `evaluator_json` builder, Windows UTF-8 clipboard helper.
- `pack/mod.rs`: evaluator pack writer, cached `libmp3lame` probe, MP3 encode + M4A fallback, optional `MARKING_SCHEME.md` copy.
- `progress/mod.rs`: local-date streak, weekly count, v3-aware trend series, category coverage.
- `db/mod.rs`: SQLite connection, `MIGRATION_1_SQL`, `MIGRATION_2_SQL`, CRUD & review lock enforcement.
- `config_files.rs`: bundled config defaults, SHA-256 config upgrade (`backup-v2/`, `.new.json`), schema validation & fallback logging.
- `migration.rs`: Win32 disk-space check, WAL checkpoint, copy-never-delete v2-to-v3 data folder migration with progress events (see [ADR 0005](adr/0005-rename-to-green-room.md)).
- `settings/mod.rs`: typed SQLite key-value settings store.
- `error.rs`: structured `AppError { code, message }`.

### Python ASR worker (`asr/`)
- `asr/greenroom_asr/protocol.py`: JSON-lines request/response parsing and validation.
- `asr/greenroom_asr/worker.py`: CrisperWhisper `transformers` backend, CUDA/CPU OOM fallback, warm stdin/stdout loop.

## Threading and IPC model

- **Main UI thread**: WebView2 rendering only; all blocking I/O, FFmpeg capture, SQLite work, and ASR inference run on Tokio blocking threads or dedicated `std::thread` readers.
- **IPC patterns**:
  - `invoke(...)` commands return `Result<T, AppError>`.
  - `tauri::ipc::Channel` streams high-frequency binary JPEG frames, ~20 Hz mic levels, post-stop saving stages, and setup progress.
  - Global Tauri events (`migration://progress`, `job://update`, `recording://started`, `recording://stopped`, `asr://status`) broadcast asynchronous state transitions.

## Security model

- **CSP**: `default-src 'self'` blocks remote scripts, stylesheets, images, and network fetches inside WebView2.
- **Asset protocol scope**: `assetProtocol.scope` permits only `$APPDATA/sessions/**` and `$APPDATA/sessions/*/*`.
- **Capabilities (`src-tauri/capabilities/default.json`)**: grants only `core:default`, `dialog:default`, and `opener:default`. `tauri-plugin-shell` is removed.
- **No build-machine paths**: release binaries resolve sidecars exclusively next to `GreenRoom.exe`, never via `CARGO_MANIFEST_DIR`.
