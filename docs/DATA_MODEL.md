SQLite schema, migrations history, session status lifecycle, session folder layout, and settings keys for Green Room.

# Data model

Green Room stores structured state in `%APPDATA%\com.akshattomar.greenroom\greenroom.db` using `rusqlite` (bundled SQLite) with WAL journal mode and foreign keys enabled.

## Session status lifecycle

```mermaid
stateDiagram-v2
    [*] --> recorded: stop_recording saves session
    recorded --> processing: ASR job dequeued
    processing --> processed: transcription & metrics succeed
    processing --> error: ASR failure (retryable)
    error --> processing: user clicks Retry
    processed --> reviewed: Pass 3 + focus check saved
    recorded --> reviewed: review finished before ASR done
    reviewed --> exported: pack saved, .md saved, or report copied
    processed --> exported: exported after review
```

## Tables

### `sessions`
| Column | Type | Migration | Description |
|---|---|---|---|
| `id` | `TEXT PRIMARY KEY` | 1 | UUID v4 session identifier |
| `session_number` | `INTEGER NOT NULL UNIQUE` | 1 | Monotonic counter from `settings.next_session_number` (never reused after deletion) |
| `created_at` | `TEXT NOT NULL` | 1 | UTC ISO-8601 timestamp |
| `local_date` | `TEXT NOT NULL` | 1 | Local calendar date `YYYY-MM-DD` (used for streaks, filenames, reports) |
| `topic` | `TEXT NOT NULL` | 1 | Speech topic text |
| `topic_category` | `TEXT NOT NULL` | 1 | One of the 10 fixed categories (or legacy category) |
| `research_seconds` | `INTEGER NOT NULL` | 1 | Chosen research duration (`180` or `60`) |
| `target_seconds` | `INTEGER NOT NULL` | 1 | Target speech duration (`300`) |
| `research_notes` | `TEXT NOT NULL DEFAULT ''` | 1 | Notes written during Research |
| `recording_file` | `TEXT NOT NULL` | 1 | Relative path (`sessions/<id>/recording.mp4`) |
| `recording_duration_ms` | `INTEGER NOT NULL` | 1 | Actual recording length in ms |
| `intro_mark_ms` | `INTEGER` | 1 | Elapsed ms when `I` was last pressed (nullable) |
| `conclusion_mark_ms` | `INTEGER` | 1 | Elapsed ms when `C` was last pressed (nullable) |
| `marks_invalid` | `INTEGER NOT NULL DEFAULT 0` | 1 | `1` when `conclusion_mark_ms < intro_mark_ms` |
| `camera_name` | `TEXT NOT NULL` | 1 | DirectShow camera name used |
| `mic_name` | `TEXT NOT NULL` | 1 | DirectShow microphone name used |
| `encoder` | `TEXT NOT NULL` | 1 | `h264_nvenc` or `libx264` |
| `status` | `TEXT NOT NULL` | 1 | `recorded`, `processing`, `processed`, `reviewed`, `exported`, `error` |
| `previous_focus` | `TEXT` | 1 | Copied from the latest previous `next_focus` at session creation |
| `focus_done` | `TEXT` | 1 | `yes`, `partly`, `no`, `skipped`, or `NULL` |
| `focus_note` | `TEXT` | 1 | Optional focus check note |
| `next_focus` | `TEXT` | 1 | Focus pasted from evaluator on Summary |
| `transcript_revealed_at` | `TEXT` | 1 | UTC timestamp set when Pass 3 is saved (locks all passes) |
| `topic_id` | `TEXT` | 2 | Bank ID `t001`–`t150` (nullable for custom/unmatched legacy) |
| `topic_source` | `TEXT NOT NULL DEFAULT 'legacy'` | 2 | `bank`, `custom`, `repeat`, or `legacy` |
| `topic_cycle` | `INTEGER` | 2 | Active bank cycle (`>= 1` for bank sessions, `NULL` otherwise) |
| `topic_skips` | `INTEGER NOT NULL DEFAULT 0` | 2 | Skips used before starting this session |
| `repeat_of_session_id` | `TEXT REFERENCES sessions(id) ON DELETE SET NULL` | 2 | Original session ID when repeating a topic |
| `scheme_version` | `INTEGER NOT NULL DEFAULT 0` | 2 | `0` for legacy v2 sessions; `1` for Marking Scheme v1 sessions |
| `plan_line` | `TEXT` | 2 | First `Plan:` line parsed from `research_notes` |
| `stance` | `TEXT` | 2 | Parsed `Stance:` text from `plan_line` |
| `planned_techniques_json` | `TEXT NOT NULL DEFAULT '[]'` | 2 | JSON array of valid technique IDs in order |
| `previous_focus_item_ids_json` | `TEXT NOT NULL DEFAULT '[]'` | 2 | Target item IDs carried over from previous session |
| `next_focus_item_ids_json` | `TEXT NOT NULL DEFAULT '[]'` | 2 | Up to 3 target item IDs saved with `next_focus` |

Index added in Migration 2: `CREATE INDEX idx_sessions_topic ON sessions(topic_source, topic_cycle, topic_id);`

### `reviews`
| Column | Type | Migration | Description |
|---|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 1 | Row ID |
| `session_id` | `TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE` | 1 | Owning session |
| `pass` | `TEXT NOT NULL` | 1 | `audio`, `video`, or `both` (unique per session) |
| `ratings_json` | `TEXT NOT NULL` | 1 | JSON map `{item_id: 0|1|2}` |
| `notes` | `TEXT NOT NULL DEFAULT ''` | 1 | Legacy v2 single notes text (left empty in v3) |
| `self_score` | `INTEGER NOT NULL` | 1 | Pass score `0`–`100` |
| `completed_at` | `TEXT NOT NULL` | 1 | UTC ISO-8601 timestamp |
| `red_flags_json` | `TEXT NOT NULL DEFAULT '[]'` | 2 | JSON array of ticked manual red-flag IDs for this pass |
| `notes_json` | `TEXT NOT NULL DEFAULT '{}'` | 2 | JSON map `{pillar: text}` (`queen`, `prince`, `princess`, `general`) |
| `scheme_version` | `INTEGER NOT NULL DEFAULT 0` | 2 | `0` (legacy) or `1` (Marking Scheme v1) |

### `jobs`
| Column | Type | Description |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | FIFO job ID |
| `session_id` | `TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE` | Owning session |
| `state` | `TEXT NOT NULL` | `queued`, `transcribing`, `computing`, `done`, `error` |
| `error_message` | `TEXT` | Failure detail if `state = 'error'` |
| `created_at` | `TEXT NOT NULL` | UTC timestamp |
| `updated_at` | `TEXT NOT NULL` | UTC timestamp |

### `metrics`
| Column | Type | Description |
|---|---|---|
| `session_id` | `TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE` | Owning session |
| `metrics_json` | `TEXT NOT NULL` | Full `SessionMetrics` JSON including v3 `computed` (`bands`, `timekeeper`, `auto_flags`) |
| `asr_device` | `TEXT NOT NULL` | `cuda` or `cpu` |
| `asr_model` | `TEXT NOT NULL` | `small`, `medium`, `turbo`, or `large` |
| `asr_dtype` | `TEXT NOT NULL` | `float16` or `float32` |
| `asr_seconds` | `REAL NOT NULL` | Wall time spent transcribing |
| `audio_seconds` | `REAL NOT NULL` | Duration of transcribed audio (for RTF ETA) |
| `computed_at` | `TEXT NOT NULL` | UTC timestamp |

### `settings`
Key-value table `(key TEXT PRIMARY KEY, value_json TEXT NOT NULL)`.

| Key | Type | Purpose |
|---|---|---|
| `next_session_number` | integer | Monotonic counter for `sessions.session_number` |
| `camera_name` / `mic_name` | string \| null | Preferred DirectShow devices |
| `resolution` | `"720p"` \| `"1080p"` | Recording resolution |
| `fps` | integer | Recording frame rate (`30`) |
| `encoder` | string \| null | Last probed H.264 encoder (`h264_nvenc` or `libx264`) |
| `asr_model` | string | `small`, `medium`, `turbo`, or `large` |
| `asr_device` | string | `cuda` or `cpu` |
| `setup_completed` / `setup_skipped` | boolean | First-run Setup status |
| `offered_topic` | object \| null | `{topic_id, skips_used, category_filter}` persisted across restarts |
| `max_topic_skips` | integer \| null | User override (0–5); falls back to `config/thresholds.json` when null |
| `include_scheme_in_pack` | boolean | Copy `MARKING_SCHEME.md` into evaluator pack (default `false`) |
| `framing_guide_default` | boolean | Default Framing guide state on Device check (default `true`) |
| `last_pack_folder` | string \| null | Remembered destination folder for **Save evaluator pack…** |
| `config_hashes` | map | `{filename: sha256}` of the last config versions written by Green Room |
| `config_upgrade_notice` | string \| null | Banner message shown in Settings → Data when `.new.json` files are written |

## Migrations history

- **Migration 1 (`MIGRATION_1_SQL`, frozen)**: initial v2 schema (`sessions`, `reviews`, `jobs`, `metrics`, `settings`). Never edited.
- **Migration 2 (`MIGRATION_2_SQL`)**: adds v3 topic-bank, plan-line, focus-item, red-flag, pillar-notes, and `scheme_version` columns plus `idx_sessions_topic`. On first run after migration, `backfill_legacy_topic_ids` matches existing legacy session topics against `config/topics.json` (trimmed, case-insensitive) without consuming bank cycles.

## Session folder files

Each session creates `%APPDATA%\com.akshattomar.greenroom\sessions\<id>\`:
- `recording.mp4` — fragmented H.264 + AAC recording
- `audio.wav` — 16 kHz mono PCM s16le extracted for CrisperWhisper
- `peaks.json` — 2,000 `[min, max]` waveform pairs for Pass 1
- `transcript.json` — `{words, segments}` verbatim ASR output
- `report.md` — generated Report Template v3 Markdown
- `audio.mp3` — cached 44.1 kHz mono 64 kbps MP3 created on first evaluator pack export (or `audio.m4a` fallback)
