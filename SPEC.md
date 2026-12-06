# SpeakMirror — Project Spec v2 (Windows Desktop App)

> Owner: Akshat Tomar
> Builder: Google Antigravity with Gemini Neon. Claude Code makes final changes afterwards.
> Platform: **Windows 11 x64 only** (Windows 10 22H2 x64 should work but is not a target).
> This file is the single source of truth. The kickstart prompt is in `ANTIGRAVITY_KICKSTART.md`.
> v2 replaces the v1 web app (Next.js in the browser). Section 22 lists what went wrong in v1 so it is not repeated.

---

## 0. How to Use This File

1. Put this file in the project root as `SPEC.md`.
2. Move the v1 code (`web/`, root `package.json`, `package-lock.json`) into `legacy/` for reference. Keep `config/`.
3. Open the folder in Antigravity, select Gemini Neon, paste the kickstart prompt.
4. The builder plans once, waits for approval, then builds Phase 1 → Phase 6 in order. Each phase ends at its gate (Section 18).

---

## 1. Overview

### 1.1 Problem
- I need to get better at speaking for group discussions (GDs), interviews and presentations.
- Practising alone gives no feedback. Normal transcription tools hide my mistakes because they clean up fillers and stutters.
- Browser webcam access was a hassle. I want a native desktop app that opens the camera and mic directly.

### 1.2 Solution
A **local-only Windows desktop app** that:
1. Gives me a random topic, 3 minutes to research, then 5 minutes to speak.
2. Records me with the webcam and mic **natively** (no browser APIs).
3. Makes me review the recording in **3 passes** (Vinh Giang method): 🎧 audio only, 🎥 video only, 🎬 both.
4. Has me rate red flags on a checklist during each pass.
5. Transcribes my speech **exactly as spoken** (fillers, stutters, repeats, false starts) with **CrisperWhisper** on my NVIDIA GPU.
6. Calculates objective metrics in plain Rust code (no AI).
7. Exports one **Markdown report** per session.
8. Shows progress over time.

I upload the report to a Claude chat, where Claude is my daily coach. **The app calls no LLM API.**

### 1.3 Core design principles
- **Measured** things (counts, timings, WPM) are computed by deterministic code and are always reproducible.
- **Judged** things (body language, impression) come from my own self-review.
- **Coaching** happens outside the app, in Claude chat, using the exported report.
- **Correctness first, look second.** Every flow must work exactly as specified before visual polish. But the visual system in Section 15 is not optional; it is built in Phase 6 and its foundations (tokens, font) are used from Phase 1.

---

## 2. Scope

### 2.1 In scope
- Native camera + mic capture with device selection and a pre-flight check
- Topic picker with timers and a count-in
- 3-pass playback with checklists
- Verbatim transcription (CrisperWhisper, CUDA)
- Metrics engine (Rust)
- Markdown report export
- History, progress charts, streak, focus carry-over
- First-run setup (ASR environment + model download)
- Windows installer (NSIS)

### 2.2 Out of scope
- Any LLM API call
- macOS, Linux, mobile
- Login, accounts, cloud, sync, telemetry
- Browser capture APIs (`getUserMedia`, `MediaRecorder`) — **forbidden**
- AI video analysis (posture, eye contact)
- Interview mode, GD simulator (Section 21)
- Docker
- Auto-update

---

## 3. User Flow

```
[First launch] → Setup screen (Section 7.5) → Home

[Home] → [Practice]
   → Device check: camera preview + mic level meter (pass/fail)
   → Topic: random / new topic / write my own
   → Research 3:00 (camera preview on, NOT recording, notes box)
   → Count-in 3·2·1 (recording starts at the end of it)
   → Speak 5:00 (recording ON)
        • I = intro ended   • C = conclusion started   • Space or Esc = stop
        • Overtime allowed and tracked; hard cap 10:00
   → Saving (finalise file, extract wav + waveform)  ~2–5 s
   → Processing starts in background (transcribe → metrics)
   → Pass 1 🎧 Audio only  → checklist A + notes
   → Pass 2 🎥 Video only  → checklist B + notes
   → Pass 3 🎬 Both        → checklist C + notes
   → Focus check (yesterday's focus: did I work on it?) — always saved, even if there was no focus
   → Summary (metrics + transcript + export + tomorrow's focus)
[History] → list → open any session (summary)
[Progress] → charts + streak
[Settings] → devices, video quality, ASR model, data folder
```

**Rules**
- Passes are strictly ordered. Pass N+1 unlocks only after Pass N is saved.
- Transcript and metrics are **hidden until Pass 3 is saved**.
- Once Pass 3 is saved and the transcript is revealed, **Passes 1–3 become read-only**.
- The focus check always writes a row state (`focus_done` = `yes` / `no` / `skipped` when there was no previous focus) so the review is marked complete.

---

## 4. Architecture

```
┌──────────────────────── SpeakMirror.exe (Tauri 2) ─────────────────────────┐
│                                                                             │
│  UI: React + TypeScript + Vite in WebView2                                  │
│   • screens, timers, hotkeys, checklists, transcript, charts                │
│   • NO capture APIs. Shows camera frames received from Rust.                │
│   • Talks to Rust ONLY through src/api/ (one adapter, typed)                │
│        │ invoke(commands)            ▲ events + binary Channel (frames)     │
│        ▼                             │                                      │
│  Rust core (src-tauri)                                                      │
│   • capture: spawns ffmpeg (dshow) for preview + recording                  │
│   • mic meter: cpal (WASAPI shared mode)                                    │
│   • db: rusqlite (bundled SQLite) + migrations                              │
│   • jobs: one-at-a-time processing queue                                    │
│   • metrics engine, report generator, streak, trends                        │
│   • asr: supervises the Python worker                                       │
└────────┬───────────────────────────────┬────────────────────────────────────┘
         │ stdin/stdout + pipes          │ stdin/stdout JSON lines
         ▼                               ▼
  ffmpeg.exe (sidecar)            Python ASR worker (uv-managed env)
  dshow capture, h264_nvenc,      CrisperWhisper, torch CUDA, model warm
  wav extraction, waveform
         │                               │
         └──────────────┬────────────────┘
                        ▼
  %APPDATA%\com.akshattomar.speakmirror\
    speakmirror.db · config\ · asr-env\ · models\ · logs\ · sessions\<id>\
```

### 4.1 Stack

| Layer | Choice |
|---|---|
| Shell | Tauri **2.x** (latest stable at build time) |
| UI | React 19 + TypeScript (strict) + Vite + React Router |
| Styling | Tailwind CSS 4 using the tokens in Section 15 (no default Tailwind palette in components) |
| Font | Inter, bundled offline via `@fontsource-variable/inter` |
| Charts | Recharts |
| Rust DB | `rusqlite` with `bundled` feature + `rusqlite_migration` |
| Rust misc | `serde`, `serde_json`, `uuid`, `chrono`, `thiserror`, `anyhow`, `cpal`, `trash`, `insta` (tests) |
| Capture/encode | `ffmpeg.exe` bundled as a Tauri sidecar (`externalBin`), GPL static build for Windows x64 |
| ASR | Python worker, env managed by `uv.exe` (bundled sidecar), CrisperWhisper `transformers` backend, torch CUDA 12.x wheels |
| Tests | Vitest (UI logic), `cargo test` (Rust), pytest (worker protocol only) |
| Installer | Tauri NSIS bundle, per-user install |

- **Pin every dependency to an exact version** (Cargo.lock, package-lock.json, uv.lock committed).
- Use the latest stable versions at build time; read each library's current docs before using its API. Do not guess APIs.

---

## 5. Native Capture (no browser APIs)

### 5.1 Device discovery
- List devices with `ffmpeg -hide_banner -list_devices true -f dshow -i dummy` and parse video + audio device names (and alternative names).
- List mic devices with `cpal` for the level meter; match to dshow audio names by name (case-insensitive, trimmed). If no match, the meter uses cpal's default input and shows "Level shown for default mic".
- Selected camera, mic, resolution and frame rate are saved in settings and preselected next time. If a saved device is missing, fall back to the first available and show a notice.

### 5.2 Encoder probe
- At startup, probe once: run a 1-second test encode with `h264_nvenc`. If it works, use it; else `libx264 -preset veryfast`. Store the result in settings (re-probe button in Settings).
- The machine has an **NVIDIA RTX 2050**, so NVENC is expected to work.

### 5.3 Preview mode (device check + research)
- One ffmpeg process: dshow input (video only), output MJPEG frames to stdout: scaled to 640 px wide, 15 fps.
- Rust splits the MJPEG stream into JPEG frames (SOI `FFD8` / EOI `FFD9`) and sends each frame to the UI over a **Tauri v2 `Channel` as binary** (no base64). The UI draws the latest frame onto a `<canvas>`; drop frames if the UI is behind.
- Preview is mirrored horizontally in the UI only; the recording is not mirrored.
- Mic level meter: `cpal` input stream in WASAPI shared mode, RMS → dBFS, emitted to the UI ~20 times/second.

### 5.4 Recording mode
- At the end of the count-in, stop the preview process and start the recording process. **Only one ffmpeg process may own the camera at a time.**
- Recording process: dshow input with **both** camera and mic (`video="<cam>":audio="<mic>"`), with `-rtbufsize 256M`, two outputs:
  1. File: `recording.mp4` — H.264 (`h264_nvenc` or `libx264`), default 1280×720 @ 30 fps, ~4 Mbps; AAC 48 kHz mono 128 kbps; **fragmented MP4** (`-movflags +frag_keyframe+empty_moov+default_base_moof`) so a crash still leaves a playable file.
  2. Preview: MJPEG to stdout exactly as in 5.3 (the camera stays visible while speaking).
- Use `-progress pipe:2` (or a dedicated pipe) so Rust always knows the current `out_time_us`.
- **Recording start time (t0)** = the first progress report with `out_time_us > 0`. The speak countdown starts at t0, not at button press. Show "Starting camera…" until t0 (expected under 1.5 s).
- **Stop**: write `q` to ffmpeg's stdin and wait for exit (timeout 10 s, then kill). Never kill first; that corrupts the tail.
- Hard cap: auto-stop at `max_recording_seconds` (600). Warn at 60 s before.
- If ffmpeg exits unexpectedly or the camera disappears: stop, keep the file, show "Recording stopped: camera or mic disconnected. The take was saved up to {mm:ss}." and continue to review.

### 5.5 Hotkey marks
- The UI catches `I` and `C` (window focused, not typing) and calls `mark_hotkey(kind)`.
- Rust computes the mark from the file timeline: `mark_ms = last_out_time_us/1000 + (now − time_that_progress_line_arrived)`. This ties marks to the recording, not to UI clocks.
- Latest press wins. If C is pressed before I, store both but flag `marks_invalid = true`; the metrics engine then treats intro/conclusion as null and the summary says "Marks were out of order".

### 5.6 After stop (the "Saving" step)
1. Confirm `recording.mp4` exists and is non-empty; read duration with ffprobe-style ffmpeg call.
2. Extract `audio.wav`: 16 kHz mono PCM s16le.
3. Compute waveform peaks from `audio.wav` in Rust: 2,000 min/max pairs → `peaks.json`.
4. Insert the session row, enqueue the processing job, open Review.

### 5.7 Playback
- The review player is an HTML `<video>` element with the source from Tauri's **asset protocol** (`convertFileSrc`), scoped to the `sessions` folder only. H.264 + AAC MP4 plays in WebView2.
- Audio-only pass: video hidden; the waveform (from `peaks.json`) is drawn instead, with a playhead.
- Video-only pass: `muted`. Both pass: normal.

---

## 6. Processing Pipeline

```
queued → transcribing → computing → done
                  ↘ error (message + Retry)
```
- One job at a time, FIFO, persisted in the DB so an app restart resumes queued jobs.
- Job status updates are emitted as Tauri events and shown on Review (small status chip) and Summary.
- If the ASR worker is not installed or crashes, sessions still record and review fine; the job goes to `error` with a clear message and a **Retry** button.
- Log every job: device, model, dtype, audio seconds, wall seconds, real-time factor → `logs/asr.log` and the `metrics` table.

---

## 7. ASR Worker

### 7.1 Model and hardware
- GPU: **NVIDIA RTX 2050 (4 GB VRAM)**. Use CUDA with `float16`.
- Default model size: **`turbo`**. Settings offers `small`, `medium`, `turbo`, `large`.
- `large` is allowed but marked "may not fit in 4 GB VRAM".
- On CUDA out-of-memory: free cache, retry once with `medium`; if that fails, retry on CPU (`float32`) and record what was used. Show "Transcribed on CPU (GPU ran out of memory)" on the summary.
- **Follow the current CrisperWhisper README (github.com/nyrahealth/CrisperWhisper)** for install, model ids, the `transformers` backend and word timestamps (`word_timestamps=True`). The `ct2` backend is Linux-only; do not use it. Read the README before writing code.
- Licence note: standard CrisperWhisper weights are non-commercial. Personal use only.

### 7.2 Environment
- Bundle `uv.exe` as a sidecar. The worker project lives in `asr/` (`pyproject.toml` + `uv.lock`), bundled as an app resource.
- First-run setup copies it to `%APPDATA%\...\asr-env\`, runs `uv sync` with a pinned Python (3.11 unless the README requires otherwise) and CUDA torch wheels from the official PyTorch index configured in `pyproject.toml`.
- Models download into `%APPDATA%\...\models\` (set `HF_HOME` for the worker). After setup the app works fully offline.

### 7.3 Protocol (JSON lines over stdin/stdout; logs go to stderr only)
Requests:
```
{"id":"<uuid>","type":"ping"}
{"id":"<uuid>","type":"load","model":"turbo","device":"cuda"}
{"id":"<uuid>","type":"transcribe","wav":"<absolute path>","language":"en"}
{"id":"<uuid>","type":"shutdown"}
```
Responses:
```
{"id":"…","type":"pong","device":"cuda","gpu":"NVIDIA GeForce RTX 2050","model_loaded":true,"model":"turbo"}
{"id":"…","type":"progress","stage":"loading|transcribing","elapsed_s":12.4}
{"id":"…","type":"result","words":[{"word":"So","start":0.52,"end":0.71}],"segments":[{"text":"…","start":0.52,"end":4.10}],"device":"cuda","model":"turbo","dtype":"float16","seconds":38.2}
{"id":"…","type":"error","code":"oom|model_missing|bad_audio|internal","message":"…"}
```
- The worker starts when the app opens, loads the model in the background and stays warm.
- The worker reads and writes only inside the app data folder.
- Progress for the UI: estimate % from audio length × the last 5 real-time factors (stored in DB); show "Transcribing… about {n} s left".

### 7.4 Health self-test
- Bundle a 5-second English clip containing "um" and a repeated word. "Test transcription" in Setup and Settings runs it and shows: device, model, time taken, and the words returned. The test passes if words are returned with timestamps.

### 7.5 First-run Setup screen
Steps with progress and sizes shown up front:
1. Check NVIDIA driver (`nvidia-smi` present) → shows GPU name and driver version, or "No NVIDIA GPU found — transcription will use the CPU (slow)".
2. Create Python environment (shows download size).
3. Download model (shows size).
4. Test transcription.
"Skip for now" is allowed: recording and review work; processing waits until setup completes.

---

## 8. Metrics Engine (Rust, no AI)

**Input:** word list `[{word, start, end}]` (seconds), recording duration, intro/conclusion marks (ms, nullable), thresholds.

### 8.1 Normalisation
- `norm(token)` = lowercase, strip leading/trailing punctuation except a trailing `-`, collapse whitespace.
- **Sound filler**: `norm(token)` is in `fillers_sound.json` (bracket tokens like `[UM]` match after lowercasing).
- **False start**: `norm(token)` ends with `-` and has at least 1 letter before it.
- **Content word**: not a sound filler. (False starts count as content words.)

### 8.2 Metrics

| Metric | Definition |
|---|---|
| `speaking_duration_s` | `first_word.start` → `last_word.end` over all tokens. 0 if no words. |
| `start_delay_s` | 0 → `first_word.start` (silence before speaking) |
| `total_words` | count of content words |
| `wpm_overall` | `total_words / (speaking_duration_s / 60)`; 0 if duration is 0 |
| `wpm_by_minute` | for each 60 s bucket of the recording timeline `[0,60),[60,120),…`: content words whose `start` falls in it ÷ minutes of speech in that bucket (last bucket scaled by its real length) |
| `um_uh_count` | count of sound fillers |
| `um_uh_per_min` | `um_uh_count / (speaking_duration_s / 60)` |
| `candidate_filler_counts` | map phrase → count. Greedy, **longest phrase first** over the normalised token sequence; tokens used by a match are not reused. Sound fillers are skipped when matching. |
| `candidate_fillers_per_min` | sum of counts ÷ speaking minutes |
| `repeat_count` | over content words with sound fillers removed: each token equal to the previous one adds 1 ("the the" = 1, "I I I" = 2, "the um the" = 1) |
| `false_start_count` | count of false-start tokens |
| `long_pauses` | gaps `word[i+1].start − word[i].end > long_pause_seconds` (2.0), between words only. Store `{at_s: word[i].end, length_s}` |
| `long_pause_count`, `longest_pause_s`, `longest_pause_at_s` | from `long_pauses` (null if none) |
| `intro_duration_s` | `intro_mark − first_word.start` (null if no mark or marks invalid; clamp ≥ 0) |
| `conclusion_duration_s` | `last_word.end − conclusion_mark` (null if no mark or invalid; clamp ≥ 0) |
| `body_duration_s` | `speaking_duration_s − (intro or 0) − (conclusion or 0)` |
| `overtime_s` | `max(0, speaking_duration_s − target_seconds)` |
| `undertime_s` | `max(0, target_seconds − speaking_duration_s)` |

- All numbers rounded only at display/report time (1 decimal for rates and seconds).
- Thresholds come from `config/thresholds.json`. No magic numbers in code.
- **Tests:** hand-made fixtures in `src-tauri/tests/fixtures/*.json` with expected outputs; every metric and every edge case above (empty list, single word, bracket fillers, "you know" vs "you", consecutive repeats across a filler, invalid marks) has a test. Target 100% line coverage of the metrics module.

### 8.3 Transcript segments
- Use the worker's `segments` when present. Otherwise split words into segments at sentence-ending punctuation or at gaps > 0.8 s.
- Each segment line: `[mm:ss] text` with every filler and repeat exactly as produced.

---

## 9. Filler Lists (editable config)

- `config/fillers_sound.json`: `um, umm, uh, uhh, er, erm, ah, hmm, mm, mhm, [UM], [UH]`
- `config/fillers_candidate.json`: `like, so, basically, actually, literally, right, okay, you know, I mean, kind of, sort of, just, honestly, obviously, anyway, yeah`
- Candidate fillers are only candidates ("I like this" is not a filler). Claude chat makes the final call.

---

## 10. Self-Review Checklists

Ratings: **Never (0) / Sometimes (1) / Often (2)**. Items live in `config/checklists.json` (keep the v1 file as is).

- **A — 🎧 Audio only:** A1 Stutter / restarting sentences · A2 Filler sounds (um, uh) · A3 Filler words (like, so, basically, actually) · A4 Too fast · A5 Too slow · A6 Monotone voice · A7 Voice trails off at the end of sentences · A8 Long awkward pauses · A9 Unclear pronunciation / mumbling · A10 Too quiet / volume drops
- **B — 🎥 Video only:** B1 No eye contact with the camera · B2 No hand movement / hands hidden · B3 Too much / distracting hand movement · B4 Fidgeting (face, hair, objects) · B5 Stiff or slouched posture · B6 Swaying / rocking · B7 Looking down or away at the end of sentences · B8 Blank or tense facial expression · B9 Nervous smile / laugh
- **C — 🎬 Both:** C1 Energy doesn't match the words · C2 Weak or slow opening · C3 Rushed or missing conclusion · C4 Point unclear / rambling · C5 Didn't sound confident · C6 Repeated the same point

**Self-score:** `100 − round(100 × sum(ratings) / (2 × item_count))` per pass; overall uses all 25 items. Every item must be rated before a pass can be saved.

---

## 11. Report Template (`report.md`)

Keep this template exactly. Any empty value becomes `n/a`. Durations as `m:ss`.

```markdown
# Speech Session Report — {{date}} — Session #{{session_number}}

## Setup
- Mode: Solo speech
- Topic: {{topic}} ({{topic_category}})
- Research: 3:00 | Target: 5:00 | Actual speaking: {{speaking_duration}}
- Overtime: {{overtime}} | Undertime: {{undertime}}
- Transcribed on: {{asr_device}} ({{asr_model}}) in {{asr_seconds}}s

## Research notes
{{research_notes}}

## Self-review (Vinh Giang passes)

### 🎧 Pass 1 — Audio only (self-score {{score_a}}/100)
| Red flag | Rating |
|---|---|
{{rows_a}}
Notes: {{notes_a}}

### 🎥 Pass 2 — Video only (self-score {{score_b}}/100)
| Red flag | Rating |
|---|---|
{{rows_b}}
Notes: {{notes_b}}

### 🎬 Pass 3 — Both (self-score {{score_c}}/100)
| Red flag | Rating |
|---|---|
{{rows_c}}
Notes: {{notes_c}}

Overall self-score: {{score_overall}}/100

## Measured metrics (computed by code)
- Words per minute: {{wpm_overall}} | by minute: {{wpm_by_minute}}
- um/uh: {{um_uh_count}} ({{um_uh_per_min}}/min)
- Repeats: {{repeat_count}} | False starts: {{false_start_count}}
- Long pauses (>2s): {{long_pause_count}} | Longest: {{longest_pause_s}}s at {{longest_pause_at}}
- Start delay: {{start_delay}}
- Candidate fillers: {{candidate_filler_breakdown}}
- Sections: intro {{intro_duration}}, body {{body_duration}}, conclusion {{conclusion_duration}}

## Trend (last 7 sessions, oldest → newest)
| Metric | Trend |
|---|---|
| um/uh per min | {{trend_um_uh}} |
| Candidate fillers per min | {{trend_candidates}} |
| WPM | {{trend_wpm}} |
| Long pauses | {{trend_pauses}} |
| Self-score | {{trend_self_score}} |

## Yesterday's focus
- Focus: {{previous_focus}}
- Worked on it: {{focus_done}} — {{focus_note}}

## Transcript (verbatim, timestamps every sentence)
{{transcript_with_timestamps}}
```

- Rating cells: `Never (0)`, `Sometimes (1)`, `Often (2)`. Row label = item label.
- Candidate breakdown: `like 4, so 3, you know 2` sorted by count desc, then alphabetically; `none` if empty.
- Trend cells: values joined by ` → ` (e.g. `6.1 → 5.4 → 4.9`), using up to the last 7 **processed** sessions including this one.
- Saved to `sessions/<id>/report.md`. Buttons: **Save .md…** (native save dialog), **Copy report**, **Open folder**.
- Snapshot test with `insta` on a fixed fixture session.

---

## 12. Data Model (SQLite)

**sessions**
| Column | Type |
|---|---|
| id | TEXT PK (uuid v4) |
| session_number | INTEGER NOT NULL (max + 1, never reused) |
| created_at | TEXT (ISO 8601 UTC) |
| local_date | TEXT (`YYYY-MM-DD` in local time, for streaks) |
| topic, topic_category | TEXT |
| research_seconds | INTEGER default 180 |
| target_seconds | INTEGER default 300 |
| research_notes | TEXT |
| recording_file | TEXT (relative: `sessions/<id>/recording.mp4`) |
| recording_duration_ms | INTEGER |
| intro_mark_ms, conclusion_mark_ms | INTEGER NULL |
| marks_invalid | INTEGER (0/1) |
| camera_name, mic_name, encoder | TEXT |
| status | TEXT: `recorded`, `processing`, `processed`, `reviewed`, `exported`, `error` |
| previous_focus | TEXT NULL (copied at creation from the latest session's `next_focus`) |
| focus_done | TEXT NULL: `yes`, `no`, `skipped` |
| focus_note | TEXT NULL |
| next_focus | TEXT NULL |
| transcript_revealed_at | TEXT NULL |

**reviews**: id INTEGER PK · session_id FK · pass (`audio`/`video`/`both`) · ratings_json · notes · self_score · completed_at · UNIQUE(session_id, pass)

**jobs**: id INTEGER PK · session_id FK · state (`queued`/`transcribing`/`computing`/`done`/`error`) · error_message · created_at · updated_at

**metrics**: session_id PK/FK · metrics_json · asr_device · asr_model · asr_dtype · asr_seconds · audio_seconds

**settings**: key TEXT PK · value TEXT (JSON)

**Status rules**: `recorded` on insert → `processing` when the job starts → `processed` when done (or `error`) → `reviewed` when Pass 3 + focus check are saved and processing is done → `exported` after the report is saved or copied. History shows a human label for each.

**Files per session** (`sessions/<id>/`): `recording.mp4`, `audio.wav`, `peaks.json`, `transcript.json`, `report.md`.

**Delete session**: moves the session folder to the Windows Recycle Bin (`trash` crate) and deletes its rows. Confirmation dialog required.

---

## 13. Rust Command API (Tauri commands)

All commands return `Result<T, AppError>` where `AppError` serialises to `{code, message}`. The UI never builds file paths itself.

| Command | Purpose |
|---|---|
| `app_info()` | version, data dir, encoder, setup state |
| `list_devices()` | cameras, mics |
| `get_settings()` / `save_settings(patch)` | settings |
| `start_preview(channel)` / `stop_preview()` | MJPEG frames over Channel |
| `start_mic_meter(channel)` / `stop_mic_meter()` | dBFS levels |
| `start_recording(channel)` | stop preview, start recording; emits `recording://started` with t0 |
| `mark_hotkey(kind)` | `intro` / `conclusion` → returns mark ms |
| `stop_recording(input)` | input: topic, category, notes; finalises file, runs 5.6, returns session id |
| `list_sessions()` | summary rows for History |
| `get_session(id)` | full detail incl. reviews, job state, previous focus |
| `save_review(id, pass, ratings, notes)` | enforces order, completeness, read-only after reveal |
| `save_focus_check(id, done, note)` | `done` may be `skipped` |
| `get_results(id)` | transcript + metrics; **error `locked` until Pass 3 saved** |
| `set_next_focus(id, text)` | tomorrow's focus |
| `retry_processing(id)` | re-queue |
| `build_report(id)` / `save_report_as(id)` / `copy_report(id)` | report |
| `get_progress()` | series for charts + streak |
| `delete_session(id)` | recycle bin |
| `asr_status()` / `asr_setup(channel)` / `asr_self_test()` | setup |
| `open_data_folder()` / `open_session_folder(id)` | Explorer |

Events: `job://update {session_id, state, progress?, eta_s?}`, `recording://started {t0}`, `recording://stopped {reason}`, `asr://status {...}`.

**`src/api/`** contains one typed function per command plus a **mock implementation** (`VITE_API=mock`) with fake sessions, fake transcript and a looping sample image as camera frames. This lets every screen run in a normal browser for visual review (`npm run dev:mock`).

---

## 14. Folder Structure

```
speakmirror/
├─ SPEC.md
├─ ANTIGRAVITY_KICKSTART.md
├─ README.md
├─ legacy/                  v1 web app, reference only, never imported
├─ config/                  defaults, bundled as resources, copied to %APPDATA% on first run
│  ├─ thresholds.json  topics.json  checklists.json  fillers_sound.json  fillers_candidate.json
├─ src/                     React UI
│  ├─ api/                  tauri.ts, mock.ts, types.ts, index.ts
│  ├─ design/               tokens.css, global.css
│  ├─ components/           ui/ (primitives), session/, review/, summary/, charts/
│  ├─ screens/              Home, Practice, Review, Summary, History, Progress, Settings, Setup, Gallery
│  ├─ lib/                  timer, marks, scoring, review-flow, topics, format (ported from legacy)
│  └─ tests/
├─ src-tauri/
│  ├─ src/                  main.rs, commands/, capture/, db/, jobs/, metrics/, report/, asr/, progress/, settings/
│  ├─ binaries/             ffmpeg-x86_64-pc-windows-msvc.exe, uv-x86_64-pc-windows-msvc.exe
│  ├─ resources/            selftest.wav
│  ├─ tests/                fixtures/ + integration tests
│  └─ tauri.conf.json
└─ asr/                     Python worker (pyproject.toml, uv.lock, speakmirror_asr/, tests/)
```

`thresholds.json` (v2):
```json
{
  "research_seconds": 180,
  "target_seconds": 300,
  "count_in_seconds": 3,
  "amber_warning_seconds": 30,
  "long_pause_seconds": 2.0,
  "segment_gap_seconds": 0.8,
  "max_recording_seconds": 600,
  "recording_cap_warning_seconds": 60,
  "playback_speeds": [0.75, 1, 1.25],
  "seek_step_seconds": 5,
  "trend_sessions": 7
}
```

---

## 15. UI / UX Design System

The builder must follow this section literally. It replaces any default look the builder would choose. **Correct behaviour comes first; this look is the second requirement, not an optional extra.**

### 15.1 Concept
A quiet rehearsal room. A calm blue-graphite backstage surrounds one strong element: the **stage**, where the camera image is. Boldness is spent only on the Speak screen (full camera stage + large light timer). Every other screen is still, plain and fast to use. Keyboard first.

### 15.2 Tokens (`src/design/tokens.css`, copy exactly)

```css
:root {
  --bg: #161B22;
  --surface-1: #1F2630;
  --surface-2: #262E3A;
  --surface-3: #2F3846;
  --border: #2C3542;
  --border-strong: #3A4555;
  --text: #E7EBF0;
  --text-muted: #8B96A5;
  --text-faint: #6B7585;
  --cue: #7FB4FF;
  --cue-strong: #A3C8FF;
  --cue-ink: #0E1A2B;
  --amber: #F0B44C;
  --tally: #F2555A;
  --done: #4CC38A;
  --violet: #B39DFF;
  --hl-sound: rgba(242, 85, 90, 0.22);
  --hl-candidate: #F0B44C;
  --hl-repeat: #B39DFF;
  --hl-pause-bg: #2F3846;
  --scrim: linear-gradient(to top, rgba(10, 13, 18, 0.78), rgba(10, 13, 18, 0));

  --font: "Inter Variable", "Inter", system-ui, sans-serif;
  --fs-12: 12px; --fs-14: 14px; --fs-16: 16px; --fs-20: 20px; --fs-28: 28px; --fs-40: 40px;
  --fs-timer-research: 96px; --fs-timer-speak: 128px;
  --lh-tight: 1.15; --lh-body: 1.5;

  --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px; --sp-5: 24px; --sp-6: 32px; --sp-7: 48px; --sp-8: 64px;
  --r-control: 6px; --r-panel: 10px; --r-stage: 16px; --r-pill: 999px;

  --dur-fast: 120ms; --dur-base: 200ms; --dur-slow: 400ms;
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --focus-ring: 0 0 0 2px var(--bg), 0 0 0 4px var(--cue);
}
```

- Tailwind 4 `@theme` maps these tokens; components use only token classes. **No raw hex values or default Tailwind colours (`slate-*`, `sky-*` …) in components.**
- Window: native title bar in dark theme (`"theme": "Dark"`), default 1280×800, minimum 1100×720, centred.

### 15.3 Typography
- **Inter only.** Load `@fontsource-variable/inter` (use its optical-size axis file if the installed version provides one).
- Body 14/1.5 weight 400. Labels 12 weight 500. Section titles 20 weight 600. Screen titles 28 weight 600. Topic text 40 weight 600, line-height 1.15, max width 28ch.
- Timers: 128 px (speak) / 96 px (research), **weight 300**, letter-spacing −0.02em, `font-variant-numeric: tabular-nums`.
- All numbers (scores, metrics, durations, table numbers) use `tabular-nums`.
- **Sentence case everywhere.** No ALL-CAPS labels, no wide letter-spacing labels, no monospace fonts anywhere (keyboard keys use the Kbd component in Inter).

### 15.4 Layout shell
```
┌──────────┬────────────────────────────────────────────┐
│ Speak-   │  Screen title                    [actions] │
│ Mirror   │                                            │
│          │  content (max width 1120, left aligned,    │
│ Practice │  32 px padding)                            │
│ History  │                                            │
│ Progress │                                            │
│ Settings │                                            │
│          │                                            │
│ 🔥 4 days│                                            │
└──────────┴────────────────────────────────────────────┘
 sidebar 216 px, surface-1, active item: surface-3 + 2 px cue bar on the left
```
- Content is **left aligned**. Centre alignment only for the count-in number and empty states.
- The sidebar hides during Research count-in and Speak (full focus mode); Esc never leaves Speak without stopping.

### 15.5 Components (build all in `src/components/ui/`, show all in the Gallery screen)

| Component | Spec |
|---|---|
| Button | Heights 32 / 40. Variants: primary (bg cue, text cue-ink), secondary (surface-2, border), ghost (text only), danger (tally text, tally border). Radius `--r-control`. States: hover (one step lighter), active (scale 0.98), focus (`--focus-ring`), disabled (40% opacity, no hover), loading (spinner replaces label width-stable). Optional Kbd hint at right. |
| Kbd | Inline key cap: 20 px tall, surface-3, 1 px border-strong, radius 4, 12 px Inter 500. |
| SegmentedRating | 3 segments `Never` `Sometimes` `Often` with 0/1/2 shown as small faint digits. Selected: Never → done tint, Sometimes → amber tint, Often → tally tint (16% fill + 1 px solid border of that colour, text stays `--text`). Full keyboard: Tab reaches the group, ←/→ change, 0/1/2 set. `role="radiogroup"`. |
| ChecklistRow | 48 px min height. Left: item label (14). Right: SegmentedRating. Focused row: surface-2 + 2 px cue bar left. Unrated-on-save: tally bar + "Rate this" helper text. |
| Panel | surface-1, 1 px border, radius `--r-panel`, padding 24. No shadows. |
| Stage | radius `--r-stage`, black background, overflow hidden; holds canvas/video; overlays use `--scrim`. |
| TimerDisplay | Big numerals; colour `--text` normally, `--amber` at ≤ 30 s left, `--tally` at 0 and in overtime with a leading `+`. |
| TimeBar | 4 px bar at the stage's bottom edge showing elapsed/target; colour follows TimerDisplay; overtime shows full tally bar. |
| LevelMeter | 120×8 horizontal bar, segments: < −40 dBFS faint, −40…−12 done, −12…−3 amber, > −3 tally. Label "Mic level". |
| Stepper rail | Vertical list: pass name, score or "Not started", state icon (lock / current dot / check in done colour). Locked rows are 40% opacity and not clickable. |
| StatusChip | Pill, 24 px, 12 px text: Queued (faint), Transcribing 42% (cue), Computing (cue), Ready (done), Failed — Retry (tally, button). |
| MetricTile | Label (12, muted) on top, value (28, 600, tabular) below, unit (14, muted) after value, optional delta vs last session (↑/↓ + value; for um/uh, fillers and pauses down is good = done colour, up = amber). |
| TranscriptLine | `[mm:ss]` timestamp (12, faint, tabular, clickable) + words. Each word is a button (no visible chrome) that seeks the player. Highlights: sound filler = `--hl-sound` background, radius 3; candidate filler = 2 px dotted amber underline; repeat = 1 px violet outline, radius 3; long pause = inline chip `2.8 s` on `--hl-pause-bg`, 12 px. Current word during playback: cue text colour. Legend above the transcript. |
| Toast | Bottom-right, surface-3, 4 s, one line, same verb as the action ("Report copied"). |
| Dialog | Centered, max 440 px, Panel style, primary action on the right, Esc closes. |
| EmptyState | One sentence + one primary button. |

### 15.6 Screens

**Home** — Title "Practice speaking. Review honestly." (28). Primary button **Start practice** (Kbd `Enter`). Row of 3 MetricTiles: Streak (`4 days`), Last self-score (`72/100`), Last um/uh per min. Panel "Yesterday's focus" showing the latest `next_focus` or "No focus yet. Add one after your next review." Last 3 sessions as compact rows linking to Summary.

**Practice → Device check** — Left: Stage (16:9, max 720 px wide) with live preview. Right: camera select, mic select, LevelMeter, line "Say something — the bar should move into green." Status line per device: done check "Camera ready" / tally "No camera found". Primary **Continue** (disabled until preview frames arrive and mic level has exceeded −40 dBFS once). If the encoder probe failed for NVENC, show faint note "Using CPU encoding".

**Practice → Topic** — Category (14, muted) then topic text (40/600, left aligned, max 28ch). Buttons: **New topic** (`R`), **Write my own** (`W`, opens inline input, Enter to use), **Start research** (`Enter`). Category filter as small pills above (All, Technology, Social, Business, Abstract, Current affairs, GD classics). Don't repeat a topic used in the last 30 days.

**Practice → Research** — Top: topic (20/600). Left column: TimerDisplay 96 px + TimeBar; small Stage preview (320 px) with LevelMeter under it. Right column: notes textarea (fills height, placeholder "Notes for yourself. Hidden while you speak, saved with the session."). Button **Start speaking now** (`S`). At 0:00 the count-in starts automatically.

**Practice → Count-in** — Full-window bg, centred number 3 → 2 → 1 (128 px, weight 300), each 1 s, with "Recording starts…" below. Esc cancels back to Research.

**Practice → Speak** — Sidebar hidden. Stage fills the content area (keep 16:9, letterbox on bg). 2 px tally border around the stage while live + small "● Recording" pill top-left (tally dot pulses once per second; static if reduced motion). Topic in 14 muted top-right of the stage on the scrim. Bottom-left on the scrim: TimerDisplay 128 px. Bottom-right: Kbd chips `I` Intro ended, `C` Conclusion started — when pressed, the chip shows the mark time ("Intro ended 0:42") in done colour. TimeBar at the bottom edge. Below the stage: **Stop** (danger, Kbd `Space`). Cap warning at 9:00 as a Toast-like banner on the stage: "Recording stops at 10:00." Before t0: stage shows "Starting camera…" centred.

**Saving** — Panel centred: "Saving your take" + 3 steps with checks (Finalising video, Extracting audio, Building waveform). Auto-opens Review.

**Review** — Header: topic + session number + StatusChip. Three columns: Stepper rail (200 px) | player (flex) | checklist panel (400 px). Player: Stage with video (or waveform for the audio pass: peaks drawn in `--text-muted`, played part in `--cue`, playhead 1 px `--text`), seek bar, play/pause, time `1:23 / 5:02`, speed segmented `0.75× 1× 1.25×`, hint line "Space play/pause · ←/→ 5 s · ↑/↓ choose item · 0/1/2 rate". Checklist panel: pass title, `7/10 rated`, rows, notes textarea, live self-score, primary **Save and continue** (Pass 3: **Save and reveal results**). After reveal, passes show as read-only with a lock note "Locked after results were revealed".

**Focus check** — Panel: yesterday's focus text, segmented **Yes / No**, note field, **Finish review**. If there was no previous focus: "No focus from last time." and **Finish review** saves `skipped`.

**Summary** — Header: topic, date, session number, overall self-score. MetricTile strip (wraps): WPM, um/uh per min, Candidate fillers per min, Repeats, False starts, Long pauses (+ longest), Speaking time (+ over/under), Sections (intro/body/conclusion). Below: two columns — player (Stage, 60%) and transcript (40%, scrolls, follows playback). Bottom bar pinned: "Tomorrow's focus" input (placeholder "Paste the focus Claude gave you") + **Save focus**, then **Copy report**, **Save .md…**, **Open folder**, and a ghost button **Practice again with this topic**. If processing isn't done: StatusChip and the metric tiles show skeleton shapes (surface-2 blocks, no shimmer animation).

**History** — Table: #, Date, Topic (truncate with tooltip), Length, um/uh per min, WPM, Self-score, Status. Row hover surface-2, click opens Summary. Row menu: Open folder, Delete. Empty: "No sessions yet." + **Start practice**.

**Progress** — Streak tile + "Sessions this week". Five small-multiple line charts in a 2-column grid (um/uh per min, Candidate fillers per min, WPM, Long pauses, Self-score), x = session number, line 1.5 px `--cue`, dots only on hover, gridlines `--border`, axes text 12 muted, tooltip Panel style. WPM chart shades a 130–160 band in `--surface-2` labelled "Comfortable range". Fewer than 2 sessions: EmptyState "Charts appear after two sessions."

**Settings** — Sections: Devices (camera, mic, resolution 720p/1080p, fps 30), Recording (encoder + Re-check), Transcription (model size select with VRAM note, device, **Test transcription**), Data (folder path, **Open data folder**, **Open config folder**), About (version).

**Setup** — Section 7.5 as a vertical step list with progress bars and sizes; **Skip for now** ghost button.

**Gallery** (dev only, hidden route `/gallery`) — every component in every state on one page, for visual QA.

### 15.7 Copy rules
- Plain verbs, sentence case, no exclamation marks, no emoji in UI text except the 🔥 streak and pass icons 🎧 🎥 🎬.
- Buttons say what happens ("Save and continue", "Copy report"). Toasts reuse the verb ("Report copied").
- Errors say what happened and how to fix it, e.g. "Camera is in use by another app. Close it, then choose Retry." Camera blocked by Windows privacy: "Windows is blocking camera access. Turn on Settings → Privacy & security → Camera → Let desktop apps access your camera." with a button **Open Windows camera settings** (`ms-settings:privacy-webcam`); same for mic (`ms-settings:privacy-microphone`).

### 15.8 Motion
- Only state-change motion: hover/press 120 ms, panels and dialogs 200 ms fade, count-in number swap 200 ms.
- The one signature moment: when recording goes live, the stage border animates from `--border` to `--tally` over 400 ms.
- No entrance animations on page load, no shimmer, no parallax. Respect `prefers-reduced-motion` (disable all non-essential motion).

### 15.9 Accessibility floor
- Every interactive element reachable by Tab with a visible `--focus-ring`.
- Text contrast ≥ 4.5:1 (body) against its background; check `--text-muted` on `--surface-2`.
- Colour is never the only signal (highlights have distinct shapes; statuses have text).
- All shortcuts listed in a "Keyboard shortcuts" dialog (`?`).

### 15.10 Do not
- No gradients as decoration (the stage scrim is the only gradient).
- No drop shadows on panels or cards.
- No identical card grid for everything; use rows and tables where content is a list.
- No ALL-CAPS eyebrow labels, no `A · B · C` meta strings in headings, no `→` appended to button text, no monospace.
- No centred layouts for content screens.
- No placeholder lorem ipsum; use real copy from this section.
- No default component-library look; if shadcn/ui or Radix is used for behaviour, restyle fully with tokens.

### 15.11 Visual QA loop (required in Phase 6, recommended earlier)
1. Run `npm run dev:mock` and open every screen and `/gallery` in the browser.
2. Take screenshots at 1280×800 and 1100×720.
3. Check each screen against: tokens only, Inter everywhere, tabular numbers, sentence case, left alignment, focus rings, contrast, no Section 15.10 violations, nothing clipped at 1100×720.
4. Fix and repeat until the checklist passes. Put the final screenshots in `docs/screenshots/`.

---

## 16. Non-Functional Requirements

- **Privacy:** no network calls except first-run setup downloads (Python env, model). Tauri CSP blocks remote origins. No telemetry.
- **Reliability:** recording is crash-safe (fragmented MP4). The app restart resumes queued jobs. ASR failure never blocks recording or review.
- **Performance:** UI never blocks; all capture, file and ASR work runs off the main thread (async Rust + child processes). Preview ≥ 12 fps on screen. App cold start < 3 s (model loads in the background).
- **Code style:** **no comments in code** (Rust, TS, Python, CSS). Clear names and small functions instead. `cargo clippy -D warnings`, `tsc --noEmit` strict, ESLint clean.
- **Config over constants:** thresholds, lists, topics, checklists live in `config/`.
- **Security:** asset protocol scope limited to `sessions/`; Tauri capabilities grant only the commands the UI uses; shell/sidecar permissions limited to `ffmpeg` and `uv`.
- **Windows only:** target `x86_64-pc-windows-msvc`; no cross-platform code paths needed.

---

## 17. Testing

| Area | Tests |
|---|---|
| Metrics engine | Fixture tests per metric and edge case (Section 8.2), 100% line coverage |
| Report | `insta` snapshot from a fixture session; test that no `{{` remains and empties become `n/a` |
| DB | Migrations, session numbering, focus carry-over, status transitions, streak across days/time zone |
| Review rules | Order, completeness, read-only after reveal, results locked before Pass 3 |
| MJPEG splitter | Frames split correctly across chunk boundaries |
| Hotkey marks | Mark from progress time + offset; out-of-order flag |
| UI logic | Port the 66 v1 Vitest tests (timer, marks, scoring, review-flow, topics, config) and keep them green |
| ASR worker | pytest for protocol parsing and error codes (model mocked) |
| Manual | 5-minute real recording end-to-end on the RTX 2050 laptop; unplug camera mid-take; kill app mid-take and confirm the file plays |

---

## 18. Phases, Tasks and Acceptance Criteria

### Phase 1 — Skeleton and data
- Tauri 2 + Vite React project, Inter + tokens wired, layout shell with sidebar and routes.
- `src/api` adapter with Tauri and mock implementations.
- rusqlite + migrations for all tables; settings; config copied to app data on first run.
- Port legacy pure TS modules and their tests.
- **Gate:** `npm run tauri dev` opens the shell; `npm run dev:mock` shows all routes; all tests pass; clippy and tsc clean.

### Phase 2 — Native capture and session flow
- Device discovery, encoder probe, preview over Channel, mic meter.
- Device check → Topic → Research → Count-in → Speak → Saving.
- Recording per Section 5.4 with hotkey marks per 5.5; stop via `q`; crash safety; cap; disconnect handling.
- Session insert with research notes, devices, `previous_focus` carry-over.
- **Gate:** a 5:00 take records with camera + mic, plays back in sync, marks are within ±200 ms of the moment pressed (verify by pressing on a visible clap), killing the app mid-take leaves a playable MP4, no browser capture API appears anywhere in `src/`.

### Phase 3 — Review
- Player with asset protocol, waveform for the audio pass, speeds, seek, shortcuts.
- Stepper rail, checklists, notes, save rules, focus check with `skipped`.
- History screen, delete to Recycle Bin.
- **Gate:** v1 M1 criteria all pass in the desktop app; v1 bug list (Section 22) items 1, 3, 6, 7, 8, 11, 12 are fixed and covered by tests.

### Phase 4 — Transcription and metrics
- Setup screen, uv environment, model download, self-test.
- Worker protocol, job queue, status events, retry, OOM fallback.
- Metrics engine with fixtures; transcript segments; Summary with highlights and click-to-seek; results locked until Pass 3.
- **Gate:** `pong` reports `cuda` + RTX 2050 + model loaded; a 5-minute take transcribes verbatim with um/uh and repeats visible; all Section 8 metrics match fixtures; UI stays responsive during transcription; results hidden before Pass 3.

### Phase 5 — Report and progress
- Report generator + snapshot; Save .md…, Copy, Open folder; status `exported`.
- Progress charts, streak, Home tiles, tomorrow's focus → next session's yesterday's focus.
- **Gate:** report matches Section 11 with no empty placeholders; trend uses up to 7 processed sessions; streak correct across days (tested with fixed dates); focus carries over.

### Phase 6 — Design pass and shipping
- Build every component in Section 15.5 with all states; Gallery route.
- Apply Section 15.6 to every screen; run the Section 15.11 QA loop until it passes.
- Keyboard shortcuts dialog; accessibility floor.
- NSIS installer (per-user), app icon, bundled ffmpeg + uv + selftest.wav; README with install and run steps.
- **Gate:** QA checklist passes on all screens at both sizes; installer installs and runs on a clean Windows 11 user account; first-run setup completes; full flow works from the installed app.

---

## 19. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Webcam cannot be opened twice | Exactly one ffmpeg owns the camera; preview and recording are separate phases; recording also outputs the preview |
| A/V drift | Single ffmpeg process captures both streams from dshow with `-rtbufsize`; verify with a clap test |
| NVENC unavailable | Probe at startup; fall back to libx264 veryfast |
| 4 GB VRAM too small | Default `turbo` fp16; OOM → `medium` → CPU |
| CrisperWhisper install fragile | uv.lock pinned; follow README exactly; self-test clip |
| Mic name mismatch between cpal and dshow | Name matching with fallback + notice |
| Candidate fillers over-counted | Labelled as candidates; Claude chat decides |
| Self-review bias | Results hidden until Pass 3; passes locked after reveal |

---

## 20. Daily Coaching Loop (outside the app)

1. Do a session and export `report.md`.
2. Upload it to a Claude chat that uses the coach instructions below.
3. Claude scores me, corrects the filler count, runs a calibration check and gives one focus for tomorrow.
4. I paste that focus into "Tomorrow's focus".

```
You are my daily speaking coach. Each day I upload a session report (.md) from my practice app.

For every report:
1. Score me using this fixed rubric (1–5 each, with weights):
   Content 30% · Structure 20% · Voice 20% · Body language 20% · Timing 10%.
   - Body language: score ONLY from my self-review ratings. You cannot see the video.
   - Voice and timing: use the measured metrics first, then my ratings.
2. Go through the candidate fillers in the transcript and say which were real fillers and which were normal word use. Give a corrected filler count.
3. Calibration check: where do my self-ratings disagree with the measured numbers?
4. Did I improve on yesterday's focus? Answer with evidence from the transcript or metrics.
5. Give ONE focus for tomorrow plus one concrete drill. Not a list of everything.
6. Quote exact transcript lines when you criticise something.
7. End with a 3-line summary.

Be direct and specific. No generic advice like "be more confident" without saying how.
```

---

## 21. Future Phases (do NOT build now)

- **Interview mode:** question bank (HR, behavioural/STAR, resume-based, CS fundamentals), TTS questions, one recording per answer, same review and report pipeline.
- **Local analysis:** pitch/volume variation (monotone detection) and MediaPipe face tracking (gaze/head movement) as extra measured metrics.
- **GD simulator:** 3 AI contestants, interruption by keypress, 8-minute timed discussion.

Keep capture, review flow, ASR worker and report generator modular so these can reuse them.

---

## 22. v1 Lessons (do not repeat)

| # | v1 issue | v2 rule |
|---|---|---|
| 1 | Focus step never completed when there was no previous focus | Always save `focus_done` (`skipped` allowed) |
| 2 | Focus carry-over not wired (`previous_focus` always null) | Copy latest `next_focus` at session creation |
| 3 | Earlier passes editable after later ones | Lock all passes after results are revealed |
| 4 | Whole recording held in RAM, then uploaded | ffmpeg writes fragmented MP4 straight to disk |
| 5 | Status stuck at recorded/reviewed | Full status rules in Section 12 |
| 6 | Hotkey marks not validated | `marks_invalid` flag |
| 7 | Research timer started before the camera was ready | Research timer starts after preview frames arrive |
| 8 | Research notes discarded | Saved and included in the report |
| 9 | 10-minute cap undocumented | Now in spec and config |
| 10 | No font set | Inter everywhere |
| 11 | Camera disconnect not handled | Section 5.4 disconnect handling |
| 12 | No delete / re-record | Delete to Recycle Bin; "Practice again with this topic" on Summary |
| 13 | Spec stack partly ignored (no shadcn, no Recharts) | Follow Section 4.1 exactly; ask before changing |
| 14 | Builder stopped after M1 | Build all six phases; each gate must pass |
