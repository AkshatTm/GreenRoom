<p align="left">
  <img src="assets/brand/greenroom-icon.svg" alt="Green Room icon" width="48" height="48" />
</p>

# Green Room

Practise a short speech on camera, then review yourself honestly. Green Room runs [in your browser](https://greenroom-practice.vercel.app) or as a Windows 11 app, and your recordings are never uploaded.

![Green Room Home screen](docs/screenshots/home-1280x800.png)

## Two editions

| | Browser | Windows |
|---|---|---|
| Camera and microphone recording | Yes | Yes |
| 150 topics, timers and research notes | Yes | Yes |
| Three-pass review with 42 checklist items | Yes | Yes |
| Progress, streaks and report export | Yes | Yes |
| Word-for-word transcript with every `um` and `uh` | No | Yes |
| Pace, pause and filler measurements | No | Yes |
| Optional account to sync reviews and scores | Yes | Yes |
| Where recordings live | This browser's storage | `%APPDATA%\com.akshattomar.greenroom\` |

No account is needed. Signing in syncs text and scores, never recordings: see [docs/ACCOUNTS.md](docs/ACCOUNTS.md). Supported browsers and limits are in [docs/WEB.md](docs/WEB.md).

## How a session works

1. **Device check**: confirm the camera picture and microphone level.
2. **Topic**: take one from the bank of 150, which never repeats until you finish a cycle, or write your own.
3. **Timers**: choose research and speaking time, from one minute to no limit.
4. **Research**: make notes in the form `Plan: ... | Stance: ...` with a suggested technique beside you.
5. **Speak**: a three-second count-in, then the red light. Press `I` when your intro ends and `C` when your conclusion starts.
6. **Review**: sound only, then picture only, then both. You rate each item Missing, Partly or Strong before you see any measurements.
7. **Focus**: leave with one thing to work on. It is waiting for you at the next session.

## Install on Windows

Requirements: Windows 11 x64, a webcam and a microphone. About 170 MB for the app, plus 4.5 to 6 GB if you install speech recognition. An NVIDIA GPU with 4 GB of memory makes transcription much faster, but the CPU works too.

1. Download `GreenRoom_4.1.2_x64-setup.exe` and `SHA256SUMS.txt` from [Releases](https://github.com/AkshatTm/GreenRoom/releases/latest).
2. Check that these two values match:

   ```powershell
   Get-FileHash .\GreenRoom_4.1.2_x64-setup.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```

3. Run the installer. It installs for your user only and does not ask for administrator rights.

The installer is not code-signed, so Windows SmartScreen may warn you. See [Troubleshooting](docs/TROUBLESHOOTING.md).

On first launch, **Setup** offers to download the speech recognition model. You can skip it and still record and review. After setup, the app works offline.

## Get an outside opinion

On Summary, **Save evaluator pack…** writes a Markdown report and an MP3. Give both to a coach or an AI evaluator together with the [marking scheme](docs/MARKING_SCHEME.md), then paste their advice into **Tomorrow's focus**.

## Develop

```powershell
git clone https://github.com/AkshatTm/GreenRoom.git
cd GreenRoom
npm ci
npm run dev:web
```

That starts the browser edition on `http://localhost:1430`. `npm run dev:mock` shows the desktop UI with sample data, and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers the full Tauri build.

Built with Tauri 2, Rust, React 19, TypeScript, Tailwind CSS 4, Three.js, FFmpeg and CrisperWhisper.

## Documentation

| For | Read |
|---|---|
| Using the app | [User guide](docs/USER_GUIDE.md), [Browser edition](docs/WEB.md), [Accounts and sync](docs/ACCOUNTS.md), [Troubleshooting](docs/TROUBLESHOOTING.md) |
| Marking | [Marking scheme](docs/MARKING_SCHEME.md), [Scoring](docs/SCORING.md), [Topic bank](docs/topics.md) |
| Building | [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Releasing](docs/RELEASING.md), [Contributing](CONTRIBUTING.md) |
| How it works | [Architecture](docs/ARCHITECTURE.md), [Data model](docs/DATA_MODEL.md), [Configuration](docs/CONFIG.md), [ASR worker](docs/ASR.md), [Decision records](docs/adr/) |
| Design | [Design system](DESIGN.md), [Brand guide](docs/BRAND.md) |
| Project | [Changelog](CHANGELOG.md), [Security and privacy](SECURITY.md), [Third-party notices](THIRD_PARTY_NOTICES.md) |

## Licence

Copyright (c) 2026 Akshat Tomar. Green Room's source code is under the [GNU Affero General Public License v3.0](LICENSE). If you distribute it or a changed version, or run one for others over a network, you must keep this copyright notice and publish your source under the same licence. The Windows installer bundles FFmpeg 9.1 (GPL-3.0, run as a separate program). The CrisperWhisper model weights, downloaded during Setup, are for **non-commercial use only**. Details are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
