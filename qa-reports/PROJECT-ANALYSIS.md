# Project Analysis — hourly-v1 @ 752eed3

## What it is
Hourly Tracker (Team Edition): log work hour-by-hour against a daily schedule,
with per-day overrides (late start, overtime, edited/skipped breaks,
holiday/leave/day-off), team visibility, weekly analytics, local rule-based
summaries, Excel export, PWA install + hourly reminders.

## Architecture
- **Client** (`client/`): React 18 + Vite SPA, React Router (/, /daily, /team,
  /weekly, /settings). Dashboard eager; other pages + Export/Category/Crop/
  AccSwitcher modals lazy. State: Auth/Activities/Toast contexts; modal control
  via `window.__*` globals. Styling: single `styles/index.css`, CSS variables,
  light/dark via `data-theme`.
- **Backend**: Supabase only — Auth (email/password, reset, verification),
  PostgreSQL (`profiles`, `activities`), RLS, Realtime on `activities`,
  Storage bucket `Avatar` for profile photos. No app server in production.
- **Deploy**: Vercel from repo root; `vercel.json` builds `client/`, serves
  `client/dist`, SPA rewrite, security headers. `api/health.js` serverless
  endpoint. Service worker: network-first HTML, cache-first hashed assets.
- **Legacy**: `server/` Express + Anthropic proxy is NOT deployed and NOT
  called by the client (verified by grep). Documented, not deleted (product call).

## Data model
- `profiles(id, name, email, photo_url, settings JSONB, categories JSONB)`.
  Settings hold workStart/workEnd/breakSlots/workingDays/team/role/notif/theme
  and `dayOverrides[date] = {type?, workStart?, workEnd?, breakSlots?}`.
- `activities(id, user_id, name, category, duration, notes, date, slot,
  is_break, work_start, created_at, updated_at)`. Scheduled breaks are
  materialised as `is_break` rows for today by `useBreakSync`.
- Team membership is a free-text `settings.team` string; RLS grants teammate
  SELECT on profiles/activities by matching string. **Known P1, blocked**
  (see SECURITY-AUDIT for migration plan).

## Baseline (before QA fixes, this clone)
- `npm install` ok (260 pkgs), build ok, `eslint src --quiet` 0 errors.
- Main JS 536.31 kB (gzip 152.02), CSS 43.47 kB (gzip 8.70),
  ExcelJS lazy chunk 938.56 kB (gzip 271.04). Chunk-size warning present.
- `npm audit`: BLOCKED — registry policy denied the audit endpoint
  (403 policy_denied). No vulnerability counts available; none invented.
- Tests before: none. CI: none.
