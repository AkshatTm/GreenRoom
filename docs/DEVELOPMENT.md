Developer setup, exact toolchain versions, daily commands, coding rules, and extension guides for Green Room.

# Development guide

## Prerequisites (Windows 11 x64)

Verified working toolchain versions:
- **Node.js**: `v24.13.0` (`npm 11.6.2`)
- **Rust**: `rustc 1.98.1` / `cargo 1.98.1` (`x86_64-pc-windows-msvc` + Visual Studio C++ Build Tools)
- **WebView2 Runtime**: built into Windows 11
- **uv**: `0.12.7` (also downloaded automatically as a sidecar by `scripts/fetch-sidecars.ps1`)
- **Optional (coverage)**: `rustup component add llvm-tools-preview` and `cargo install cargo-llvm-cov --locked`
- **Optional (installer)**: NSIS 3.13 (downloaded automatically into `%LOCALAPPDATA%\tauri\NSIS-3.13` by `scripts/build-installer.ps1`)

## Getting started

```powershell
git clone https://github.com/AkshatTm/GreenRoom.git
cd GreenRoom
npm ci
npm run fetch-sidecars
```

### Browser mock mode (fast UI iteration, no camera/ASR needed)

```powershell
npm run dev:mock
```

Opens `http://localhost:1420` backed by `src/api/mock.ts` with realistic v3, in-review, and legacy sessions plus Cycle 1 (`37/150` done). Visit `/gallery` to inspect every UI primitive.

### Browser edition

```powershell
npm run dev:web
```

Opens `http://localhost:1430` with the landing page at `/` and the app under `/app`, backed by `src/api/web.ts` with the real camera, microphone and IndexedDB. `npm run build:web` makes the production build. See [WEB.md](WEB.md).

### Desktop development mode (full Tauri + Rust + FFmpeg)

```powershell
npm run tauri dev
```

## Project layout

```text
GreenRoom/
├─ assets/brand/          SVG logo source and social preview PNG
├─ config/                7 bundled default JSON configs
├─ docs/                  Markdown documentation, ADRs, screenshots, MARKING_SCHEME.md
├─ asr/                   Python CrisperWhisper worker (greenroom_asr + uv.lock)
├─ scripts/               fetch-sidecars.ps1, build-installer.ps1, render-brand-assets.mjs
├─ src/                   React 19 + TypeScript + Tailwind CSS 4 UI
└─ src-tauri/             Rust core, SQLite, capture, metrics, scoring, report, pack, NSIS
```

## Coding rules

- **No comments in source files** (`//`, `/* */`, `///`, docstrings, `#`) across Rust, TypeScript, CSS, Python, PowerShell, NSIS, and YAML workflows. Documentation belongs in Markdown under `docs/`.
- **Design tokens only**: every UI component uses variables from `src/design/tokens.css` mapped in Tailwind 4 `@theme`. Zero raw hex values or default Tailwind colour palettes in `src/` (allowlisted: `assets/brand/`). Every new component appears in `src/screens/GalleryScreen.tsx`.
- **Rubric as config**: never hardcode rubric text, anchors, techniques, or band numbers in code.
- **Browser capture APIs only in `src/api/web*`**. Screens talk to `GreenRoomApi` and never to `navigator.mediaDevices`.
- **One layout tree in `LayoutShell`**. Focus mode hides the sidebar and must not swap the tree, because a different tree remounts the practice screen and restarts the session. `src/tests/practice-flow.test.tsx` guards this.
- **Pin every new dependency** to an exact version (`=x.y.z` in `Cargo.toml`, exact in `package.json`, `asr/uv.lock` committed).
- **Never edit Migration 1 or Migration 2** after release; add Migration 3 for future schema changes.

## Common extension tasks

### Add a Tauri command
1. Implement the `#[tauri::command]` function in `src-tauri/src/commands/mod.rs` returning `AppResult<T>`.
2. Register it in `tauri::generate_handler![...]` in `src-tauri/src/lib.rs`.
3. Add the method and types to `src/api/types.ts`, `src/api/tauri.ts`, `src/api/web.ts`, and `src/api/mock.ts`.

### Add a screen
1. Create the component in `src/screens/` using primitives from `@/components/ui`.
2. Register its route in `src/App.tsx` and, if top-level, add it to `navItems` in `src/components/LayoutShell.tsx`.
3. Follow [DESIGN.md](../DESIGN.md) and verify at `1280×800`, `1100×720` and `390×844` in `npm run dev:mock`.

### Add a metric
1. Add the field to `SessionMetrics` in `src-tauri/src/metrics/mod.rs` (with `#[serde(default)]` for backwards compatibility with stored JSON).
2. Add hand-verified expectations in `src-tauri/tests/fixtures/*.json` and `src-tauri/tests/metrics_fixtures.rs`.
3. Confirm 100% source-line coverage with `cargo llvm-cov --manifest-path src-tauri/Cargo.toml --show-missing-lines`.
4. Mirror the field in `src/api/types.ts`, `src/api/mock.ts`, and `src-tauri/src/report/mod.rs` if included in reports.
