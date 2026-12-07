ADR 0003: Why Green Room builds its Windows installer with a custom NSIS script instead of Tauri's default NSIS bundler.

# ADR 0003: Custom NSIS installer script

## Status
Accepted

## Context
The v2 default NSIS bundle embeds `nsis_tauri_utils.dll`, which triggered Windows Defender false-positive alerts during v2 packaging and made it harder to customize upgrade pages cleanly. In addition, v3 needs an explicit upgrade prompt that detects an existing v2 uninstall key (see [ADR 0005](0005-rename-to-green-room.md)), offers to silently remove the previous v2 executable, and guarantees user data under `%APPDATA%` is preserved.

## Decision
Build the per-user Windows installer (`GreenRoom_3.0.0_x64-setup.exe`) with official NSIS 3.13 directly from `src-tauri/installer.nsi` via `scripts/build-installer.ps1`, after running `npm run build` and `cargo build --release --features tauri/custom-protocol`.

- Installs per-user to `%LOCALAPPDATA%\GreenRoom` with no administrator elevation required.
- Bundles `GreenRoom.exe`, `ffmpeg.exe`, `uv.exe`, all 7 default JSON files under `config/`, and `resources/selftest.wav` + `resources/MARKING_SCHEME.md`.
- Adds a custom `nsDialogs` page when the legacy v2 uninstall registry key exists, offering to remove the old v2 app silently while keeping all sessions in `%APPDATA%` (details in [ADR 0005](0005-rename-to-green-room.md)).
- Uninstaller leaves `%APPDATA%\com.akshattomar.greenroom` intact and states this on the confirmation page.

## Consequences
- Clean, reproducible single-file installer with solid LZMA compression and SHA-256 verification (`SHA256SUMS.txt`).
- No dependency on `nsis_tauri_utils.dll`, avoiding Defender false positives on installer plugins.
- Release builds must always pass `--features tauri/custom-protocol` in `scripts/build-installer.ps1` and be verified with no dev server running.
