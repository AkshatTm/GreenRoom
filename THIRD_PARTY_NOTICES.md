Third-party software, bundled binaries, model weights, and fonts used by Green Room.

# Third-party notices

Green Room's own source code is licensed under the MIT License (see [LICENSE](LICENSE)). The installer and first-run setup rely on third-party binaries, libraries, fonts, and model weights governed by their own licences listed below.

## Bundled sidecar binaries

| Component | Version | Licence | Source / Homepage |
|---|---|---|---|
| FFmpeg (GyanD essentials build) | 9.1 | GNU General Public License v3.0 (GPL-3.0) | https://github.com/GyanD/codexffmpeg/releases/tag/9.1 (upstream source: https://ffmpeg.org/download.html) |
| uv | 0.12.7 | Apache-2.0 OR MIT | https://github.com/astral-sh/uv |

FFmpeg is invoked as a separate child process (`ffmpeg.exe`) rather than statically linked. The bundled GyanD essentials build includes GPL components (such as `libx264`) and is distributed under GPL-3.0. Complete corresponding source code for FFmpeg 9.1 is available from the FFmpeg project at https://ffmpeg.org/download.html and the build configuration at https://github.com/GyanD/codexffmpeg.

## ASR worker and model weights (downloaded during Setup)

| Component | Version | Licence | Notes |
|---|---|---|---|
| CrisperWhisper (`crisperwhisper[transformers]`) | 2.1.0 | Code: Apache-2.0 / MIT (per upstream repository); **Standard model weights: Non-Commercial** | https://github.com/nyrahealth/CrisperWhisper — **Personal, non-commercial use only.** Users who require commercial usage must obtain a commercial licence from Nyra Health or supply a differently licensed Whisper-compatible model. |
| PyTorch (`torch` CUDA 12.8 wheels) | 2.9.1+cu128 | BSD-3-Clause | https://pytorch.org |
| CPython (managed by `uv`) | 3.11.x | Python Software Foundation License v2 | https://www.python.org |

## Fonts

| Component | Version | Licence | Source |
|---|---|---|---|
| Hanken Grotesk Variable (`@fontsource-variable/hanken-grotesk`) | 5.3.1 | SIL Open Font License 1.1 (OFL-1.1) | https://github.com/marcologous/hanken-grotesk |

## Direct frontend dependencies

| Package | Version | Licence |
|---|---|---|
| `@tauri-apps/api` | 2.13.0 | Apache-2.0 OR MIT |
| `@tauri-apps/plugin-dialog` | 2.9.0 | Apache-2.0 OR MIT |
| `@tauri-apps/plugin-opener` | 2.7.3 | Apache-2.0 OR MIT |
| `react` | 19.3.1 | MIT |
| `react-dom` | 19.3.1 | MIT |
| `react-router` | 8.5.3 | MIT |
| `recharts` | 3.11.3 | MIT |
| `three` | 0.188.0 | MIT |
| `lucide-react` | 1.96.0 | ISC |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 | MIT |
| `@resvg/resvg-js` (dev, brand PNG script) | 2.6.2 | MPL-2.0 |

## Direct Rust dependencies

| Crate | Version | Licence |
|---|---|---|
| `tauri` / `tauri-build` | 2.13.0 / 2.8.0 | Apache-2.0 OR MIT |
| `tauri-plugin-dialog` | 2.9.0 | Apache-2.0 OR MIT |
| `tauri-plugin-opener` | 2.7.3 | Apache-2.0 OR MIT |
| `rusqlite` (bundled SQLite) | 0.43.0 | MIT (SQLite: Public Domain) |
| `rusqlite_migration` | 2.9.0 | Apache-2.0 OR MIT |
| `serde` / `serde_json` | 1.0.229 / 1.0.154 | Apache-2.0 OR MIT |
| `uuid` | 1.29.3 | Apache-2.0 OR MIT |
| `chrono` | 0.4.45 | Apache-2.0 OR MIT |
| `thiserror` / `anyhow` | 2.0.21 / 1.0.105 | Apache-2.0 OR MIT |
| `cpal` | 0.18.2 | Apache-2.0 |
| `trash` | 5.4.0 | MIT |
| `sha2` | 0.10.9 | Apache-2.0 OR MIT |
| `tokio` | 1.54.1 | MIT |
| `insta` (dev) | 1.49.0 | Apache-2.0 |
| `tempfile` (dev) | 3.27.0 | Apache-2.0 OR MIT |

## Installer tooling

| Component | Version | Licence |
|---|---|---|
| NSIS (Nullsoft Scriptable Install System) | 3.13 | zlib/libpng |
