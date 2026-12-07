# Green Room — Project Spec v3 (Windows Desktop App)

> Formerly SpeakMirror. The rename is specified in Section 23.

> Owner: Akshat Tomar
> Builder: Google Antigravity with Gemini. Claude Code may make final changes afterwards.
> Platform: **Windows 11 x64 only** (Windows 10 22H2 x64 should work but is not a target).
> This file is the single source of truth for app behaviour. It replaces SPEC v2.
> The rubric content (items, anchors, red flags, techniques, bands) lives in `docs/MARKING_SCHEME.md` (Marking Scheme v1). This spec says how the app uses it.
> v3 starts from the finished v2 codebase (tag `v2.0.0`, commit `3b61d4c`). Do not rebuild from scratch: change what Section 0.1 lists and keep everything else working.

---

## 0. How to Use This File

1. Replace the root `SPEC.md` with this file.
2. Add `docs/MARKING_SCHEME.md` (Marking Scheme v1) and `docs/topics.md` (readable topic list).
3. Replace `config/topics.json` with the 150-topic bank (flat array, Section 9A).
4. Open the folder in Antigravity, paste the master prompt. The builder reads this file, `docs/MARKING_SCHEME.md` and `docs/PROGRESS.md`, plans once, waits for approval, then builds Phase A → Phase F (Section 18) in order.

**Precedence when documents disagree**
- App behaviour, data, UI, formulas the app computes → this file wins.
- Wording of checklist items, anchors, red flags, techniques and band tables → `docs/MARKING_SCHEME.md` wins; copy it verbatim into config.
- If the two truly conflict, stop and ask. Do not guess.

### 0.1 What changes from v2 (summary)

| # | Area | Change | Section |
|---|---|---|---|
| 1 | Release blockers | Fix the dev-mode release build, sidecar fallback, uv/HF downloads outside app data, untested metric rates, UI-only recording cap | 18 Phase A |
| 2 | Topics | 150-topic bank with stable IDs, 10 categories, no repeats until every topic is done (cycles), limited skips, custom topics need a category | 9A |
| 3 | Technique guide | Plan line in research notes is parsed; category technique card shown during research | 9A.4–9A.5 |
| 4 | Checklists | 42 positive items (0 Missing · 1 Partly · 2 Strong) tagged by pillar, red flags per pass, notes per pillar per pass, item detail with anchors | 10 |
| 5 | Computed scores | Timekeeper /5, metric bands (pace, um/uh, repeats + false starts, long pauses), manual pillar % (Queen, Prince, Princess), two auto red flags | 10A |
| 6 | Metrics | New: repeats + false starts per min, pauses over 3 s, long-pause list; punctuation tokens ignored; per-minute WPM fixed | 8 |
| 7 | Report | New v3 template with plan, pillar tables, bands, Timekeeper and a JSON block for the evaluator; unique file names | 11 |
| 8 | Evaluator pack | One button exports report + compressed audio (and optionally the marking scheme) to a folder | 11.4 |
| 9 | Focus | Yes / Partly / No; tomorrow's focus can target item IDs, which are badged in the next session's checklists | 10.6, 15.6 |
| 10 | Data | Migration 2; old v2 sessions become "legacy" (kept, excluded from pillar trends) | 12 |
| 11 | Config upgrades | Bundled config replaces old copies safely, with a backup | 16.1 |
| 12 | Progress | Pillar % and Timekeeper trends, topic coverage per category | 15.6 |
| 13 | Name | SpeakMirror becomes **Green Room**, with data and install migration | 23 |
| 14 | Documentation | Industry-level docs set, ADRs, changelog, licences, CI | 24 |

---

## 1. Overview

### 1.1 Problem
- I need to get better at speaking for group discussions (GDs), interviews and presentations.
- Practising alone gives no feedback. Normal transcription tools hide my mistakes because they clean up fillers and stutters.
- I want to work through a fixed bank of 150 topics over about 5 months and score every session with one rubric, so improvement is measurable.

### 1.2 Solution
A **local-only Windows desktop app** that:
1. Gives me the next unused topic from a 150-topic bank (no repeats until all are done), 3 minutes to research (1 minute in drill mode), then 5 minutes to speak.
2. Shows the recommended framing techniques for the topic's category while I research, and reads the technique plan I write as the first line of my notes.
3. Records me with the webcam and mic **natively** (no browser APIs).
4. Makes me review the recording in **3 passes** (Vinh Giang method): 🎧 audio only, 🎥 video only, 🎬 both, rating the 42 Marking Scheme items, ticking red flags and writing notes per pillar.
5. Transcribes my speech **exactly as spoken** with **CrisperWhisper** on my NVIDIA GPU.
6. Computes objective metrics, metric bands, the Timekeeper score and my manual pillar percentages in plain Rust code (no AI).
7. Exports one **Markdown report** plus the **session audio** as an evaluator pack.
8. Shows progress and topic coverage over time.

An AI evaluator outside the app (Marking Scheme Level 12) scores the AI pillars and the final total out of 100. **The app calls no LLM API and does not compute the final total.**

### 1.3 Core design principles
- **Measured** things (counts, timings, WPM, bands, Timekeeper) are computed by deterministic code and are always reproducible.
- **Judged** things (body language, voice, engagement) come from my own self-review on the Marking Scheme items.
- **Scored by AI** things (King, Minister, Scribe, AI halves of Queen and Princess, the total) happen outside the app, from the exported pack.
- **Rubric as config.** Items, red flags, techniques and bands live in `config/`, copied verbatim from the Marking Scheme. No rubric text is hardcoded in components.
- **Correctness first, look second.** The visual system in Section 15 still applies to every new screen and component.

---

## 2. Scope

### 2.1 In scope
- Native camera + mic capture with device selection, a pre-flight check and an optional framing guide
- Topic bank with cycles, category filter, limited skips, custom topics with a category, and repeat sessions
- Technique card and plan-line parsing during research
- 3-pass playback with the Marking Scheme checklists, red flags and per-pillar notes
- Verbatim transcription (CrisperWhisper, CUDA)
- Metrics engine, metric bands, Timekeeper, manual pillar % (Rust)
- Markdown report v3 and the evaluator pack (report + audio)
- History, progress charts, streak, topic coverage, focus carry-over with target items
- First-run setup (ASR environment + model download)
- Safe config upgrades
- Windows installer (NSIS, per-user)

### 2.2 Out of scope
- Any LLM API call
- Scoring the AI pillars (King, Minister, Scribe, AI halves of Queen and Princess) or the final /100 total
- The tracker artifact (it lives in Claude, outside the app)
- macOS, Linux, mobile
- Login, accounts, cloud, sync, telemetry
- Browser capture APIs (`getUserMedia`, `MediaRecorder`) — **forbidden**
- AI video analysis (posture, eye contact)
- Interview mode, GD simulator (Section 21)
- Docker, auto-update

---

## 3. User Flow

```
[First launch] → Setup screen (Section 7.5) → Home

[Home] → [Practice]
   → Device check: camera preview + mic level meter (pass/fail), framing guide toggle (G)
   → Topic: next unused bank topic (category filter, Skip up to the limit)
            or Write my own (text + required category)
            Research length: 3:00 (default) or 1:00 drill
   → Research 3:00 (camera preview on, NOT recording)
        • notes box, first line = technique plan  • technique card for the category
        • yesterday's focus and its target items
   → Count-in 3·2·1 (recording starts at the end of it)
   → Speak 5:00 (recording ON)
        • I = intro ended   • C = conclusion started   • Space or Esc = stop
        • Overtime allowed and tracked; hard cap 10:00 (enforced in Rust)
   → Saving (finalise file, extract wav + waveform)  ~2–5 s   ← topic is now "used"
   → Processing starts in background (transcribe → metrics → computed scores)
   → Pass 1 🎧 Audio only  → 17 items (Queen 13, Princess 4) + 7 red flags + Queen/Princess notes
   → Pass 2 🎥 Video only  → 14 items (Prince 13, Princess 1) + 7 red flags + Prince/Princess notes
   → Pass 3 🎬 Both        → 11 items (Queen 3, Prince 3, Princess 5) + 4 manual red flags
                              (+2 automatic) + Queen/Prince/Princess/General notes
   → Focus check: yesterday's focus → Yes / Partly / No (saved as skipped if there was none)
   → Summary: metrics, bands, Timekeeper, pillar %, transcript,
              Save evaluator pack…, tomorrow's focus (+ target items)
[History] → list → open any session (summary)
[Progress] → charts + streak + topic coverage
[Settings] → devices, video quality, practice options, ASR model, data folder
```

**Rules**
- Passes are strictly ordered. Pass N+1 unlocks only after Pass N is saved.
- Every item in a pass must be rated before it can be saved. Red flags and notes are optional.
- Transcript, metrics, bands, Timekeeper, auto red flags and pillar % are **hidden until Pass 3 is saved**.
- Once Pass 3 is saved and results are revealed, **Passes 1–3 become read-only**.
- The focus check always writes `focus_done` (`yes` / `partly` / `no`, or `skipped` when there was no previous focus).
- A bank topic counts as **used** once its take is saved (Saving step). Deleting that session returns the topic to the pool. Topics shown and skipped are not used.

---

## 4. Architecture

```
┌──────────────────────── GreenRoom.exe (Tauri 2)  ─────────────────────────┐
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
  %APPDATA%\com.akshattomar.greenroom\
    greenroom.db · config\ · asr-env\ · uv-cache\ · uv-python\ · models\ · logs\ · sessions\<id>\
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
| Installer | Custom NSIS script compiled with makensis (per-user), Section 23.4 |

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
- Hard cap: auto-stop at `max_recording_seconds` (600), **enforced in Rust** from `out_time_us` (stop with `q`, `recording://stopped {reason: "cap"}`). The UI only shows the warning 60 s before.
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
- Every `uv` call sets `UV_CACHE_DIR=<data>\uv-cache`, `UV_PYTHON_INSTALL_DIR=<data>\uv-python` and `UV_PYTHON_PREFERENCE=only-managed`, so nothing is written outside the app data folder.
- Models download into `%APPDATA%\...\models\` (set `HF_HOME` for the worker). Once the model is present, the worker always starts with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`. After setup the app works fully offline.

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
- **Ignored token**: `norm(token)` has no letter or digit (e.g. `-`, `...`, `—`). Ignored tokens are dropped before every metric, including pauses and speaking duration.
- **Content word**: not ignored and not a sound filler. (False starts count as content words.)

### 8.2 Metrics

| Metric | Definition |
|---|---|
| `speaking_duration_s` | `first_word.start` → `last_word.end` over all tokens. 0 if no words. |
| `start_delay_s` | 0 → `first_word.start` (silence before speaking) |
| `total_words` | count of content words |
| `wpm_overall` | `total_words / (speaking_duration_s / 60)`; 0 if duration is 0 |
| `wpm_by_minute` | for each 60 s bucket of the recording timeline `[0,60),[60,120),…`: content words whose `start` falls in it ÷ minutes of the bucket that overlap `[first_word.start, last_word.end]`. Buckets with no overlap are omitted. Silence before the first word and after the last word never lowers a bucket. |
| `um_uh_count` | count of sound fillers |
| `um_uh_per_min` | `um_uh_count / (speaking_duration_s / 60)` |
| `candidate_filler_counts` | map phrase → count. Greedy, **longest phrase first** over the normalised token sequence; tokens used by a match are not reused. Sound fillers are skipped when matching. |
| `candidate_fillers_per_min` | sum of counts ÷ speaking minutes |
| `repeat_count` | over content words with sound fillers removed: each token equal to the previous one adds 1 ("the the" = 1, "I I I" = 2, "the um the" = 1) |
| `false_start_count` | count of false-start tokens |
| `repeats_false_starts_per_min` | `(repeat_count + false_start_count) / (speaking_duration_s / 60)`; 0 if duration is 0 |
| `candidate_total` | sum of `candidate_filler_counts` |
| `long_pauses` | gaps `word[i+1].start − word[i].end > long_pause_seconds` (2.0), between words only. Store `{at_s: word[i].end, length_s}` |
| `long_pause_count`, `longest_pause_s`, `longest_pause_at_s` | from `long_pauses` (null if none) |
| `pauses_over_3s` | gaps longer than `pauses_over_seconds` (3.0), same rule as long pauses (hint for RF-A4) |
| `intro_duration_s` | `intro_mark − first_word.start` (null if no mark or marks invalid; clamp ≥ 0) |
| `conclusion_duration_s` | `last_word.end − conclusion_mark` (null if no mark or invalid; clamp ≥ 0) |
| `body_duration_s` | `speaking_duration_s − (intro or 0) − (conclusion or 0)` |
| `overtime_s` | `max(0, speaking_duration_s − target_seconds)` |
| `undertime_s` | `max(0, target_seconds − speaking_duration_s)` |

- All numbers rounded only at display/report time (1 decimal for rates and seconds).
- Thresholds come from `config/thresholds.json`. No magic numbers in code.
- Computed scores (bands, Timekeeper, auto flags) are in Section 10A.
- **Tests:** hand-made fixtures in `src-tauri/tests/fixtures/*.json` with expected outputs; every metric and every edge case above (empty list, single word, bracket fillers, "you know" vs "you", consecutive repeats across a filler, invalid marks) has a test. Target 100% line coverage of the metrics module.

### 8.3 Transcript segments
- Use the worker's `segments` when present. Otherwise split words into segments at sentence-ending punctuation or at gaps > 0.8 s.
- Each segment line: `[mm:ss] text` with every filler and repeat exactly as produced.

---

## 9. Filler Lists (editable config)

- `config/fillers_sound.json`: `um, umm, uh, uhh, er, erm, ah, hmm, mm, mhm, [UM], [UH]`
- `config/fillers_candidate.json`: `like, so, basically, actually, literally, right, okay, you know, I mean, kind of, sort of, just, honestly, obviously, anyway, yeah`
- Candidate fillers are only candidates ("I like this" is not a filler). The AI evaluator makes the final call.

---

## 9A. Topic Bank and Technique Guide

### 9A.1 `config/topics.json`
- A flat JSON array of `{ "id": "t001", "category": "Interview", "text": "…" }`. 150 entries ship in v3.
- `id` matches `^t\d{3}$`, is unique and is **never reused or renumbered**. New topics get new IDs at the end.
- `category` is exactly one of these 10, in this display order:
  `Interview`, `Technology`, `Current affairs`, `Politics & governance`, `Environment & nature`, `Social`, `Business & economy`, `Education & youth`, `Abstract`, `Proverbs & philosophy`.
- Validation at load: valid JSON, non-empty text, unique IDs, known categories. If the app-data copy is invalid, use the bundled copy and show the reason in Settings → Data and in `logs/app.log`.
- `docs/topics.md` is a readable copy for humans; the app never reads it.

### 9A.2 Cycles (no repeats until all topics are done)
- Every bank session stores `topic_id` and `topic_cycle`.
- `current_cycle` = highest `topic_cycle` among bank sessions, or 1 if none.
- `used` = distinct `topic_id` of existing sessions with `topic_source = 'bank'` and `topic_cycle = current_cycle`.
- `pool` = bank IDs not in `used`. If `pool` is empty, the next draw starts `current_cycle + 1` with the full bank.
- A draw picks uniformly at random from `pool`, restricted to the category filter if one is set. If the filtered pool is empty, show "All {category} topics are done in this cycle." with a **Show all categories** button.
- Topics added to `topics.json` later join the pool of the current cycle. Topics removed from the file are ignored.
- The random source is injectable so tests are deterministic.

### 9A.3 Offered topic, skips, custom and repeat topics
- The offered topic is persisted in settings (`offered_topic`: `{topic_id, skips_used, category_filter}`) so closing and reopening the app shows the same topic and does not reset the skip count. It is cleared when a session is saved.
- **Skip** (`R`) draws another topic from the pool. Limit: `max_topic_skips` per session (thresholds, default 2; `0` disables skipping). The button reads "Skip topic · 2 left" and is disabled at 0 left. Skipped topics stay in the pool. Changing the category filter redraws without using a skip.
- **Write my own** (`W`): text + a required category select (the 10 categories). Stored as `topic_source = 'custom'`, `topic_id = null`. Does not use a bank topic.
- **Practice again with this topic** (Summary): `topic_source = 'repeat'`, same `topic_id` and category, `repeat_of_session_id` = the original. Does not use a bank topic. The report says which session it repeats.
- Legacy sessions (made before v3) get `topic_source = 'legacy'`; if their text matches a bank topic (case-insensitive, trimmed) they also get that `topic_id`, but they never count as used.

### 9A.4 `config/techniques.json`
Copied verbatim from Marking Scheme Level 6:
```json
{
  "scheme_version": 1,
  "techniques": [
    { "id": "KWA", "stands_for": "Keyword Approach", "best_for": "…", "done_right": "…", "misuse": "…" }
  ],
  "categories": [
    { "category": "Interview", "opening": "Direct stance in one line", "body_primary": "VAP", "body_secondary": "SPELT (T, E)", "points": "PEEP", "note": "…" }
  ],
  "layering_rule": "KWA (opening) → one or two body frameworks (SPELT / VAP / POPBEANS / SCAMPER) → PEEP for every point → optional STARL as one example → conclusion"
}
```
- 7 techniques: KWA, SPELT, SCAMPER, POPBEANS, VAP, PEEP, STARL. 10 category rows matching 9A.1.
- Test: every topic category has a row; every technique ID is one of the 7.

### 9A.5 Plan line
- The plan line is the **first non-empty line** of the research notes. Format (Marking Scheme 1.2):
  `Plan: <opening> → <body technique(s)> → <point technique> | Stance: <one line>`
- Parse with `^\s*plan\s*:\s*(.+?)\s*\|\s*stance\s*:\s*(.+?)\s*$` (case-insensitive). `->` is accepted as well as `→`.
- `planned_techniques` = the 7 technique IDs found as whole words in the plan part (case-insensitive), in order of first appearance, no duplicates.
- Research screen shows a live line under the notes: done colour "Plan: KWA → SPELT + VAP → PEEP" when parsed, amber "Start your notes with: Plan: … | Stance: …" when not. **Never blocks** starting to speak.
- The notes placeholder shows the format and the example line from Marking Scheme 1.2.
- Plan line, stance and planned techniques are stored on the session at save time (`plan_line`, `stance`, `planned_techniques_json`) and go into the report.

---

## 10. Self-Review Checklists (Marking Scheme v1)

### 10.1 Scale
Ratings are **positive**: higher is better.

| Value | Label | Meaning (from Marking Scheme Level 2) |
|---|---|---|
| 0 | Missing | I did not do it, or did the opposite for most of the talk |
| 1 | Partly | I did it sometimes or inconsistently, or in one half only |
| 2 | Strong | I did it consistently and naturally through the talk |

There is no N/A. The scale help ("If unsure between two ratings, pick the lower one") is shown once at the top of each checklist panel as a faint line.

### 10.2 `config/checklists.json` (schema v2, replaces the v1 file)
```json
{
  "scheme_version": 1,
  "scale": [
    { "value": 0, "label": "Missing" },
    { "value": 1, "label": "Partly" },
    { "value": 2, "label": "Strong" }
  ],
  "pillars": [
    { "id": "queen", "label": "Queen — Delivery", "icon": "👸" },
    { "id": "prince", "label": "Prince — Body language", "icon": "🤴" },
    { "id": "princess", "label": "Princess — Audience engagement", "icon": "👧" }
  ],
  "passes": [
    {
      "pass": "audio",
      "title": "Pass 1 — Audio only",
      "instruction": "Listen with the screen covered or the waveform view. Judge only what you hear.",
      "items": [
        { "id": "A1", "pillar": "queen", "label": "Comfortable pace", "check": "…", "anchor_0": "…", "anchor_2": "…" }
      ],
      "red_flags": [
        { "id": "RF-A1", "label": "Apologised or undercut myself ('sorry', 'I'm not sure but…')", "auto": null }
      ],
      "notes": ["queen", "princess"]
    }
  ]
}
```
- Fill it **verbatim** from Marking Scheme Levels 3–5: `label` = the bold item name, `check` = "What to check", `anchor_0` / `anchor_2` = the 0 and 2 columns, `instruction` = the line under each Level heading.
- Notes per pass: audio → `queen`, `princess`; video → `prince`, `princess`; both → `queen`, `prince`, `princess`, `general`.
- `RF-C4` has `"auto": "speaking_under"`, `RF-C5` has `"auto": "speaking_over"` (Section 10A.4). All other red flags have `"auto": null`.
- **Config test (required):** pass item counts 17 / 14 / 11; pillar item counts Queen 16, Prince 16, Princess 10; IDs exactly A1–A17, B1–B14, C1–C11; red flags RF-A1–A7, RF-B1–B7, RF-C1–C6; every item has non-empty `check`, `anchor_0`, `anchor_2`; pillars per item match the Marking Scheme table "Manual item count per pillar".

### 10.3 Saving a pass
- All items rated → **Save and continue** enabled. Unrated rows show the tally bar and "Rate this" (unchanged from v2).
- Stored per pass: `ratings_json` (`{"A1": 2, …}`), `red_flags_json` (`["RF-A2", …]`, manual flags only), `notes_json` (`{"queen": "…", "princess": "…"}`), `self_score`, `scheme_version`.
- **Pass score** (Marking Scheme 9.2) = `round(100 × sum(ratings) ÷ (2 × item_count))`. Shown live in the panel header and saved.

### 10.4 Checklist panel behaviour
- Items are grouped under pillar headers in config order (e.g. Pass 1: "👸 Queen — Delivery" then "👧 Princess — Audience engagement").
- Each row can expand (click the label, or `D` on the focused row) to show **What to check**, **0 Missing:** anchor and **2 Strong:** anchor. Only one row is expanded at a time.
- Red flags sit below the items as a checkbox list headed "Red flags (tick if it happened at least once)". Space toggles the focused checkbox.
- Notes: one textarea per pillar listed in `notes`, labelled "Queen notes", "Princess notes" etc., placeholder "Add m:ss timestamps for anything the checklist doesn't cover."
- **Timestamp insert:** `Alt+T` inside any notes box inserts `[m:ss] ` at the cursor using the current player time.
- **Play/pause and seek while typing:** `Alt+P` toggles play/pause and `Alt+←`/`Alt+→` seek 5 s from anywhere on Review, including inside text boxes. Plain `Space` and `←`/`→` keep their v2 behaviour outside text boxes (and move the cursor inside text boxes).
- The panel scrolls internally; its header (pass title, `12/17 rated`, pass score) and footer (Save button) stay pinned.

### 10.5 After reveal
- **Manual pillar %** (Marking Scheme Level 9) = `100 × sum of that pillar's ratings across all passes ÷ (2 × item_count)`, 1 decimal. Computed for Queen (16 items), Prince (16), Princess (10).
- Shown on Summary and in the report only after Pass 3 is saved.

### 10.6 Focus items
- Tomorrow's focus has text plus optional **target item IDs** (any of the 42 manual IDs).
- In the next session, items whose IDs are in `previous_focus_item_ids` show a small "Focus" badge (cue colour, text, not colour only) on their row, and the Research screen lists them under "Yesterday's focus".

---

## 10A. Computed Scores (Rust, no AI)

All tables below live in `config/scoring.json`, copied from Marking Scheme Levels 8 and 9.1. No band numbers in code.

### 10A.1 Rounding before banding
- WPM is rounded to the nearest whole number (half up) before banding.
- Rates per minute are rounded to 1 decimal (half up) before banding.
- Speaking time for the Timekeeper uses whole seconds: `d = floor(speaking_duration_s)`.
- Intro and conclusion lengths use `floor` to whole seconds.

### 10A.2 Metric bands (0–4)
| Band | Input | Source |
|---|---|---|
| `pace` | rounded WPM | Level 8.1 |
| `um_uh` | um/uh per min | Level 8.2 column 1 |
| `repeats_false_starts` | (repeats + false starts) per min | Level 8.2 column 3 |
| `long_pauses` | long-pause count | Level 8.3 |

- The crutch-word band is **not** computed: candidate fillers need AI correction. The report shows the raw candidate rate and marks the band "AI corrects".
- Bands are `null` when there is no transcript or when processing finished with 0 words transcribed.

### 10A.3 Timekeeper (5 points, Level 9.1)
| Part | Rule |
|---|---|
| Duration (3) | `270 ≤ d ≤ 315` → 3 · `240–269` or `316–345` → 2 · `210–239` or `346–375` → 1 · else 0 |
| Intro (1) | marks valid, intro mark present, `15 ≤ floor(intro_duration_s) ≤ 60` |
| Conclusion (1) | marks valid, conclusion mark present, `15 ≤ floor(conclusion_duration_s) ≤ 60` |

`null` when there is no transcript. When processing finished with 0 words transcribed, Timekeeper is computed normally (`0/5`) and Summary/report display "No speech detected. Check the mic and the transcript." Missing or invalid marks score 0 for that part.

### 10A.4 Automatic red flags
- Uses the same whole-second duration `d = floor(speaking_duration_s)` as Timekeeper.
- `RF-C4` (ran out of content before 4:00) = `d < auto_flag_under_seconds` (240).
- `RF-C5` (went past 5:30) = `d > auto_flag_over_seconds` (330).
- When processing finished with 0 words transcribed (`d = 0`), `RF-C4` is `true` and `RF-C5` is `false`.
- Computed with the metrics. In Pass 3 they show as read-only rows with the note "Set automatically from measured speaking time after results are revealed". After reveal they show ticked or unticked.
- If processing failed, they are `n/a` in the report and `null` in the JSON.

---

## 11. Report Template v3

### 11.1 Template (keep exactly)
Any empty value becomes `n/a`. Durations as `m:ss`. Decimals as 1 decimal.

~~~markdown
# Green Room Session Report — {{date}} — Session #{{session_number}}

## Setup
- Mode: Solo speech
- Topic: {{topic}}
- Topic ID: {{topic_id}} | Category: {{topic_category}} | Source: {{topic_source_label}}
- Topic bank: cycle {{topic_cycle}}, {{topics_done}}/{{topics_total}} done | Skips used: {{topic_skips}}
- Research: {{research_length}} | Target: {{target_length}} | Actual speaking: {{speaking_duration}}
- Overtime: {{overtime}} | Undertime: {{undertime}}
- Marking scheme: v{{scheme_version}} | App: {{app_version}}
- Transcribed on: {{asr_device}} ({{asr_model}}) in {{asr_seconds}}s

## Technique plan
- Plan line: {{plan_line}}
- Planned techniques: {{planned_techniques}}
- Stance: {{stance}}
- Recommended for {{topic_category}}: Opening {{rec_opening}} · Body {{rec_body_primary}}, then {{rec_body_secondary}} · Points {{rec_points}}
- Category note: {{rec_note}}

## Research notes
{{research_notes}}

## Self-review (0 Missing · 1 Partly · 2 Strong)

### 🎧 Pass 1 — Audio only (pass score {{score_a}}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{{rows_a}}

Red flags: {{red_flags_a}}
- Queen notes: {{notes_a_queen}}
- Princess notes: {{notes_a_princess}}

### 🎥 Pass 2 — Video only (pass score {{score_b}}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{{rows_b}}

Red flags: {{red_flags_b}}
- Prince notes: {{notes_b_prince}}
- Princess notes: {{notes_b_princess}}

### 🎬 Pass 3 — Both (pass score {{score_c}}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
{{rows_c}}

Red flags: {{red_flags_c}}
Automatic: {{auto_flags}}
- Queen notes: {{notes_c_queen}}
- Prince notes: {{notes_c_prince}}
- Princess notes: {{notes_c_princess}}
- General notes: {{notes_c_general}}

## Manual pillar summary
| Pillar | Items | Raw | Manual % |
|---|---|---|---|
| 👸 Queen — Delivery | 16 | {{queen_raw}}/32 | {{queen_pct}} |
| 🤴 Prince — Body language | 16 | {{prince_raw}}/32 | {{prince_pct}} |
| 👧 Princess — Audience engagement | 10 | {{princess_raw}}/20 | {{princess_pct}} |

Lowest-rated items: {{lowest_items}}

## Measured metrics (computed by code)
- Words per minute: {{wpm_overall}} | by minute: {{wpm_by_minute}}
- um/uh: {{um_uh_count}} ({{um_uh_per_min}}/min)
- Candidate fillers (raw, before AI correction): {{candidate_total}} ({{candidate_fillers_per_min}}/min) — {{candidate_filler_breakdown}}
- Repeats: {{repeat_count}} | False starts: {{false_start_count}} | Combined: {{repeats_false_starts_per_min}}/min
- Long pauses (>2s): {{long_pause_count}} | Longest: {{longest_pause_s}}s at {{longest_pause_at}} | Over 3s: {{pauses_over_3s}}
- Long pause times: {{long_pause_list}}
- Start delay: {{start_delay}}
- Sections: intro {{intro_duration}}, body {{body_duration}}, conclusion {{conclusion_duration}}{{marks_note}}

## Computed scores (Marking Scheme Levels 8 and 9.1)
| Measure | Value | Band (0–4) |
|---|---|---|
| Pace (WPM) | {{wpm_rounded}} | {{band_pace}} |
| um/uh per min | {{um_uh_per_min}} | {{band_um_uh}} |
| Repeats + false starts per min | {{repeats_false_starts_per_min}} | {{band_repeats_false_starts}} |
| Long pauses | {{long_pause_count}} | {{band_long_pauses}} |
| Crutch words per min | {{candidate_fillers_per_min}} raw | AI corrects |

Timekeeper: {{tk_total}}/5 (duration {{tk_duration}}/3, intro {{tk_intro}}/1, conclusion {{tk_conclusion}}/1)

## Trend (last 7 processed sessions, oldest → newest)
| Metric | Trend |
|---|---|
| um/uh per min | {{trend_um_uh}} |
| Candidate fillers per min (raw) | {{trend_candidates}} |
| Repeats + false starts per min | {{trend_repeats}} |
| WPM | {{trend_wpm}} |
| Long pauses | {{trend_pauses}} |
| Queen manual % | {{trend_queen}} |
| Prince manual % | {{trend_prince}} |
| Princess manual % | {{trend_princess}} |
| Timekeeper | {{trend_timekeeper}} |

## Yesterday's focus
- Focus: {{previous_focus}}
- Target items: {{previous_focus_items}}
- Worked on it: {{focus_done}} — {{focus_note}}

## Transcript (verbatim, timestamps every sentence)
{{transcript_with_timestamps}}

## Data for evaluator
```json
{{evaluator_json}}
```
~~~

### 11.2 Field rules
- `topic_source_label`: `Bank`, `Custom`, `Repeat of session #N`, `Legacy`.
- `research_length`, `target_length`: from the session (`1:00` in drill mode), not hardcoded.
- Rating rows: `| A1 | Queen | Comfortable pace | Strong (2) |`. Labels `Missing (0)`, `Partly (1)`, `Strong (2)`. Row order = config order.
- Red flags: `RF-A2 Opened with 'So, my topic is…' or a filler; RF-A4 Blanked for more than 3 seconds` (ID + label, `; ` separated), or `none`.
- `auto_flags`: `RF-C4 no, RF-C5 yes` style, or `n/a` without a transcript.
- Empty notes → `none`.
- `lowest_items`: every item rated 0 (ID + label, comma separated); if none, every item rated 1, max 5 in config order; if all are 2, `none`.
- `marks_note`: empty normally, ` (marks out of order, sections not measured)` when `marks_invalid`, ` (no marks pressed)` when both marks are missing.
- `long_pause_list`: `0:42 (2.6s), 3:10 (4.1s)` or `none`.
- Candidate breakdown: `like 4, so 3, you know 2` sorted by count desc, then alphabetically; `none` if empty.
- Trend cells: values joined by ` → `, using up to the last 7 **processed** sessions including this one (`trend_sessions`). Metric rows include legacy sessions; pillar and Timekeeper rows use only v3 sessions, so they can be shorter.
- Pillar % and `lowest_items` are `n/a` if the review is incomplete.

### 11.3 `evaluator_json`
Pretty-printed with 2 spaces. Every key always present; use `null` (never `"n/a"`) for missing values. Numbers rounded to 1 decimal except counts and bands.

```json
{
  "schema_version": 1,
  "app_version": "3.0.0",
  "scheme_version": 1,
  "session_number": 12,
  "date": "2026-12-08",
  "topic_id": "t054",
  "topic": "Reservation: caste-based or economic criteria?",
  "category": "Politics & governance",
  "topic_source": "bank",
  "repeat_of_session_number": null,
  "topic_cycle": 1,
  "research_seconds": 180,
  "target_seconds": 300,
  "technique": {
    "plan_line": "Plan: KWA → VAP + SPELT → PEEP | Stance: …",
    "planned": ["KWA", "VAP", "SPELT", "PEEP"],
    "stance": "…",
    "recommended": { "opening": "KWA (define the term neutrally)", "body_primary": "VAP", "body_secondary": "SPELT (P, L, S)", "points": "PEEP" }
  },
  "items": { "manual": { "A1": 2, "A2": 1 } },
  "pass_scores": { "audio": 71, "video": 64, "both": 59 },
  "red_flags": ["RF-A2", "RF-C5"],
  "manual_pct": { "queen": 62.5, "prince": 56.3, "princess": 50.0 },
  "metrics": {
    "wpm": 142.3,
    "um_uh_per_min": 3.1,
    "real_crutch_per_min": null,
    "candidate_crutch_per_min_raw": 4.6,
    "repeats_false_starts_per_min": 1.2,
    "long_pauses": 3,
    "pauses_over_3s": 1,
    "speaking_seconds": 301.4,
    "intro_seconds": 38.0,
    "conclusion_seconds": 41.2,
    "marks_invalid": false
  },
  "bands": { "pace": 4, "um_uh": 2, "repeats_false_starts": 2, "long_pauses": 2 },
  "timekeeper": { "duration": 3, "intro": 1, "conclusion": 1, "total": 5 },
  "previous_focus": { "text": "…", "item_ids": ["A6"], "done": "partly", "note": "…" }
}
```
- `red_flags` includes ticked manual flags and auto flags that are true, sorted by ID.
- When there was no previous focus, `previous_focus.text`, `item_ids`, `done` and `note` are all `null` (`item_ids` is `null`, not `[]`). When there was a previous focus, `done` is `"yes"`, `"partly"` or `"no"`.
- Key names match the tracker record fields in Marking Scheme Level 10 B where they overlap.

### 11.4 Files, buttons and the evaluator pack
- File name: `S{session_number:03}_{YYYY-MM-DD}_{topic_id or "custom"}_report.md` (e.g. `S012_2026-12-08_t054_report.md`). Also saved inside the session folder as `report.md`.
- **Save evaluator pack…** (primary button on Summary): native folder picker → writes:
  1. `S012_2026-12-08_t054_report.md`
  2. `S012_2026-12-08_t054_audio.mp3` — from `recording.mp4`: mono, 44.1 kHz, 64 kbps, `libmp3lame`. Created once and cached as `sessions/<id>/audio.mp3`. If the encoder is missing, fall back to `…_audio.m4a` with `-c:a copy`.
  3. `MARKING_SCHEME.md` — only if Settings → Practice → "Include marking scheme in evaluator pack" is on (default off). Bundled from `docs/MARKING_SCHEME.md`.
  Then a toast "Evaluator pack saved" and an **Open folder** action. The last folder used is remembered.
- Other buttons stay: **Copy report**, **Save .md…**, **Open folder**.
- Status becomes `exported` after the pack is saved, the report is saved or the report is copied.
- Legacy sessions: report export is disabled with the note "Made with the old checklist. Not compatible with Marking Scheme v1."
- Snapshot tests with `insta` on two fixtures: a full bank session, and a custom session with no marks and failed processing (checks every `n/a`/`null` path). Test that no `{{` remains and the JSON block parses.

---

## 12. Data Model (SQLite)

Migration 1 (v2) stays untouched. v3 adds **migration 2**. Never edit a released migration.

**sessions** (v2 columns unchanged, plus)
| Column | Type |
|---|---|
| topic_id | TEXT NULL (`t001`…; null for custom and unmatched legacy) |
| topic_source | TEXT NOT NULL DEFAULT `legacy`: `bank`, `custom`, `repeat`, `legacy` |
| topic_cycle | INTEGER NULL (bank sessions only) |
| topic_skips | INTEGER NOT NULL DEFAULT 0 |
| repeat_of_session_id | TEXT NULL FK sessions(id) ON DELETE SET NULL |
| scheme_version | INTEGER NOT NULL DEFAULT 0 (0 = legacy v2 checklist, 1 = Marking Scheme v1) |
| plan_line, stance | TEXT NULL |
| planned_techniques_json | TEXT NOT NULL DEFAULT `[]` |
| previous_focus_item_ids_json | TEXT NOT NULL DEFAULT `[]` (copied at creation from the latest session's `next_focus_item_ids_json`) |
| next_focus_item_ids_json | TEXT NOT NULL DEFAULT `[]` |

- `focus_done` now allows `yes`, `partly`, `no`, `skipped`.
- `research_seconds` (already present) now stores the real value (180 or 60).
- Migration 2 backfills `topic_id` for legacy rows by matching text to the bank (case-insensitive, trimmed).
- Index: `CREATE INDEX idx_sessions_topic ON sessions(topic_source, topic_cycle, topic_id)`.

**reviews** (plus)
| Column | Type |
|---|---|
| red_flags_json | TEXT NOT NULL DEFAULT `[]` |
| notes_json | TEXT NOT NULL DEFAULT `{}` |
| scheme_version | INTEGER NOT NULL DEFAULT 0 |

The v2 `notes` column stays for legacy rows; v3 writes `notes_json` and leaves `notes` empty.

**metrics**: `metrics_json` now also holds `computed` = `{bands, timekeeper, auto_flags}` (Section 10A). Recomputed on Retry.

**settings** keys added: `offered_topic`, `config_hashes`, `include_scheme_in_pack`, `framing_guide_default`, `last_pack_folder`, `config_upgrade_notice`.

**Status rules**: unchanged from v2 (`recorded` → `processing` → `processed`/`error` → `reviewed` → `exported`).

**Files per session** (`sessions/<id>/`): `recording.mp4`, `audio.wav`, `peaks.json`, `transcript.json`, `report.md`, `audio.mp3` (created on first pack export).

**Delete session**: moves the folder to the Recycle Bin and deletes its rows (unchanged). A deleted bank session frees its topic in that cycle.

**Delete legacy sessions** (Settings → Data): one confirmation dialog listing the count, then deletes all `scheme_version = 0` sessions the same way.

---

## 13. Rust Command API (Tauri commands)

v2 commands stay unless changed here. All return `Result<T, AppError>`.

| Command | Purpose |
|---|---|
| `get_rubric()` | checklists, techniques and scoring config as typed JSON (the UI never imports config files directly in Tauri mode) |
| `get_topic_state()` | `{cycle, done, total, per_category: [{category, done, total}], offered: {topic, skips_used, skips_left, category_filter} }` |
| `draw_topic(category_filter, is_skip)` | draws per 9A.2–9A.3, enforces the skip limit, persists `offered_topic` |
| `stop_recording(input)` | input now also has `topic_source`, `topic_id`, `custom_category`, `repeat_of_session_id`, `research_seconds`; Rust reads skips from `offered_topic`, parses the plan line, assigns the cycle, clears `offered_topic` |
| `save_review(id, pass, ratings, red_flags, notes)` | `notes` is `{pillar: text}`; validates IDs against the rubric, completeness, order, read-only after reveal |
| `save_focus_check(id, done, note)` | `done` ∈ `yes`/`partly`/`no`/`skipped` |
| `set_next_focus(id, text, item_ids)` | item IDs validated against the 42 |
| `get_results(id)` | now includes `computed` and `manual_pct`; still `locked` before Pass 3 |
| `save_evaluator_pack(id)` | folder dialog, writes files per 11.4, returns paths |
| `delete_legacy_sessions()` | Recycle Bin, returns count |
| `get_progress()` | adds pillar %, Timekeeper and topic coverage series |

Mock API (`VITE_API=mock`) implements every new command with realistic data: one finished v3 session, one in-review session, one legacy session, cycle 1 with 37/150 done.

---

## 14. Folder Structure

```
greenroom/
├─ SPEC.md                    this file (v3)
├─ README.md
├─ docs/
│  ├─ MARKING_SCHEME.md       rubric (bundled as a resource for the evaluator pack)
│  ├─ topics.md               readable topic list
│  ├─ PROGRESS.md             build log, phase gates, manual checks
│  └─ screenshots/
├─ legacy/                    v1 web app, reference only, never imported
├─ config/                    defaults, bundled as resources, copied to %APPDATA% (Section 16.1)
│  ├─ thresholds.json  topics.json  checklists.json  techniques.json  scoring.json
│  └─ fillers_sound.json  fillers_candidate.json
├─ src/                       React UI (same layout as v2)
├─ src-tauri/                 Rust core (same layout as v2; new modules: topics/, scoring/, pack/)
└─ asr/                       Python worker
```

`thresholds.json` (v3, v2 keys unchanged plus):
```json
{
  "research_seconds_options": [180, 60],
  "max_topic_skips": 2,
  "pauses_over_seconds": 3.0,
  "auto_flag_under_seconds": 240,
  "auto_flag_over_seconds": 330
}
```

`scoring.json` (copied from Marking Scheme Levels 8 and 9.1):
```json
{
  "scheme_version": 1,
  "pace_bands": [
    { "score": 4, "ranges": [[130, 160]] },
    { "score": 3, "ranges": [[120, 129], [161, 175]] },
    { "score": 2, "ranges": [[110, 119], [176, 190]] },
    { "score": 1, "ranges": [[100, 109], [191, 200]] }
  ],
  "um_uh_max_per_band": [1.0, 2.0, 4.0, 6.0],
  "repeats_false_starts_max_per_band": [0.5, 1.0, 2.0, 3.0],
  "crutch_max_per_band": [2.0, 4.0, 6.0, 9.0],
  "long_pause_bands": [
    { "score": 4, "max": 1 }, { "score": 3, "max": 2 }, { "score": 2, "max": 4 }, { "score": 1, "max": 6 }
  ],
  "timekeeper": {
    "duration": [
      { "points": 3, "ranges": [[270, 315]] },
      { "points": 2, "ranges": [[240, 269], [316, 345]] },
      { "points": 1, "ranges": [[210, 239], [346, 375]] }
    ],
    "section_min_seconds": 15,
    "section_max_seconds": 60
  }
}
```
- `*_max_per_band` lists are the upper limits for scores 4, 3, 2, 1 in that order; above the last value scores 0.
- Ranges are inclusive. Anything not matched scores 0.
- `crutch_max_per_band` is stored for completeness and future use; v3 does not band raw candidates.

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
│ Green    │  Screen title                    [actions] │
│ Room     │                                            │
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
| SegmentedRating | 3 segments `Missing` `Partly` `Strong` with 0/1/2 shown as small faint digits. Selected: Missing → tally tint, Partly → amber tint, Strong → done tint (16% fill + 1 px solid border of that colour, text stays `--text`). Full keyboard: Tab reaches the group, 0/1/2 set (`←`/`→` seek the player, `D` toggles details). `role="radiogroup"`. |
| ChecklistRow | 48 px min height. Left: item ID (12, faint, tabular) + label (14) + optional "Focus" badge. Right: SegmentedRating. Focused row: surface-2 + 2 px cue bar left. Unrated-on-save: tally bar + "Rate this" helper text. Expanded: below the row, "What to check" (14, muted) and the two anchors labelled "0 Missing:" and "2 Strong:" (14). |
| PillarHeader | 32 px, pillar icon + label (12, 500, muted) + `n/m rated` on the right. |
| RedFlagList | Heading line + checkbox rows (40 px, 14 px label, ID faint). Checked: tally border box with check. Auto rows: disabled, label plus "Automatic" chip and helper text. |
| NotesGroup | One labelled textarea per pillar, min 72 px, grows to 200 px then scrolls; `Alt+T` timestamp insert. |
| TechniqueCard | Panel: "Recommended for {category}" then four rows (Opening, Body, Then, Points) and the category note; each technique ID is a Kbd-style chip whose tooltip shows "stands for" and "done right". Collapsible. |
| ItemMultiSelect | Searchable list of the 42 items, chips with ID + label, max 3 selected. |
| CoverageRow | Category label, 6 px bar, `done/total` tabular. |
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

**Home** — Title "Practice speaking. Review honestly." (28). Primary button **Start practice** (Kbd `Enter`). Row of 4 MetricTiles: Streak (`4 days`), Topics done (`37/150`, sub-label "Cycle 1"), Last Timekeeper (`4/5`), Last um/uh per min. Panel "Yesterday's focus" showing the latest `next_focus` and its target item IDs with labels, or "No focus yet. Add one after your next review." Last 3 sessions as compact rows linking to Summary.

**Practice → Device check** — Left: Stage (16:9, max 720 px wide) with live preview. Right: camera select, mic select, LevelMeter, line "Say something — the bar should move into green." Status line per device: done check "Camera ready" / tally "No camera found". Toggle **Framing guide** (`G`): thin `--border-strong` overlay lines on the stage — a horizontal eye line at one third from the top, a vertical centre line, and the caption "Head to waist in frame, lens at eye level" on the scrim. The guide is never recorded. Default from Settings. Primary **Continue** (disabled until preview frames arrive and mic level has exceeded −40 dBFS once). If NVENC failed, faint note "Using CPU encoding".

**Practice → Topic** — Category pills above (All + the 10 categories, horizontally scrollable at 1100 px). Then category (14, muted) and topic ID (12, faint, tabular), then topic text (40/600, left aligned, max 28ch). Line "Topic bank: 37/150 done · cycle 1" (12, muted). Research length segmented: `3:00` / `1:00 drill`. Buttons: **Skip topic · 2 left** (`R`, disabled at 0), **Write my own** (`W`, opens inline input plus a required category select, Enter to use), **Start research** (`Enter`). Repeat sessions show "Repeat of session #N" instead of the skip button.

**Practice → Research** — Top: topic (20/600) with category and ID. Left column: TimerDisplay 96 px + TimeBar; small Stage preview (320 px) with LevelMeter under it. Right column, top to bottom: notes textarea (flex; placeholder shows the plan format and example), the plan-line status line (9A.5), **TechniqueCard** (collapsible with `K`, open by default), and "Yesterday's focus" (text + target items) if any. Button **Start speaking now** (`S`). At 0:00 the count-in starts automatically.

**Practice → Count-in** — unchanged.

**Practice → Speak** — unchanged.

**Saving** — unchanged.

**Review** — Header: topic + session number + StatusChip. Three columns: Stepper rail (200 px) | player (flex) | checklist panel (440 px). Player unchanged from v2 except the hint line: "Alt+P play/pause · ←/→ 5 s · ↑/↓ choose item · 0/1/2 rate · D details · Alt+T timestamp". Checklist panel per Section 10.4. Pass 3 button: **Save and reveal results**. After reveal, passes are read-only with "Locked after results were revealed".

**Focus check** — Panel: yesterday's focus text and target items, segmented **Yes / Partly / No**, note field, **Finish review**. If there was no previous focus: "No focus from last time." and **Finish review** saves `skipped`.

**Summary** — Header: topic, category, topic ID, date, session number. Strip 1 (MetricTiles, wraps): WPM, um/uh per min, Candidate fillers per min (raw), Repeats + false starts per min, Long pauses (+ longest, + over 3 s), Speaking time (+ over/under), Sections. Strip 2 "Computed scores": four band tiles (Pace, um/uh, Repeats, Pauses) showing `3/4`, plus a Timekeeper tile `4/5` with its three parts underneath. Strip 3 "Manual pillars": Queen %, Prince %, Princess % and the three pass scores. Below: two columns — player (Stage, 60%) and transcript (40%, scrolls, follows playback). Bottom bar pinned: "Tomorrow's focus" input (placeholder "Paste the focus from your evaluator") + **Target items** multi-select (searchable by ID or label, chips show `A6 Purposeful pauses`) + **Save focus**; then **Save evaluator pack…** (primary), **Copy report**, **Save .md…**, **Open folder**, and ghost **Practice again with this topic**. If processing isn't done: StatusChip and skeleton tiles (no shimmer). Legacy sessions: no computed or pillar strips, export buttons disabled with the legacy note.

**History** — Table: #, Date, Topic ID, Topic (truncate with tooltip), Category, Length, um/uh per min, WPM, Timekeeper, Status. Category filter pills above. Legacy rows show a faint "Legacy" label in Status. Row hover surface-2, click opens Summary. Row menu: Open folder, Delete. Empty: "No sessions yet." + **Start practice**.

**Progress** — Tiles: Streak, Sessions this week, Topics done (`37/150 · cycle 1`). Charts in a 2-column grid: um/uh per min, Candidate fillers per min (raw), Repeats + false starts per min, WPM (with the 130–160 "Comfortable range" band), Long pauses, Timekeeper (0–5), **Manual pillars** (three lines: Queen `--cue`, Prince `--violet`, Princess `--amber`, each labelled at its last point, not by colour alone). Pillar and Timekeeper charts use v3 sessions only. Panel **Topic coverage**: one row per category with a 6 px horizontal bar (`--cue` on `--surface-2`) and `done/total`. Fewer than 2 sessions: EmptyState "Charts appear after two sessions."

**Settings** — Sections: Devices (camera, mic, resolution 720p/1080p, fps 30, framing guide default), Practice (max topic skips 0–5, include marking scheme in evaluator pack), Recording (encoder + Re-check), Transcription (model size with VRAM note, device, **Test transcription**), Data (folder path, **Open data folder**, **Open config folder**, config upgrade notice if any, **Delete legacy sessions**), About (version, links to the docs on GitHub).

**Setup** — Section 7.5 as a vertical step list with progress bars and sizes; **Skip for now** ghost button.

**Gallery** (dev only, `/gallery`) — every component in every state, including the new ones.

### 15.7 Copy rules
- Plain verbs, sentence case, no exclamation marks, no emoji in UI text except the 🔥 streak, pass icons 🎧 🎥 🎬 and the pillar icons 👸 🤴 👧.
- The product name is written "Green Room" (two words) in all UI text.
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
- All shortcuts listed in a "Keyboard shortcuts" dialog (`?`), including the v3 ones (`G`, `K`, `Alt+P`, `Alt+←`/`Alt+→`, `Alt+T`, `D` details).

### 15.10 Do not
- No gradients as decoration (the stage scrim is the only gradient).
- No drop shadows on panels or cards.
- No identical card grid for everything; use rows and tables where content is a list.
- No ALL-CAPS eyebrow labels, no `A · B · C` meta strings in headings, no `→` appended to button text, no monospace.
- No centred layouts for content screens.
- No placeholder lorem ipsum; use real copy from this section.
- No default component-library look; if shadcn/ui or Radix is used for behaviour, restyle fully with tokens.

### 15.11 Visual QA loop (required in Phase E, recommended earlier)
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
- **Security:** asset protocol scope limited to `sessions/`; Tauri capabilities grant only the commands the UI uses; the only child processes are the bundled `ffmpeg` and `uv` (and the Python worker uv creates), started through `std::process`; no Tauri shell plugin.
- **Windows only:** target `x86_64-pc-windows-msvc`; no cross-platform code paths needed.
- **No build-machine paths:** the release binary must not contain paths to the repo or the developer's folders (no `env!("CARGO_MANIFEST_DIR")` lookups at runtime).

### 16.1 Config upgrades
- Bundled config files are the defaults. On each start, for each file: compare the app-data copy's SHA-256 with the hash recorded in settings `config_hashes` when Green Room last wrote it.
  - Recorded hash matches (user didn't edit) and the bundled file differs → overwrite, record the new hash.
  - Recorded hash differs (user edited) and the bundled file differs → keep the user's file, write the bundled one next to it as `<name>.new.json`, set `config_upgrade_notice` (shown in Settings → Data).
  - No recorded hash (first v3 start after v2) → copy the whole `config/` folder to `config/backup-v2/`, then overwrite every file with the bundled version and record hashes.
- Any config file that fails validation falls back to the bundled copy with a notice. The app never starts with a broken rubric.

---

## 17. Testing

v2 tests stay green. v3 adds:

| Area | Tests |
|---|---|
| Config | `checklists.json` counts and IDs (10.2); `techniques.json` covers every category; `scoring.json` ranges have no gaps or overlaps between 0 and 400 WPM; `topics.json` has 150 unique IDs in the 10 categories |
| Topic bank | Draw never returns a used topic; cycle rolls over when the pool is empty; category filter with an empty pool; skip limit (0, 1, 2); offered topic survives restart; deleting a session frees its topic; custom and repeat sessions don't use topics; legacy text matching |
| Plan line | Valid line, `->` arrows, mixed case, no plan, plan without stance, duplicate techniques, unknown words ignored |
| Metrics | Fixtures with non-trivial expected values for `wpm_overall`, `wpm_by_minute` (3+ buckets, partial last bucket, leading silence), `um_uh_per_min`, `candidate_fillers_per_min`, `repeats_false_starts_per_min`, `pauses_over_3s`, punctuation-only tokens, "you know" vs "you". 100% line coverage of `metrics/` and `scoring/`, measured with `cargo llvm-cov` and recorded in PROGRESS.md |
| Bands and Timekeeper | Every band boundary (e.g. WPM 129.4 → 129 → 3, 129.5 → 130 → 4; d = 269, 270, 315, 316, 375, 376); intro/conclusion 14, 15, 60, 61 s; invalid and missing marks |
| Pillar % and pass score | Hand-computed fixture for all 42 ratings |
| Review rules | Unknown item IDs rejected; red flag IDs validated against the pass; auto flags can't be set manually |
| Report | Two `insta` snapshots (11.4); JSON block parses and has every key |
| Evaluator pack | File names; mp3 created once and reused; m4a fallback when the encoder is missing (mock the encoder check) |
| Migration | v2 database fixture → migration 2 → legacy rows correct, topic IDs backfilled, app opens |
| Config upgrade | Untouched v2 config is replaced and backed up; user-edited file is kept and `.new.json` written |
| Rename | v2 data folder fixture is migrated to the Green Room data folder (Section 23.3) |
| UI logic | Vitest for rating colours, pillar grouping, timestamp insert, skip button state, plan-line status |
| Manual | See Section 18 "Needs Akshat" list |

---

## 18. Phases, Tasks and Acceptance Criteria

**Gate rules (read first)**
- A phase is **Pass** only when every gate item is met. Anything that needs a human (camera, real speech, clean account) is listed under "Needs Akshat" in PROGRESS.md, and the phase is marked **Pass (pending manual)**, never plain Pass.
- Commit and push at the end of every phase. Update PROGRESS.md with what was done, test counts, and anything skipped with the reason.
- Never weaken a test to make it pass. If a spec rule seems wrong, stop and ask.

### Phase A — Fix v2 release blockers
1. `scripts/build-installer.ps1` builds with `cargo build --release --features tauri/custom-protocol` (or `npx tauri build --no-bundle`). Without it the exe loads `devUrl`.
2. Remove the `CARGO_MANIFEST_DIR` fallback from `resolve_sidecar_path`.
3. Every `uv` call sets `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR` (both under the app data folder) and `UV_PYTHON_PREFERENCE=only-managed`. After the model is downloaded, the worker runs with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`.
4. Enforce `max_recording_seconds` in Rust capture (stop with `q`, reason `cap`), not only in the UI.
5. Remove `tauri-plugin-shell` and its capability (sidecars run through `std::process`). Pin `tokio` and `tempfile` to exact versions.
- **Gate:** with no dev server running, the release exe shows the UI; renaming the repo's `src-tauri/binaries` folder does not affect the installed app; a fresh setup leaves nothing in `%LOCALAPPDATA%\uv` or `%APPDATA%\uv`; a forced 10:00 cap test (temporarily set to 20 s in config) stops in Rust.

### Phase B — Rename, config, topic bank, data
- Rename to Green Room (Section 23) including the data folder migration.
- Config files of Section 14; config upgrade (16.1); `get_rubric`.
- Migration 2; legacy handling; topic bank (9A.1–9A.3) with `get_topic_state` / `draw_topic`.
- **Gate:** all Config, Topic bank, Migration, Config upgrade and Rename tests pass; an existing v2 data folder opens in Green Room with its sessions shown as legacy.

### Phase C — Practice flow and review v3
- Topic screen (categories, skip, custom with category, research length), Research screen (technique card, plan-line status, yesterday's focus items), framing guide.
- Checklist panel per Section 10 (grouping, expand, red flags, notes per pillar, `Alt+T`, `Alt+P`, focus badges); positive scale colours; focus check Yes / Partly / No; `set_next_focus` with items.
- **Gate:** a mock session goes through all 3 passes with 42 ratings, red flags and notes saved and reloaded exactly; passes lock after reveal; review rules tests pass.

### Phase D — Metrics, computed scores, report, pack
- Metric fixes and additions (Section 8); bands, Timekeeper, auto flags, pillar % (10A, 10.5).
- Report v3 and evaluator pack (Section 11).
- **Gate:** all Metrics, Bands, Pillar, Report and Pack tests pass; coverage numbers recorded; a real recorded take produces a pack whose mp3 plays and whose JSON parses.

### Phase E — Summary, Home, History, Progress, Settings and QA
- Screen changes in Section 15.6; Gallery shows every new component in every state.
- Run the Section 15.11 visual QA loop at 1280×800 and 1100×720 with the mock data; replace `docs/screenshots/`.
- **Gate:** QA checklist passes on every screen at both sizes, including Pass 1 with 17 rows at 1100×720.

### Phase F — Documentation, installer and release
- Documentation set in Section 24.
- Version `3.0.0` everywhere (`Cargo.toml`, `package.json`, `tauri.conf.json`, About screen, report).
- Installer per Section 23.4; `SHA256SUMS.txt`.
- GitHub Release `v3.0.0` with installer, checksums and release notes from CHANGELOG. Edit the `v2.0.0` release notes to say it is broken (dev-mode build) and point to v3.0.0.
- **Gate:** installer runs on this machine with no dev server and no repo access needed; docs checklist (24.3) passes. Clean-account install goes to "Needs Akshat".

### Needs Akshat (manual checks, listed in PROGRESS.md)
1. Clean Windows 11 user account: install, first-run setup, one full session, evaluator pack.
2. 5:00 take with a visible clap on `I` and `C`: A/V sync and marks within ±200 ms.
3. Unplug the camera mid-take: notice shown, partial take reaches Review.
4. One real 5-minute transcription: fillers and repeats visible, metrics look right.
5. Upgrade test: install v3 over the v2 install, confirm old sessions open as legacy.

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
| Candidate fillers over-counted | Labelled as candidates; the AI evaluator corrects the count |
| Self-review bias | Results hidden until Pass 3; passes locked after reveal |
| Cherry-picking easy topics | Cycles, skip limit, skips recorded in the report |
| Rubric drift between doc and app | Config copied verbatim; config tests check counts and IDs |
| Upgrade loses data | Migration 2 tested on a v2 fixture; v2 data folder copied, never deleted |
| Self-ratings too generous | Scheme rule "pick the lower one" shown in the panel; evaluator calibration check |

---

## 20. Daily Practice Loop (outside the app)

1. Do a session in Green Room and click **Save evaluator pack…**.
2. Open the evaluator chat, attach `MARKING_SCHEME.md`, the report and the audio file, and paste the evaluator prompt from Marking Scheme Level 12.
3. The evaluator scores the session out of 100 and returns a coaching report and a tracker JSON record.
4. Paste the tracker JSON into the tracker artifact.
5. Paste the evaluator's focus into **Tomorrow's focus** and pick its target item IDs.

The old v2 coach prompt is retired.

---

## 21. Future Phases (do NOT build now)

- **Interview mode:** question bank (HR, behavioural/STAR, resume-based, CS fundamentals), TTS questions, one recording per answer, same review and report pipeline.
- **Local analysis:** pitch/volume variation (monotone detection) and MediaPipe face tracking (gaze/head movement) as extra measured metrics.
- **GD simulator:** 3 AI contestants, interruption by keypress, 8-minute timed discussion.
- **In-app tracker import:** paste the evaluator's tracker JSON into Green Room to chart total scores locally.

Keep capture, review flow, ASR worker, rubric config and report generator modular so these can reuse them.

---

## 22. Lessons (do not repeat)

| # | Issue | Rule |
|---|---|---|
| 1 | Focus step never completed when there was no previous focus | Always save `focus_done` (`skipped` allowed) |
| 2 | Focus carry-over not wired | Copy latest `next_focus` and its item IDs at session creation |
| 3 | Earlier passes editable after later ones | Lock all passes after results are revealed |
| 4 | Whole recording held in RAM | ffmpeg writes fragmented MP4 straight to disk |
| 5 | Status stuck at recorded/reviewed | Full status rules in Section 12 |
| 6 | Hotkey marks not validated | `marks_invalid` flag |
| 7 | Research timer started before the camera was ready | Research timer starts after preview frames arrive |
| 8 | Research notes discarded | Saved and included in the report |
| 9 | 10-minute cap undocumented | In spec and config, enforced in Rust |
| 10 | No font set | Inter everywhere |
| 11 | Camera disconnect not handled | Section 5.4 disconnect handling |
| 12 | No delete / re-record | Delete to Recycle Bin; "Practice again with this topic" |
| 13 | Spec stack partly ignored | Follow Section 4.1 exactly; ask before changing |
| 14 | Builder stopped after M1 | Build all phases; each gate must pass |
| 15 | v2 installer built without `custom-protocol`, so it loaded the dev server | Build with the feature; test the exe with no dev server running |
| 16 | v2 phases marked Pass while gate items were untested | "Pass (pending manual)" plus the Needs Akshat list |
| 17 | Metric rates only tested on empty input | Non-trivial fixtures and measured coverage |
| 18 | uv and Hugging Face wrote outside the app folder and stayed online | uv env vars and offline flags (Phase A) |
| 19 | Sidecar fallback pointed into the repo, hiding install bugs | No build-machine paths in the binary |

---

## 23. Rename to Green Room

The product is now **Green Room** (the backstage room where speakers get ready). The Section 15 "quiet rehearsal room" concept stays as it is.

### 23.1 Names
| Thing | Old | New |
|---|---|---|
| Product name (UI, window title, installer, docs, report headings) | SpeakMirror | Green Room |
| Code identifiers, crate, npm package, Python package | `speakmirror`, `speakmirror_asr` | `greenroom`, `greenroom_asr` |
| Executable | `SpeakMirror.exe` | `GreenRoom.exe` |
| Tauri identifier | `com.akshattomar.speakmirror` | `com.akshattomar.greenroom` |
| Data folder | `%APPDATA%\com.akshattomar.speakmirror\` | `%APPDATA%\com.akshattomar.greenroom\` |
| Install folder | `%LOCALAPPDATA%\SpeakMirror` | `%LOCALAPPDATA%\GreenRoom` |
| Installer file | `SpeakMirror_2.0.0_x64-setup.exe` | `GreenRoom_3.0.0_x64-setup.exe` |
| Report heading | `# Speech Session Report` | `# Green Room Session Report` |
| GitHub repo | `AkshatTm/SpeakMirror` | `AkshatTm/GreenRoom` (Akshat renames it on GitHub; the builder then updates the remote URL and every link) |

- Search the whole repo (excluding `legacy/` and git history) for `speakmirror`, `SpeakMirror` and `Speak Mirror` and replace them all. A test fails if any remain outside `legacy/`, `CHANGELOG.md`, the migration code of 23.3 and the v2 lessons above.
- App icon: `assets/brand/greenroom-icon.svg` is the source of truth. Generate all sizes with `tauri icon` (rasterising to 1024×1024 PNG first if required).

### 23.2 Report and evaluator files
File names keep the `S012_…` pattern from 11.4. The report heading and `app_version` change; nothing else in the evaluator JSON changes.

### 23.3 Data migration from SpeakMirror
On startup, if the Green Room data folder has no database and the old SpeakMirror data folder exists:
1. Show a blocking panel "Moving your SpeakMirror sessions to Green Room…" with progress.
2. Copy the old folder into the new one (database, `sessions/`, `config/`, `models/`, `logs/`). Skip `asr-env/` (rebuilt by setup because paths inside the venv are absolute).
3. Verify the database opens and the session count matches, then rename the old folder to `com.akshattomar.speakmirror.migrated-<date>` (do not delete it).
4. On failure, keep the old folder untouched, show the error and continue with an empty Green Room data folder.
Mark ASR setup as required again after migration (because `asr-env/` is rebuilt); the models stay.

### 23.4 Installer
- Per-user NSIS at `%LOCALAPPDATA%\GreenRoom`, Start-menu and desktop shortcuts named "Green Room", uninstall key `GreenRoom`.
- If the SpeakMirror uninstall key exists, the installer offers "Remove the old SpeakMirror app (your sessions are kept)" (checked by default) and runs its uninstaller silently. The old uninstaller never touches app data.
- Uninstalling Green Room leaves the data folder in place and says so on the confirm page.

---

## 24. Documentation (industry-level)

### 24.1 Rules
- Documentation lives in Markdown files, **not in code**. The no-comments rule (Section 16) still applies to all source files, including doc comments (`///`, `/** */`, docstrings).
- Plain English, sentence case headings, short sections, real commands that were run and work. No placeholder text, no "TODO".
- Diagrams in Mermaid so GitHub renders them.
- Every doc has a one-line purpose at the top and is linked from the README.

### 24.2 Files
| File | Contents |
|---|---|
| `README.md` | Name, one-line pitch, screenshot, features, system requirements (Windows 11 x64, NVIDIA GPU recommended, disk space for env + model), install from Releases with checksum check, first-run setup, daily loop summary, links to all docs, tech stack, licence |
| `docs/USER_GUIDE.md` | Every screen with a screenshot; the full practice flow; keyboard shortcuts table; topic bank and cycles; the rating scale; red flags; the evaluator pack; focus and target items; settings; where data lives; backup and restore |
| `docs/ARCHITECTURE.md` | System diagram (UI, Rust core, ffmpeg, ASR worker); capture sequence diagram (preview → count-in → record → stop); processing state machine; module map of `src/` and `src-tauri/src/`; threading model; IPC (commands, events, Channels); security model (CSP, asset scope, capabilities) |
| `docs/DATA_MODEL.md` | Every table and column, migrations history, session status state diagram, session folder files, settings keys |
| `docs/CONFIG.md` | Every config file with its schema, every key, defaults, validation rules, how upgrades and `.new.json` work, how to add a topic safely |
| `docs/SCORING.md` | What the app computes vs what the evaluator computes; metric definitions; bands; Timekeeper; pillar %; auto flags; rounding rules; worked example with numbers |
| `docs/ASR.md` | Worker protocol, model choices and VRAM, OOM fallback, environment layout, offline mode, self-test, licence note on CrisperWhisper weights |
| `docs/DEVELOPMENT.md` | Prerequisites with exact versions, clone, fetch sidecars, `dev:mock`, `tauri dev`, project layout, coding rules (no comments, tokens only, typed API), how to add a command, a screen, a metric |
| `docs/TESTING.md` | Every test suite, how to run it, coverage command and current numbers, snapshot update workflow, manual test scripts (the Needs Akshat list written as steps) |
| `docs/RELEASING.md` | Version bump checklist, build installer, checksums, release notes, smoke test with no dev server, GitHub Release steps |
| `docs/TROUBLESHOOTING.md` | Camera blocked by Windows privacy, camera in use, no NVIDIA GPU, CUDA OOM, setup download failed, Defender false positive, A/V drift, blank window, how to collect logs |
| `docs/adr/` | Architecture Decision Records (`0001-native-capture-with-ffmpeg.md`, `0002-crisperwhisper-python-worker.md`, `0003-custom-nsis-script.md`, `0004-topic-cycles.md`, `0005-rename-to-green-room.md`, …) in the standard Context / Decision / Consequences format |
| `CHANGELOG.md` | Keep a Changelog format; entries for 1.0.0 (web), 2.0.0 (desktop, with the known installer issue), 3.0.0 |
| `CONTRIBUTING.md` | Branches, commit message style (Conventional Commits), required checks before a PR, how to report bugs |
| `SECURITY.md` | Local-only design, what data is stored, network use (setup only), how to report a vulnerability |
| `LICENSE` | MIT for Green Room's own code, unless Akshat chooses otherwise in the plan review |
| `THIRD_PARTY_NOTICES.md` | ffmpeg (GPL build: licence, version, source link), uv, CrisperWhisper (code licence and the non-commercial weights), PyTorch, Inter font (OFL), Tauri, React, Recharts and the other direct dependencies with licences |
| `.github/` | Issue templates (bug, feature), PR template with the checks list, and a CI workflow on `windows-latest` running typecheck, lint, Vitest, `cargo test`, clippy and pytest |

### 24.3 Docs checklist (Phase F gate)
- Every file in 24.2 exists, has no placeholders, and is linked from the README.
- Every command in the docs was run during the build and works.
- Screenshots are current v3 screens.
- Mermaid diagrams render on GitHub.
- CI workflow passes on the pushed commit.
- CHANGELOG 3.0.0 lists every Section 0.1 change.

