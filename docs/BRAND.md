# Green Room Brand Guide

One-line purpose: defines the Green Room logo source, derived icon sizes, placement rules, clear space, and token colour mapping.

## Source of truth

- Master mark: [`assets/brand/greenroom-icon.svg`](../assets/brand/greenroom-icon.svg) (`64×64` viewBox, `512×512` nominal size).
- Do not redesign, recolour, or add embedded text inside the SVG. Always reference it as an asset file (`<img>` or `<link rel="icon">`), never as inline SVG containing raw hex codes inside UI components.

## Colour mapping

The mark keeps its own colours. Since v4 the interface is neutral black (`--bg` is `#080808`), so only the green still matches a token exactly.

| SVG fill | Nearest token (`src/design/tokens.css`) | Role |
|---|---|---|
| `#161B22` | none (logo only) | Rounded backstage frame (`rx="14"`) |
| `#4CC38A` | `--done` | Stage doorway arch |
| `#4CC38A` at `28%` opacity | `--done` (`0.28`) | Stage light floor spill |
| `#F2555A` | `--tally` (`#FF5A5F` in the UI) | Live tally indicator dot |

## Assets and where each is used

| File | Size | Usage |
|---|---|---|
| `assets/brand/greenroom-icon.svg` | Vector (`64×64` viewBox) | Browser/WebView favicon (`index.html`), sidebar header (`24×24` beside Hanken Grotesk 600 `"Green Room"` wordmark), Setup screen header (`32×32`), `README.md` header |
| `src-tauri/icons/icon.ico` | Multi-size ICO | Windows executable, taskbar icon, NSIS installer (`MUI_ICON`), uninstaller (`MUI_UNICON`), Start-menu and desktop shortcuts |
| `src-tauri/icons/32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `icon.png` | 32–512 px | Tauri window and bundle icon set generated via `npx tauri icon assets/brand/greenroom-icon.svg` |
| `assets/brand/greenroom-social-preview.png` | `1280×640` PNG | GitHub repository social preview card (rendered by `node scripts/render-brand-assets.mjs`) |

## Clear space and sizing

- Minimum clear space around the icon: `25%` of the icon width on all sides (for a `24 px` sidebar mark, at least `6 px` breathing room; sidebar uses `10 px` gap to the `"Green Room"` wordmark).
- Wordmark typography: `"Green Room"` in Hanken Grotesk Variable weight `600`, sentence case, `--text` (`#F5F5F5`), never baked into the SVG.
- Minimum display size: `16×16` px (Windows titlebar/favicon).

## Regenerating assets

```powershell
npx tauri icon assets/brand/greenroom-icon.svg
node scripts/render-brand-assets.mjs
```
