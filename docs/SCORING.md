Deterministic metric definitions, rounding rules, bands, Timekeeper, auto flags, manual pillar %, and a full worked example.

# Scoring and metrics reference

Green Room splits scoring cleanly between **deterministic local code** (Rust, zero AI) and the **external AI evaluator** (which combines Green Room's report and audio with [docs/MARKING_SCHEME.md](MARKING_SCHEME.md)).

## What Green Room computes vs what the evaluator computes

| Area | Computed by Green Room (Rust) | Computed by external evaluator |
|---|---|---|
| Speech metrics | WPM overall & by minute, `um/uh`, raw candidate fillers, repeats, false starts, long pauses (>2 s, >3 s), speaking/intro/body/conclusion durations | Reviews candidate fillers in context to produce `real_crutch_per_min` |
| Metric bands (0–4) | Pace, `um/uh`, Repeats + false starts, Long pauses | Crutch words band (after context correction) |
| Timekeeper (0–5) | Duration (0–3), Intro (0–1), Conclusion (0–1), Total (0–5) | Uses directly in total score |
| Red flags | Manual checkboxes (`RF-A*`, `RF-B*`, `RF-C1..3,6`) + automatic `RF-C4` / `RF-C5` | Applies red-flag deductions & coaching |
| Self-review | Pass scores (0–100), Manual pillar % (`Queen`, `Prince`, `Princess`), lowest-rated items | Calibration check against audio + final 100-point score & next focus |

## Token normalization and metric definitions

1. **`norm(token)`**: trim, lowercase, collapse whitespace, strip leading/trailing punctuation except a trailing `-` (preserve bracket tokens like `[UM]`).
2. **Ignored token**: has no letter or digit (e.g. `-`, `...`, `—`). Dropped before **every** metric, including speaking duration and pause gaps.
3. **Sound filler**: normalized token is in `config/fillers_sound.json` (`um`, `uh`, `[UM]`, `[UH]`, etc.).
4. **False start**: normalized token ends with `-` and contains at least one letter before `-` (e.g. `prod-`). False starts count as content words.
5. **Content word**: active token that is not a sound filler.

| Metric | Formula |
|---|---|
| `speaking_duration_s` | `last_active_word.end - first_active_word.start` (`0` if none) |
| `start_delay_s` | `first_active_word.start` (`0` if none) |
| `wpm_overall` | `total_words / (speaking_duration_s / 60)` |
| `wpm_by_minute` | For each 60 s timeline bucket `[0,60), [60,120), ...` overlapping `[first_start, last_end]`: content words whose `start` falls in the bucket ÷ overlap minutes. Leading/trailing silence never lowers a bucket. |
| `um_uh_per_min` | `um_uh_count / (speaking_duration_s / 60)` |
| `candidate_filler_counts` | Greedy longest-phrase-first match over content words (sound fillers skipped; matched tokens not reused) |
| `candidate_fillers_per_min` | `candidate_total / (speaking_duration_s / 60)` |
| `repeat_count` | Adjacent equal content words after removing sound fillers (`the um the` = 1, `I I I` = 2) |
| `repeats_false_starts_per_min` | `(repeat_count + false_start_count) / (speaking_duration_s / 60)` |
| `long_pauses` / `pauses_over_3s` | Gaps `active[i+1].start - active[i].end > 2.0 s` (`> 3.0 s` for `pauses_over_3s`) |
| `intro_duration_s` | `max(0, intro_mark_s - first_start)` (`null` if missing or `marks_invalid`) |
| `conclusion_duration_s` | `max(0, last_end - conclusion_mark_s)` (`null` if missing or `marks_invalid`) |
| `body_duration_s` | `max(0, speaking_duration_s - intro - conclusion)` |

## Rounding rules before banding

- **WPM**: round half up to nearest whole integer (`129.4 → 129`, `129.5 → 130`).
- **Rates per minute**: round half up to 1 decimal place (`1.04 → 1.0`, `1.05 → 1.1`).
- **Speaking time for Timekeeper and auto flags**: `d = floor(speaking_duration_s)`.
- **Intro and conclusion durations**: `floor(duration_s)` to whole seconds.
- **Zero words transcribed**: when ASR succeeds with 0 words, all four metric bands are `null`, Timekeeper is `0/5`, `RF-C4` is `true`, `RF-C5` is `false`, and Summary/report show `"No speech detected. Check the mic and the transcript."`

## Bands, Timekeeper, auto flags, and pillar %

All thresholds are loaded from `config/scoring.json` and `config/thresholds.json`:

- **Pace band (0–4)**: `130–160` → 4; `120–129` or `161–175` → 3; `110–119` or `176–190` → 2; `100–109` or `191–200` → 1; else 0.
- **`um/uh` per min (0–4)**: `≤ 1.0` → 4; `≤ 2.0` → 3; `≤ 4.0` → 2; `≤ 6.0` → 1; `> 6.0` → 0.
- **Repeats + false starts per min (0–4)**: `≤ 0.5` → 4; `≤ 1.0` → 3; `≤ 2.0` → 2; `≤ 3.0` → 1; `> 3.0` → 0.
- **Long pauses (0–4)**: `≤ 1` → 4; `2` → 3; `3–4` → 2; `5–6` → 1; `≥ 7` → 0.
- **Timekeeper (0–5)**:
  - Duration (3): `270 ≤ d ≤ 315` → 3; `240–269` or `316–345` → 2; `210–239` or `346–375` → 1; else 0.
  - Intro (1): valid mark and `15 ≤ floor(intro_duration_s) ≤ 60`.
  - Conclusion (1): valid mark and `15 ≤ floor(conclusion_duration_s) ≤ 60`.
- **Automatic red flags**: `RF-C4 = (d < 240)`, `RF-C5 = (d > 330)`.
- **Manual pillar %**: `round_half_up_1dp(100 × raw_sum / (2 × item_count))` for Queen (16 items, max 32), Prince (16 items, max 32), and Princess (10 items, max 20).

## Worked numerical example

Suppose a session has:
- `first_start = 1.0 s`, `last_end = 305.0 s` → `speaking_duration_s = 304.0 s` (`5.0667 min`), `d = floor(304.0) = 304`.
- `total_words = 720` → `wpm_overall = 720 / 5.0667 = 142.105...` → rounds half up to `142` → **Pace band = 4/4**.
- `um_uh_count = 8` → `um_uh_per_min = 8 / 5.0667 = 1.5789` → rounds half up to `1.6` (`≤ 2.0`) → **`um/uh` band = 3/4**.
- `repeat_count = 3`, `false_start_count = 1` → `repeats_false_starts_per_min = 4 / 5.0667 = 0.7895` → rounds half up to `0.8` (`≤ 1.0`) → **Repeats band = 3/4**.
- `long_pause_count = 1` (`≤ 1`) → **Long pauses band = 4/4**.
- Marks: `intro_mark = 42.0 s` (`intro_duration_s = 41.0 s`, `floor = 41 ∈ [15, 60]` → `1/1`), `conclusion_mark = 257.0 s` (`conclusion_duration_s = 48.0 s`, `floor = 48 ∈ [15, 60]` → `1/1`), `d = 304 ∈ [270, 315]` → `3/3` → **Timekeeper = 5/5**.
- Auto flags: `304 < 240` is `false` (`RF-C4 = no`), `304 > 330` is `false` (`RF-C5 = no`).
- Self-review ratings: Queen raw `29/32` → `90.6%`; Prince raw `31/32` → `96.9%`; Princess raw `18/20` → `90.0%`.
