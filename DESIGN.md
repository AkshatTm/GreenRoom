# Green Room design system (v4)

**Idea:** backstage with the lights down. The interface is black and white; colour is a signal, never decoration.

## Rules
- **Font:** Hanken Grotesk Variable for everything. Weights 400, 500, 600 only. No monospace, no second family. Headings use `tracking-[-0.02em]` or tighter.
- **Type scale:** 12, 13, 14, 16, 20, 24, 28, 40, 52 px; timers 96 and 128. Body copy 14 to 16. Page `h1` is 28 px / 600. Nothing under 12 px.
- **Colour tokens** (`src/design/tokens.css`): use the Tailwind names (`bg-surface-1`, `text-text-muted`), never hex in components.
  - `cue` is near-white: primary buttons, current selection, focus rings, the main chart line.
  - `done` green: passed or complete. `amber`: time is short or a warning. `tally` red: recording live, failed, destructive. `violet`: repeats in transcripts.
- **Surfaces:** page `bg`, one raised level `surface-1` with a `border`, controls `surface-2`, hover `surface-3`. Never nest a bordered card inside a bordered card: use spacing or a single divider.
- **Radius:** controls 10, panels 16, stage 20, pills only for filter chips.
- **Spacing:** 4 px grid. Tight inside a group (4 to 12), generous between groups (32 to 40). More space above a heading than below it.
- **Icons:** `lucide-react`, 16 to 18 px, `strokeWidth={1.8}`. No emoji, no ✓ ✗ → glyphs as icons.
- **Motion:** 140 to 220 ms, `var(--ease)`, only to show a state change. No page-load choreography. `prefers-reduced-motion` always works.
- **The one 3D moment:** `StageDoor` on Home, the count-in and the website landing page. Do not add it elsewhere.

## Refuse
Gradient text, glass blur, glows, coloured side bars on rounded boxes, uppercase tracked eyebrow labels, big-number card grids, middle-dot separated metadata, sparklines as decoration, em dashes in UI copy.

## Accessibility
Text contrast at least 4.5:1. Every control reachable by keyboard with a visible focus ring. Signal colours always come with a word or an icon. Touch targets at least 40 px below the `md` breakpoint.

## Responsive
The desktop window is at least 1100 px wide. The website must work from 360 px: grids collapse to one column, tables become stacked rows, nothing scrolls sideways.
