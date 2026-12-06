# SpeakMirror

Local-only speech practice app. The full specification is in [SPEC.md](SPEC.md).

Everything runs on your machine. Services bind to `127.0.0.1`. No LLM APIs, no accounts, no cloud.

## Requirements

- Node.js 24 and npm
- A webcam and microphone
- Chrome, Edge or another Chromium browser (MediaRecorder with webm)

## Run (Milestone 1)

```
npm run install:all
npm run dev
```

Open http://127.0.0.1:3000.

Data is stored in `data/` (gitignored): `data/speakmirror.db` and `data/sessions/<id>/recording.webm`.

## Commands

| Command | What it does |
|---|---|
| `npm run install:all` | Installs root and `web/` dependencies |
| `npm run dev` | Starts the web app on 127.0.0.1:3000 |
| `npm test` | Runs the Vitest suite |
| `npm run build` | Production build and type check |

## Config

Everything tunable lives in `config/`:

| File | Content |
|---|---|
| `thresholds.json` | timers, recording cap, long pause threshold, playback speeds |
| `topics.json` | topic bank by category |
| `checklists.json` | self-review items for the three passes |
| `fillers_sound.json`, `fillers_candidate.json` | filler lists (used from Milestone 2) |

## Keyboard shortcuts

- Speaking: `I` intro ended, `C` conclusion started (latest press counts)
- Review player: `Space` play/pause, `←`/`→` seek 5 s
- Checklist: `↑`/`↓` select item, `0`/`1`/`2` rate it
- Shortcuts are off while typing in a text field
