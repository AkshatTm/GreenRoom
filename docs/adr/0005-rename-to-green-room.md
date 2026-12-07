ADR 0005: Why SpeakMirror was renamed to Green Room for v3 and how existing user data migrates safely.

# ADR 0005: Rename to Green Room

## Status
Accepted

## Context
For v3, the product evolved from a basic self-recording mirror into a structured rehearsal tool with a 150-topic bank, technique guides, Marking Scheme v1 checklists, computed bands, and evaluator packs. The name "Green Room" — the backstage room where speakers prepare before going on stage — fits the product's "quiet rehearsal room" design language better than "SpeakMirror".

## Decision
Rename the product, binaries, packages, Tauri identifier (`com.akshattomar.greenroom`), install folder (`%LOCALAPPDATA%\GreenRoom`), data folder (`%APPDATA%\com.akshattomar.greenroom`), report heading, and GitHub repository (`AkshatTm/GreenRoom`) to **Green Room** in v3.0.0.

- On startup, if `greenroom.db` does not exist and `%APPDATA%\com.akshattomar.speakmirror` exists, run an automatic copy-never-delete migration (`src-tauri/src/migration.rs`): check free disk space, checkpoint SQLite WAL, copy DB/sessions/config/models/logs while skipping `asr-env/` (which has absolute venv paths), verify session counts, mark ASR setup required so `asr-env/` is rebuilt cleanly, and rename the old folder to `com.akshattomar.speakmirror.migrated-<date>`.
- Guard the rename with an automated repository test (`src-tauri/tests/rename_audit.rs`) that fails if stray `SpeakMirror` references appear outside the documented allowlist (`legacy/`, `CHANGELOG.md`, pre-v3 `PROGRESS.md`, `SPEC.md` migration sections, this ADR, migration code, and the old uninstall-key check in `installer.nsi`).

## Consequences
- Existing v2 users upgrade without losing recordings, models, or history, and old sessions remain viewable as `Legacy`.
- The custom brand icon (`assets/brand/greenroom-icon.svg`) establishes a unified visual identity across taskbar, installer, UI, and repository metadata.
