# Fix Implementation Report

All changes uncommitted in this clone for review. Grouped by area; see
BUG-REPORT for IDs and `git diff` for exact lines.

## Logic core
- `client/src/lib/helpers.js`: merged overlapping breaks in `getBreakSlots`;
  `esc()` no double-escape; `hexToRgba` NaN guard; null-safe `parseSlot`/
  `isBreakActivity`; slot-segment clipping; `durationMins()`; remaining-time
  clamps; `getDaySchedule` invalid-time fallback + working-days day-off.
- `client/src/lib/ai/providers/local.js`: min-day, zero-duration, idle gaps,
  per-date scheduled breaks, summary wording, null/outside-range safety,
  peak hour excludes breaks, trend date order.

## Data/auth
- `config/supabase.js` + `App.jsx`: missing-env placeholder + config screen.
- `context/ActivitiesContext.jsx`: paginated fetch, race guard, clear on
  user switch/logout.
- `context/AuthContext.jsx`: clear `ht_accounts` PII on sign-out; fresh
  account entry on sign-in.
- `pages/OnboardingPage.jsx`: profile upsert, preserve categories, overlap validation.
- `pages/AuthPage.jsx`: trim inputs, resend to current email, clear stale state.

## Pages/components
- Dashboard: date-aware labels, now-marker, delete error, orphan-log section,
  date-picker cleanup/showPicker.
- DailyLogs: stale-break filter, time sort, null-slot guard, loading, delete error.
- WeeklyReport: min-day, per-date scheduled breaks, active-days, heatmap
  union, top-activities/catMap break handling, share-cancel, loading, CatIcon.
- TeamView: profiles-only fetch, realtime rows, race guard, error/retry,
  narrow select, break-aware counts/latest.
- Settings: save error handling, private team fallback, dirty guard,
  discard-mode, overlap validation, category/photo error toasts, support links
  to the real repo (was hourly.app).
- ActivityModal: merged break total, slot-bounds + log-overlap validation.
- DayScheduleModal: overlap validation, explicit working-day persistence.
- ExportModal: slot union (overtime logs), deleted-category logs, range swap.
- CategoryModal: duplicate names, error-aware save. CropModal: PNG ext/type,
  error-aware profile update. SummaryCard: cache invalidation.
  useHourlyReminder: start after permission granted.

## Platform/docs
- `vercel.json`: security headers. `.env.example`: client-only, no secrets.
- `README.md`: accurate stack/deploy/env/schema instructions; server marked legacy.
- `supabase/schema.sql`: current_team() RLS helper, WITH CHECK, constraints,
  Avatar bucket + policies, search_path, optional unique-break index.
  **Owner must run this in Supabase; not applied by this change.**
- Deleted dead code: `client/src/api/ai.js`, `Scene1_Desktop.jsx/css`.
- Tests: `client/tests/helpers.test.js`, `client/tests/local-summary.test.js`,
  `npm test` script. QA docs: `qa-reports/` (10 files).
