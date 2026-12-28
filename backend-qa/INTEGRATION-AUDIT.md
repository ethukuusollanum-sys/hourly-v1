# Integration Audit — Hourly (2026-12-28)

| Integration | Status |
|---|---|
| Supabase Auth | Used; reset/verify/resend flows present. Owner: redirect allowlist, password policy, rate limits (dashboard). |
| Supabase Postgres/PostgREST | Used; RLS+privileges audited + executed locally. |
| Supabase Realtime | activities postgres_changes; publication ensured §11; client debounced; cleanup via removeChannel on unmount/account switch. |
| Supabase Storage | Avatar bucket, owner-only write, 2MB PNG, public URL read, listing blocked. Client size-checks before upload. |
| Vercel | Static + api/health.js; headers/CSP/HSTS in vercel.json; merges to main auto-deploy. Verify /api/health on preview (SPA rewrite precedence). |
| Google Fonts | CSS + font files; allowed in CSP. Privacy/availability dependency; self-hosting is a future option. |
| Anthropic | **Removed** — dead server proxy neutralized; summaries are local rule-based. No API key needed anywhere. |
| Email (own) | None — Supabase sends auth mail. N/A. |
| Payments/webhooks/cron/queues | None exist. N/A. |

Failure handling: profile load distinguishes missing-row vs error
(no onboarding trap); team-mode detection fails closed to solo on
transient errors; break-sync tolerates unique-violation races;
RPC-missing fallbacks keep client working before §11 SQL runs.
No retry loops that could duplicate writes; inserts are single-shot
except break-sync per-row 23505-tolerant retry.
