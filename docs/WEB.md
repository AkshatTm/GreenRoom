The browser edition of Green Room: what works, where data lives, limits, and how to deploy it.

# Browser edition

The website runs the whole practice loop with no server of its own. `/` is the landing page and `/app` is the app.

## What works

Camera and microphone recording, the topic bank, timers, research notes, the three-pass review, progress, streaks, report export and deletion.

Transcripts and speech measurements (pace, fillers, pauses, Timekeeper) need speech recognition, which only the Windows app has. The browser edition leaves them out; it never estimates them.

## Where data lives

Recordings and reviews are stored in IndexedDB in one browser profile. Clearing site data, or closing a private window, deletes them. **Save evaluator pack…** downloads the report and the video.

## Browser notes

| Browser | Recording format | Notes |
|---|---|---|
| Chrome, Edge | MP4 on recent versions, otherwise WebM | May ask to allow several downloads for the evaluator pack |
| Firefox | WebM | May ask permission to keep storage |
| Safari | Depends on version | Can delete site storage after about a week without a visit; export what matters |

The full flow has been exercised in Chrome with a simulated camera. It has not been tested in Firefox, Safari or on a physical phone.

A take is held in memory until it is saved, roughly 1 GB per hour at 720p, so avoid very long untimed talks on a phone.

## Deploy

```powershell
npm run build:web
```

`vercel.json` holds the build command, the single-page rewrite and the security headers. The Content Security Policy allows network requests only to the site and the Supabase project.

See [ACCOUNTS.md](ACCOUNTS.md) for sign-in setup.
