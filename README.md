# ⏱ Hourly Tracker — Team Edition

> React + Vite + Supabase. Track every hour, with overtime, editable breaks,
> holiday/leave/day-off, team view, weekly reports and Excel export.
> Summaries are generated locally in the browser (rule-based) — no AI API
> key is used by the deployed app.

Production: https://hourly-tracker-v1.vercel.app (Vercel, deploys from
`main` of this repo; `vercel.json` builds `client/` and serves `client/dist`).

## Project structure

```
├── client/            # React 18 + Vite frontend (the deployed app)
│   ├── public/        # PWA manifest, service worker, icons
│   └── src/
│       ├── components/  # Layout, modals (log, adjust day, export, …)
│       ├── config/      # Supabase client
│       ├── context/     # Auth, Activities, Toast
│       ├── hooks/       # Break sync, reminders, dialog focus
│       ├── lib/         # Helpers, team membership, local summary
│       └── pages/       # Dashboard, Daily Logs, Team, Weekly, Settings
├── api/health.js      # Vercel serverless health endpoint (/api/health)
├── supabase/schema.sql  # Tables, RLS policies, storage bucket, constraints
├── server/            # LEGACY Express/Anthropic proxy — NEUTRALIZED stub,
│                      # not deployed, not used. Delete this folder.
├── backend-qa/        # Backend audit (2026-12-28): DB/RLS/API/security
└── qa-reports/        # QA analysis, test cases, bug/security/perf audits
```

## Quick start

### 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, paste and run `supabase/schema.sql` (safe to re-run).
   This creates the tables, RLS policies, the **`Avatar`** storage bucket
   (exact name — the client uploads profile photos there) and constraints.
   > Editing `schema.sql` does not change a live database. After pulling
   > schema changes (e.g. the `work_start` column), re-run the file.
3. **Authentication → Providers → Email**: enable it. Add your site URL
   (e.g. `https://hourly-tracker-v1.vercel.app`) under
   **Authentication → URL Configuration → Redirect URLs** so password-reset
   links work.
4. From **Project Settings → API**, copy the Project URL and the
   **anon public** key.

### 2. Configure the client environment

```bash
cp .env.example client/.env
```

Fill in only:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

⚠️ Anything prefixed `VITE_` is embedded in the browser bundle and visible
to every visitor. **Never** put the `service_role` key (or any secret) in
`client/.env`. The anon key is safe to expose because Row Level Security
controls access.

### 3. Install, test, run

```bash
cd client
npm install
npm test          # node:test unit tests (no extra dependencies)
npm run lint
npm run dev       # http://localhost:5173
npm run build     # production build to client/dist
```

## Deployment (Vercel)

Import this repo root as one project. `vercel.json` already sets the build
command (`cd client && npm install && npm run build`), output directory
(`client/dist`), SPA rewrite and security headers. Set the two
`VITE_SUPABASE_*` environment variables in the Vercel project. Merges to
`main` deploy to production; branch pushes get preview deployments.
There is no separate server deployment.

## Teams & join codes

Team access is membership-based: `teams` + `team_members` tables, RLS
co-membership checks, and 10-character join codes (legacy 8-char codes
still work; guessing is throttled to 10 failed attempts/hour/user) (Settings → Team:
create a team, share its code, join with a code, leave; owners can
regenerate the code). The team **name** alone grants nothing —
`settings.team` is display-only.

**Migration rollout order matters** (existing deployments):
1. Deploy this client first — it is dual-mode and falls back to legacy
   `settings.team` string matching while the `teams` tables don't exist.
2. Then run `supabase/schema.sql` in the Supabase SQL Editor (idempotent;
   backfills one team per existing team-name string).
3. Verify with two accounts per `supabase/TEAM-MIGRATION.md`
   (create/join/leave, and that changing `settings.team` grants nothing).

Fresh installs just run `schema.sql` once, as in Quick start above.

**Backend-hardening rollout (§11 of schema.sql, 2026-12-28):** same
order — deploy the client first (dual-mode RPC-first with fallbacks),
then re-run `schema.sql`. After it runs, co-members cannot read
`profiles.settings`/`categories` or `teams.join_code` via the API,
direct writes to `teams` are revoked, duplicate break rows are
de-duplicated and prevented, and join-code guessing is throttled.
See `backend-qa/PRODUCTION-READINESS-REPORT.md` for the owner checklist
(incl. Supabase dashboard settings SQL cannot change).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Lucide icons |
| Backend | Supabase (PostgreSQL, Auth, Realtime, Storage) |
| Summaries | Local rule-based provider (`client/src/lib/ai/providers/local.js`) |
| Export | ExcelJS (lazy-loaded) |
| PWA | Service worker + manifest |
