ADR 0004: Why Green Room enforces non-repeating topic cycles, persisted offers, and skip limits.

# ADR 0004: Topic bank cycles and skip limits

## Status
Accepted

## Context
When practising impromptu speeches from a random list, speakers naturally skip uncomfortable categories (such as Politics & governance or Abstract) and repeat familiar prompts. Without persistence, closing and reopening the app also lets users re-roll topics indefinitely.

## Decision
Ship a 150-topic bank (`config/topics.json`, stable IDs `t001`–`t150` across 10 fixed categories) with cycle tracking in SQLite (`src-tauri/src/topics/mod.rs`):

- Each bank session records `topic_id`, `topic_cycle`, and `topic_skips`.
- `current_cycle` is the highest `topic_cycle` among bank sessions (or 1). A draw samples uniformly from bank IDs not yet used in `current_cycle`; once all 150 are done, the next draw rolls over to `current_cycle + 1`.
- The currently offered topic and its `skips_used` counter persist in SQLite `settings.offered_topic` across restarts until a session is saved.
- Skipping (`R`) is capped at `max_topic_skips` per session (default 2, configurable 0–5 in Settings), and the skip count is recorded in the session report.
- Custom topics (`topic_source = 'custom'`), repeat sessions (`topic_source = 'repeat'`), and legacy v2 sessions (`topic_source = 'legacy'`) never consume bank slots. Deleting a bank session frees its topic in that cycle.

## Consequences
- Every category gets balanced practice across a full 150-topic cycle, with per-category coverage bars on the Progress screen.
- Adding new topics to `topics.json` seamlessly expands the current cycle's remaining pool without breaking existing IDs.
- Deterministic tests inject a custom RNG into `draw_topic` to verify cycle rollover, empty-category handling, and skip limits.
