# Responsive Audit — STATIC CSS analysis only

No browser was available in this environment, so nothing here was rendered.
Findings are from reading `client/src/styles/index.css` (298 lines) and
component markup. Treat as hypotheses to verify visually.

## Breakpoints present
- Single breakpoint pair: `max-width:768px` / `min-width:769px`.
  Mobile: sidebar off-canvas (`visibility:hidden` when closed — good for
  focus), bottom nav shown, stat grid 2 cols, `.tc2` 1 col, page padding 14px,
  inputs 16px (prevents iOS zoom), toasts above bottom nav.
- Desktop: content max-width 1060px centred; auth card max 920px with
  left marketing panel hidden on mobile (`.al{display:none}`).
- `prefers-reduced-motion` respected. Focus-visible outlines present.
  Skip link + sr-only headings present (from earlier a11y pass).

## Width-by-width expectation (static)
| Width | Expected layout | Risk |
|---|---|---|
| 360x800 | Bottom nav, 2-col stats, 1-col forms | Timeline rows + Adjust-day button may crowd; heatmap table scrolls? (verify) |
| 390x844 | Same as 360 | Same |
| 430x932 | Same | Same |
| 768x1024 | Mobile layout (<=768) | Tablet gets phone UI; usable, not optimised |
| 1024x768 | Sidebar + content | Weekly heatmap + cards should fit 1060 cap |
| 1280x800 | Centred 1060 | Fine |
| 1440x900 / 1920x1080 | Centred 1060, side margins | Fine |

## Risks to verify in a real browser
- Weekly heatmap table (7 day columns + slot labels) at 360px.
- DayScheduleModal break rows (two time pickers + remove) at 360px.
- Toast max-width 320px at 360px.
- Modal max-height 92vh with on-screen keyboard (iOS Safari).
- Light theme contrast (tokens audited earlier for AA; not re-rendered).
