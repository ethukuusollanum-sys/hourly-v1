# Bug Report — Backend Audit (2026-12-28)

Severity: P0 critical, P1 high, P2 medium, P3 low. All "Fixed"
items are implemented on branch backend-audit-fixes; SQL items take
effect when the owner re-runs schema.sql after client deploy.

| ID | Sev | Bug | Root cause | Status |
|---|---|---|---|---|
| B-01 | P1 | Co-members could read profiles.settings/categories via API | RLS row-level only | Fixed §11 column privileges + RPCs |
| B-02 | P1 | Any member could read teams.join_code and invite anyone | join_code selectable by members | Fixed: owner-only via RPC, column revoked |
| B-03 | P1 | Join-code guessing unlimited; codes from predictable random() | No throttle; weak RNG; 8 chars | Fixed: 10-char CSPRNG + 10 fails/hr |
| B-04 | P1 | Dead server/ = unauthenticated Anthropic proxy, open CORS | Legacy code kept runnable | Fixed: neutralized stub, deps removed (delete folder = owner) |
| B-05 | P2 | Direct teams INSERT/UPDATE bypassed RPC invariants (weak join_code) | Permissive policies + grants | Fixed: revoked, RPC-only |
| B-06 | P2 | team_members self-DELETE bypassed owner promotion | DELETE policy allowed self | Fixed: owner-remove only; leave via RPC |
| B-07 | P2 | Settings JSONB whole-write clobbered concurrent edits | Stale profile spread on save | Fixed: diff-merge + optimistic updated_at |
| B-08 | P2 | Duplicate break rows from two tabs/devices double-counted | No unique constraint; batch insert race | Fixed: dedupe + unique index + 23505-tolerant client |
| B-09 | P2 | Client could forge created_at/updated_at/user_id | Table-level grants + client timestamps | Fixed: column grants, DB timestamps |
| B-10 | P2 | Profile email spoofable (teammate impersonation) | No check vs auth email | Fixed: trigger |
| B-11 | P2 | Unbounded settings/categories/text/avatar uploads | No size constraints | Fixed: constraints + bucket limits + client checks |
| B-12 | P2 | Fake success on RLS-blocked update/delete (0 rows) | No row-count verification | Fixed: .select('id') checks |
| B-13 | P2 | Double-click double-insert in log modal | Async state guard | Fixed: ref guard |
| B-14 | P2 | Realtime event = full-history reload storm | No debounce | Fixed: 600ms debounce/coalesce |
| B-15 | P3 | Raw Postgres errors shown to users | err.message in toast | Fixed: friendlyDbError |
| B-16 | P3 | Signup trigger could fail if profile pre-existed; unbounded name | No ON CONFLICT/truncation | Fixed |
| B-17 | P3 | Anonymous storage listing of all avatars | Public SELECT policy | Fixed: own-file select only |
| B-18 | P3 | Health endpoint accepted any method, cacheable | Bare handler | Fixed: GET/HEAD, no-store |
| B-19 | P3 | No CSP/HSTS | Deferred in QA pass | Fixed: CSP w/ watchdog hash + HSTS (preview-test) |
| B-20 | P3 | Password minimum 6; signup redirect relied on dashboard | Client defaults | Fixed: 8 + emailRedirectTo |
| B-21 | P3 | Redundant indexes; NOT VALID constraints never validated | Drift | Fixed: dropped; guarded VALIDATE |
| B-22 | P3 | Concurrent leave_team could race owner promotion | No locking | Fixed: team row FOR UPDATE |

Documented only: whole-history activity load; overlap rules
client-only; membership-helper oracle; style-src unsafe-inline;
dependency CVE status unknown (npm audit endpoint error);
no CI/staging; ~485 inline styles (design pass).
