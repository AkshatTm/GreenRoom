Complete guide to practising, self-reviewing, exporting evaluator packs, and managing data in Green Room.

# User guide

This guide describes the Windows app. The browser edition has the same flow without transcripts and measurements: see [WEB.md](WEB.md).

## Screens overview

### Home
![Home screen](screenshots/home-1280x800.png)

Home shows your streak, topic bank progress (`done/150`, active cycle), latest Timekeeper score, latest `um/uh` rate with delta vs the previous session, **Yesterday's focus** (with target item chips), and your last 3 sessions. Press `Enter` or click **Start practice** to begin.

### Practice flow
![Practice screen](screenshots/practice-1280x800.png)

1. **Device check**: verify your live camera preview and microphone level meter (say a few words until the bar crosses into green above −40 dBFS). Press `G` to toggle the **Framing guide** overlay (horizontal eye line at one third from top, centre line, caption — never recorded). Click **Continue**.
2. **Topic**: filter across 10 categories or stay on **All**, skip up to `max_topic_skips` times (`R`, default 2), or press `W` to enter a custom topic with a required category. Press `Enter` to continue.
3. **Timers**: choose research time (no limit, or 1 to 60 minutes) and speaking time (no limit, or 1 to 60 minutes). Press `Enter` to start research, or `S` to skip straight to speaking.
4. **Research**: take notes in the plan format `Plan: KWA → SPELT + VAP → PEEP | Stance: ...` (a live status line confirms detected techniques and stance). Press `K` to collapse or expand the **TechniqueCard** (hover any technique chip to see what it stands for and what "done right" looks like). **Yesterday's focus** and its target items appear below so you can prepare intentionally. Press `S` (or wait for 0:00) to enter the 3-second count-in, or `Esc` during the count-in to go back.
5. **Speak**: full focus mode hides the sidebar and frames the stage in red (`--tally`) while recording directly to a fragmented MP4 on disk. Press `I` when finishing your intro and `C` when starting your conclusion. With a speaking limit, the clock counts down, turns amber near the end and then shows overtime. With no limit, it counts up. Press `Space` or `Esc` when finished.

### Three-pass self-review
![Review screen](screenshots/review-1280x800.png)

Transcripts and automated metrics stay strictly locked until you save Pass 3 so your self-assessment stays honest.

- **Pass 1 — Audio only (🎧, 17 items)**: video is hidden; click or scrub the 2,000-peak waveform.
- **Pass 2 — Video only (🎥, 14 items)**: audio is muted so you focus solely on body language and presence.
- **Pass 3 — Both (🎬, 11 items)**: full video and audio playback. Clicking **Save and reveal results** locks all three passes as read-only and unlocks your transcript and computed scores.
- **Focus check**: mark whether you worked on yesterday's focus (**Yes**, **Partly**, **No**, or **Finish review** to save `skipped` when there was no previous focus).

#### Rating scale (Marking Scheme v1)
- `0` **Missing** (red tint) — absent or clearly broke down.
- `1` **Partly** (amber tint) — uneven or appeared only sometimes.
- `2` **Strong** (green tint) — consistently solid across the speech.
- If unsure between two ratings, pick the lower one.
- Press `D` (or click an item label) to expand **What to check** plus the verbatim `0 Missing` and `2 Strong` anchors. Items targeted by yesterday's focus carry a `Focus` badge.

#### Red flags
Below each pass's items, tick any red flag that happened at least once (`Space` toggles the focused checkbox). In Pass 3, `RF-C4` (under 4:00) and `RF-C5` (past 5:30) appear as read-only `Automatic` rows populated from measured speaking time once results are revealed.

### Summary and evaluator pack
![Summary screen](screenshots/summary-1280x800.png)

Summary displays:
1. **Measured metrics**: WPM, `um/uh` per min, candidate fillers per min (raw), repeats + false starts per min, long pauses (>2 s, longest, >3 s), speaking time (with over/under target), and sections (intro / body / conclusion). If transcription finished with 0 words, a banner displays `"No speech detected. Check the mic and the transcript."`
2. **Computed scores**: four 0–4 bands (Pace, um/uh, Repeats, Pauses) and Timekeeper (0–5 with duration, intro, and conclusion breakdown).
3. **Manual pillars**: percentage and raw scores for 👸 Queen (Delivery), 🤴 Prince (Body language), and 👧 Princess (Audience engagement), plus the three pass scores.
4. **Synced video player and verbatim transcript**: click any word or timestamp to seek; highlights use distinct non-colour shapes (`um/uh` fill, dotted amber candidate underline, violet repeat outline, inline pause chip).
5. **Pinned bottom bar**: paste your evaluator's next focus into **Tomorrow's focus**, pick up to 3 target item IDs (`A1`–`C11`), click **Save focus**, and export with **Save evaluator pack…** (primary), **Copy report**, **Save .md…**, **Open folder**, or **Practice again with this topic**.

#### Evaluator pack files
Clicking **Save evaluator pack…** opens a folder picker (remembered for next time) and writes:
- `S012_2026-12-07_t054_report.md` — full Markdown report + `evaluator_json` block.
- `S012_2026-12-07_t054_audio.mp3` — 44.1 kHz mono 64 kbps MP3 (created once and cached as `sessions/<id>/audio.mp3`; falls back to `.m4a` if `libmp3lame` is absent).
- `MARKING_SCHEME.md` — included only if enabled in **Settings → Practice**.

### History
![History screen](screenshots/history-1280x800.png)

Filter by any of the 10 categories, inspect `#`, `Date`, `ID`, `Topic` (hover for full text), `Category`, `Length`, `um/uh`, `WPM`, `Timekeeper`, and `Status`. Pre-v3 sessions display a faint `Legacy` label, remain viewable, and have v3 export disabled. Use **Folder** to open a session's directory or **Delete** to move it to the Windows Recycle Bin (deleting a bank session frees its topic in the current cycle).

### Progress
![Progress screen](screenshots/progress-1280x800.png)

Tracks your streak, weekly session count, topic bank completion, 7 trend charts (`um/uh`, candidate fillers raw, repeats + false starts, WPM with the 130–160 comfortable range, long pauses, v3-only Timekeeper 0–5, and v3-only 3-line Manual pillars), and the 10-category **Topic coverage** bar breakdown.

### Settings and Setup
![Settings screen](screenshots/settings-1280x800.png)
![Setup screen](screenshots/setup-1280x800.png)

Configure camera, microphone, resolution (`720p` / `1080p`), framing guide default, max topic skips (`0`–`5`), whether to include `MARKING_SCHEME.md` in evaluator packs, video encoder probe, CrisperWhisper model (`small` / `medium` / `turbo` / `large`) and device (`cuda` / `cpu`), run **Test transcription**, open the data or config folders, review config upgrade notices, or delete all legacy v2 sessions in one step.

## Account and sync

Optional. See [ACCOUNTS.md](ACCOUNTS.md) for what is uploaded and how deletion behaves.

## Deleting sessions

Use the bin on Home, the **Delete** button on Review and Summary, or tick several sessions in History and delete them together. Every delete asks for confirmation.

## Transcription and memory

**Settings → Transcribe takes** controls speech recognition. It needs about 5 GB of memory while working and is closed again after two idle minutes, so the first result after a pause takes longer. It starts off on computers with less than 11 GB of memory. It uses an NVIDIA graphics card when there is one, otherwise the processor.

## Using an Android phone as the camera

On Android 14 or later, connect the phone with a data cable, open the USB notification on the phone and choose **Webcam**, then pick it under **Settings → Camera**. Not every phone offers this.

## Keyboard shortcuts

Press `?` anywhere outside text inputs and Speak mode to open the in-app shortcuts reference.

| Context | Shortcut | Action |
|---|---|---|
| Global | `?` | Open or close Keyboard shortcuts dialog |
| Home | `Enter` | Start practice |
| Device check | `G` | Toggle framing guide overlay |
| Topic | `R` | Skip topic (within skip limit) |
| Topic | `W` | Write custom topic |
| Topic | `Enter` | Continue to timers |
| Timers | `Enter` | Start research |
| Timers | `S` | Skip research and speak |
| Timers | `Esc` | Change topic |
| Research | `K` | Collapse or expand TechniqueCard |
| Research | `S` | Start speaking now |
| Count-in | `Esc` | Cancel back to research |
| Speak | `I` | Mark end of intro |
| Speak | `C` | Mark start of conclusion |
| Speak | `Space` / `Esc` | Stop recording |
| Review (anywhere, incl. text boxes) | `Alt+P` | Play / pause |
| Review (anywhere, incl. text boxes) | `Alt+←` / `Alt+→` | Seek −5 s / +5 s |
| Review (inside notes text boxes) | `Alt+T` | Insert `[m:ss] ` at cursor |
| Review (outside text boxes) | `Space` | Play / pause (toggles red flag when checkbox focused) |
| Review (outside text boxes) | `←` / `→` | Seek −5 s / +5 s |
| Review (outside text boxes) | `↑` / `↓` | Move between checklist items |
| Review (outside text boxes) | `0` / `1` / `2` | Rate focused item (`Missing` / `Partly` / `Strong`) |
| Review (outside text boxes) | `D` | Expand or collapse item details and anchors |

## Where data lives, backup, and restore

All user data lives in `%APPDATA%\com.akshattomar.greenroom\`:
- `greenroom.db` — SQLite database
- `sessions/` — video, WAV, peaks, transcript JSON, reports, cached MP3s
- `config/` — editable JSON configs (plus `backup-v2/` if upgraded from v2)
- `models/` — cached CrisperWhisper weights
- `asr-env/`, `uv-cache/`, `uv-python/` — managed Python environment
- `logs/` — `app.log` and `asr.log`

**Backup**: close Green Room and copy `greenroom.db`, `sessions/`, and `config/` to your backup location (you do not need to back up `asr-env/` or `models/`).  
**Restore**: close Green Room, copy those three items back into `%APPDATA%\com.akshattomar.greenroom\`, and launch Green Room.
