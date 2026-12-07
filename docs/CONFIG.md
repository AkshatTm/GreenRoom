Reference for all seven JSON configuration files, validation rules, SHA-256 upgrade behaviour, and safe editing in Green Room.

# Configuration reference

Green Room keeps all rubric wording, scoring bands, thresholds, filler lists, techniques, and topics in seven JSON files bundled with the app and copied to `%APPDATA%\com.akshattomar.greenroom\config\`. The UI never reads config files directly in desktop mode — it fetches validated typed data via the `get_rubric` Tauri command.

## Files and schemas

### 1. `thresholds.json`
Controls timers, pauses, recording caps, and topic skip defaults.

| Key | Default | Description |
|---|---|---|
| `research_seconds` | `180` | Default research countdown (3:00) |
| `research_seconds_options` | `[180, 60]` | Segmented research lengths (`3:00`, `1:00 drill`) |
| `target_seconds` | `300` | Target speech duration (5:00) |
| `max_recording_seconds` | `600` | Hard recording stop enforced in Rust (10:00) |
| `recording_cap_warning_seconds` | `540` | Warning banner threshold (9:00) |
| `warn_seconds` | `30` | Amber timer countdown threshold |
| `count_in_seconds` | `3` | Pre-speech count-in |
| `long_pause_seconds` | `2.0` | Gap between active words counted as a long pause |
| `pauses_over_seconds` | `3.0` | Gap threshold for `pauses_over_3s` (RF-A4 hint) |
| `auto_flag_under_seconds` | `240` | Whole-second threshold for automatic `RF-C4` (`d < 240`) |
| `auto_flag_over_seconds` | `330` | Whole-second threshold for automatic `RF-C5` (`d > 330`) |
| `segment_gap_seconds` | `0.8` | Fallback transcript segment split gap |
| `mic_ready_dbfs` | `-40.0` | Minimum mic level required on Device check |
| `seek_step_seconds` | `5` | Arrow / `Alt+←`/`Alt+→` seek step |
| `playback_speeds` | `[0.75, 1, 1.25]` | Speed buttons on Review player |
| `trend_sessions` | `7` | Max processed sessions in report Trend table |
| `max_topic_skips` | `2` | Default skip limit when unset in SQLite Settings |

### 2. `topics.json`
Flat JSON array of `{ "id": "t001", "category": "...", "text": "..." }`. Ships with 150 topics across the 10 fixed categories in display order:
`Interview`, `Technology`, `Current affairs`, `Politics & governance`, `Environment & nature`, `Social`, `Business & economy`, `Education & youth`, `Abstract`, `Proverbs & philosophy`.

Validation rules:
- `id` must match `^t\d{3}$` and be unique.
- `category` must be one of the 10 known categories.
- `text` must be non-empty.

### 3. `checklists.json`
Verbatim copy of [docs/MARKING_SCHEME.md](MARKING_SCHEME.md) Levels 1–4:
- `scheme_version`: `1`
- `scale`: `0 Missing`, `1 Partly`, `2 Strong`
- `pillars`: `queen` (👸 Queen — Delivery), `prince` (🤴 Prince — Body language), `princess` (👧 Princess — Audience engagement)
- `passes`: `audio` (17 items `A1`–`A17`, 7 red flags `RF-A1`–`RF-A7`, notes `queen`/`princess`), `video` (14 items `B1`–`B14`, 7 red flags `RF-B1`–`RF-B7`, notes `prince`/`princess`), `both` (11 items `C1`–`C11`, 6 red flags `RF-C1`–`RF-C6` where `RF-C4`/`RF-C5` have `auto` set, notes `queen`/`prince`/`princess`/`general`).
- Every item carries `id`, `pillar`, `label`, `check`, `anchor_0`, `anchor_2`.

### 4. `techniques.json`
Verbatim copy of Marking Scheme Level 6:
- `techniques`: array of 7 entries (`KWA`, `SPELT`, `SCAMPER`, `POPBEANS`, `VAP`, `PEEP`, `STARL`) with `id`, `name`, `role`, `stands_for`, `done_right`.
- `categories`: 10 rows (one per category) with `opening`, `body_primary`, `body_secondary`, `points`, `note`.

### 5. `scoring.json`
Verbatim copy of Marking Scheme Levels 8 and 9.1:
- `pace_bands`: inclusive whole-WPM ranges for scores `4`, `3`, `2`, `1` (outside ranges scores `0`).
- `um_uh_max_per_band`: `[1.0, 2.0, 4.0, 6.0]`
- `repeats_false_starts_max_per_band`: `[0.5, 1.0, 2.0, 3.0]`
- `crutch_max_per_band`: `[2.0, 4.0, 6.0, 9.0]` (stored for completeness; raw candidates are not banded in v3)
- `long_pause_bands`: upper bounds `1`, `2`, `4`, `6` for scores `4`, `3`, `2`, `1`
- `timekeeper`: inclusive whole-second duration ranges (`3`, `2`, `1` points) plus `section_min_seconds` (`15`) and `section_max_seconds` (`60`).

### 6. `fillers_sound.json`
Array of sound filler tokens matched after normalization: `um`, `umm`, `uh`, `uhh`, `er`, `erm`, `ah`, `hmm`, `mm`, `mhm`, `[UM]`, `[UH]`.

### 7. `fillers_candidate.json`
Array of candidate crutch words/phrases matched greedily longest-first over content tokens: `like`, `so`, `basically`, `actually`, `literally`, `right`, `okay`, `you know`, `I mean`, `kind of`, `sort of`, `just`, `honestly`, `obviously`, `anyway`, `yeah`.

## Config upgrades and `.new.json`

On every startup, Green Room computes the SHA-256 digest of each file in `%APPDATA%\com.akshattomar.greenroom\config\` and compares it against the hash stored in `settings.config_hashes`:

1. **First v3 start over a v2 config folder (no recorded hashes)**: copies the existing `config/` directory to `config/backup-v2/`, writes all 7 bundled v3 files, and records their hashes.
2. **Untouched file (`disk_hash == recorded_hash`) and bundled copy changed**: replaces the file automatically and updates the recorded hash.
3. **User-edited file (`disk_hash != recorded_hash`) and bundled copy changed**: keeps the user's file untouched, writes the updated bundled copy beside it as `<name>.new.json`, and sets `config_upgrade_notice` (displayed in **Settings → Data**).
4. **Invalid config file**: if a user-edited file fails JSON parsing or schema validation, Green Room falls back to the bundled copy for that file, logs the exact reason to `logs/app.log`, and surfaces a notice in **Settings → Data** so the app never launches with a broken rubric.

## How to add a topic safely

1. Open **Settings → Data → Open config folder** and edit `topics.json`.
2. Append a new object at the end of the array with the next unused `tNNN` ID (never reuse or renumber existing IDs):

```json
{
  "id": "t151",
  "category": "Technology",
  "text": "Should open-source AI models have mandatory safety audits?"
}
```

3. Use one of the 10 exact category names listed above.
4. Save the file and restart Green Room. The new topic joins the remaining pool of the current cycle immediately.
