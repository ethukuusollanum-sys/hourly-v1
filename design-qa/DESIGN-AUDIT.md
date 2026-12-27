# Design Audit — Hourly (hourly-v1 @ b392bd2 + this pass)

Method: full code-level audit of every screen/component + `styles/index.css`
(300 lines) + programmatic contrast computation from token values.
No browser/chromium in this environment and no test Supabase account, so
authenticated screens were **not** rendered; findings are static-analysis
based and labelled as such. A local `vite preview` of the production build
served `/` with HTTP 200 (smoke only, no screenshot).

Screens audited: Auth (login/signup/forgot/verify/reset), Onboarding,
Dashboard timeline, Daily Logs + calendar, Team View, Weekly Report
(charts/heatmap/donut), Settings + TeamSettings, Layout (sidebar, topbar,
mobile bottom nav, install/update banners), modals (Activity, DaySchedule,
Category, Export, Confirm, Crop, AccSwitcher), TimePicker, Toast,
Splash/Loading, ErrorBoundary. Themes: dark + light × 8 accent themes.

## Findings by severity

### Critical
1. **Light mode accent text failed WCAG AA for every accent theme.**
   `applyTheme()` wrote the raw vivid accent into `--ac` inline, defeating
   the light-mode darker-accent token. Measured on white: Teal 1.91:1,
   Amber 1.92, Green 2.28, Cyan 2.43, Orange 2.80, Rose 3.67, Blue 3.68,
   Purple 3.96 (AA needs 4.5). Accent is used for links, active nav, chips,
   "today" labels, focus rings. Root cause: theme applied mode-blind.
   Fix: `accessibleAccent()` in helpers.js nudges accent lightness
   (hue preserved) to ≥4.5:1 against the worst-case surface for the active
   mode; `applyMode()`/`loadMode()` re-derive on toggle/first paint.
   Stored theme unchanged. New unit test pins all 8 themes × 2 modes.
2. **Auth brand panel unreadable in light mode.** `.al` has a fixed dark
   gradient but text used `var(--tx)`, which is near-black in light mode.
   Fix: panel pins its own dark tokens (intentional dark brand panel in
   both modes).

### High
3. **Semantic colours as text failed AA in light mode** (red 3.67, orange
   2.80, blue 3.68, purple 3.96, green 2.28 on white) — errors, break
   labels, chart values. Fix: light-mode semantic tokens darkened
   (#be123c/#c2410c/#1d4ed8/#7e22ce/#15803d, all ≥4.5 on white/sf2).
   Dark-mode purple 4.48 → #ad5ff7 (4.86).
4. **Category colour used as 11px tag text** (user-picked colours, e.g.
   Break orange) — fails AA in light mode, unpredictable for custom
   colours. Fix: tag/category-name text is neutral `--tx`; colour remains
   in dot, border, tint and progress bar (not colour-alone: icon + name
   text remain).
5. **Fixed emerald/teal hard-coded where accent theme should apply:**
   heatmap cells + legend `rgba(0,212,170,…)`, bottom-nav active pill,
   break orange `#f97316`, banner tints, confirm icon tints. Choosing
   Purple theme left teal heatmap/emerald nav. Fix: `color-mix()` from
   `--ac/--ac2/--or/--red/--bl` tokens throughout.
6. **Modal close buttons 28px** (inline override) vs 40px standard
   elsewhere; edit/delete icon buttons 28px with overlapping 44px hit
   areas (gap 4px). Fix: `.ib` 32px visual/44px hit area, gap 6px,
   modal-header close 40px, content padding adjusted.

### Medium
7. Buttons declared `height:38px` under `min-height:40px`; disabled state
   only on some variants; primary hover used opacity (washed text
   contrast). Fix: single 40px height, unified `:disabled`, brightness
   hover, `:active` press, token shadow via color-mix.
8. Inputs 40px, no error/disabled styling contract. Fix: 44px min-height,
   `[aria-invalid]` red ring, disabled dimming; ActivityModal now sets
   `aria-invalid`/`aria-describedby` instead of inline border colour.
9. Dashboard showed a redundant "Viewing today's timeline" banner every
   day (title + date already say it) and led with ISO date
   `2026-12-27`. Fix: banner removed (future/past banners kept — they
   carry information); human date primary, ISO secondary.
10. Chart micro-labels at 9–9.5px (bar values, day labels, heatmap axes).
    Fix: 10–10.5px minimum; tabular numerals for stats/times/tables.
11. Loading states inconsistent: skeleton (Dashboard/Team) vs bare
    "Loading…" text cards (Daily Logs/Weekly). Fix: skeletons with
    `role=status` everywhere; one `.empty-state` pattern with next action.
12. Modal titles were `<div>`s; auth `<h1>` lived in the panel hidden on
    mobile (mobile had no h1). Fix: modal titles `<h2>`, auth form title
    is the `<h1>`, panel headline demoted to styled div.
13. Copy claimed "AI summaries"/"AI Productivity Summary" — summaries are
    local rule-based (QA pass already corrected README). Fix: copy now
    says weekly/productivity summary.
14. Long task/team/category names, emails: several spots could overflow
    (Settings profile, TeamView role/name, sidebar team label, stat
    sub-labels). Fix: `.truncate`/`overflow-wrap:anywhere` guards.

### Low
15. Undefined token `--sf3` in flatpickr overrides (hover did nothing).
16. Calendar other-month days at 30% opacity; toast could overflow small
    screens; install banner buttons could squeeze text.
17. ~485 inline `style={{}}` remain (Settings 81, Weekly 76). Worst
    repeated patterns extracted (`.section-label`, `.empty-state`,
    `.truncate`); full elimination deliberately not attempted — risk
    without rendered regression testing outweighs benefit.
