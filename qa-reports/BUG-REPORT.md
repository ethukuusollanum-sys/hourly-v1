# Bug Report

Severity: P0 critical, P1 high, P2 medium, P3 low. Status Fixed = code changed
in this working tree (uncommitted); Documented = not fixed, blocker stated.

## Fixed
| ID | Sev | Title / module | Root cause | Fix |
|---|---|---|---|---|
| BUG-01 | P1 | Blank page when Supabase env missing (config) | `createClient('','')` throws at import, before ErrorBoundary | Placeholder client + `isSupabaseConfigured`; App shows config error |
| BUG-02 | P1 | Blank team joins shared "My Team" (Settings) | `team.trim() || 'My Team'` fallback | Keep current/private generated team |
| BUG-03 | P1 | Onboarding loops forever / wipes categories | `update()` 0 rows, no error; unconditional DEFAULT_CATEGORIES | `upsert`; seed categories only if empty |
| BUG-04 | P1 | Overlapping breaks double-count + duplicate break rows | `getBreakSlots` emitted per-break entries (90m in 60m slot) | Merge windows, one capped entry/slot; validators reject overlaps |
| BUG-05 | P1 | Activities silently truncate at 1000 rows | Single unbounded select (PostgREST cap) | Paginated fetch (1000/page, stable order) + race guard + clear on user switch |
| BUG-06 | P2 | Settings/category/photo saves toast success on DB error | `onUpdate` result unchecked; `user.update` doesn't exist | Check `{error}`, keep dirty, `supabase.auth.updateUser` |
| BUG-07 | P2 | Unsaved Settings edits wiped by profile refresh | `[profile]` effect resets form unconditionally | Skip sync while dirty |
| BUG-08 | P2 | Least-active day always 0 (Weekly + summary) | `Math.min(...positive, 0)` | Smallest positive day |
| BUG-09 | P2 | Zero-duration logs count as 60m everywhere | `parseInt(duration) || 60` | `durationMins()` helper used across stats/export/display |
| BUG-10 | P2 | Summary break text double-counts scheduled+logged | totalBreak became logged-only, wording kept sum | Wording fixed; scheduled breaks per-date (leave=0) |
| BUG-11 | P2 | Idle-gap maths wrong | Used first session's duration for every gap | Previous session's own duration |
| BUG-12 | P2 | TeamView frozen at mount, N+1, errors as empty, breaks as tasks | Per-mate queries, no refresh/race guard, `select('*')` | Profiles-only query + realtime context rows, narrow select, error/retry, break-aware counts |
| BUG-13 | P2 | Export drops overtime/off-schedule + deleted-category logs | Sheets iterate usual slots; filter only current categories | Slot union from logs; include log categories; reversed custom range swapped |
| BUG-14 | P2 | Log can start before slot / overlap another log | Validation checked remaining+breaks only | Slot-bounds + log-overlap checks in canSave/save |
| BUG-15 | P2 | Working-days setting ignored (Sunday full timeline) | `getDaySchedule` ignored `workingDays` | Non-working weekday = dayoff unless explicit override |
| BUG-16 | P2 | Past-day leave/break edits leave stale break rows in stats | Break sync only today/Dashboard | DailyLogs + Weekly filter stale break rows by date schedule |
| BUG-17 | P2 | Weekly stats mix populations; scheduled breaks ignore overrides; heatmap hides OT | Default-schedule maths | Per-date scheduled breaks, active-days within working days, heatmap slot union, top-activities exclude breaks |
| BUG-18 | P2 | Account PII stays in localStorage after logout | `ht_accounts` never cleared | Clear on SIGNED_OUT (switcher list no longer persists across logout) |
| BUG-19 | P2 | Reminder never starts after granting permission | Permission checked synchronously after request | Start interval when promise resolves granted |
| BUG-20 | P2 | Summary cache stale after editing a log | Invalidation keyed on activity count only | Invalidate on any activities change |
| BUG-21 | P3 | Double-escaped text (`R&amp;D`) | `esc()` HTML-escapes React text children | `esc()` is plain stringifier |
| BUG-22 | P3 | Discard doesn't revert light/dark mode | `initialMode` re-read every render | Captured once on mount |
| BUG-23 | P3 | Resend verification sent to stale email; untrimmed inputs | Stale `vfyEmail`; no trim | Resend to current email; trim email/name |
| BUG-24 | P3 | Share-cancel copies to clipboard; clipboard errors unhandled | AbortError fell into fallback | Only fall back when share API absent; catch errors |
| BUG-25 | P3 | Dashboard labels/now-marker wrong on other dates; orphan logs invisible after hours change | Hardcoded "Today"; hour-only compare; slot-only render | Date-aware labels, time-range+isToday, "Outside current schedule" section with edit/delete |
| BUG-26 | P3 | Silent delete failures; lazy-modal dead clicks; date-picker DOM leak | Unchecked errors; `if (window.__x)` guards; no cancel cleanup | Error toasts; loading toast; `showPicker()` + cancel cleanup |
| BUG-27 | P3 | Category duplicates; crop upload ext/content-type mismatch | No dup check; ext from source file, blob always PNG | Duplicate-name check; always `.png`/`image/png` |
| BUG-28 | P3 | Dead code + false README/env instructions | Unreferenced `api/ai.js`, `Scene1_Desktop`; Claude claims; service-role in client env example | Deleted dead code; README/.env.example corrected |
| BUG-29 | P3 | No security headers | vercel.json had none | nosniff, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy (CSP documented, not added) |
| BUG-30 | P3 | Schema: recursive RLS, no constraints, bucket mismatch, trigger search_path | Self-referential policies; `avatars` vs `Avatar` | `current_team()` definer fn, WITH CHECK, NOT VALID constraints, Avatar bucket+policies, search_path (owner must run SQL) |

| BUG-39 | P1 | Cross-account profile race; malformed theme = infinite loading | No cancellation in loadProfile; applyTheme throw skipped setLoading(false) | Capture uid, ignore stale, try/finally, theme shape guard |
| BUG-40 | P1 | TimePicker stale onChange reverts break edits | Flatpickr closure captured first onChange | onChange ref updated per render; clear on empty |
| BUG-41 | P2 | Duplicate rows from realtime+optimistic append; channel reuse | Append without id check; fixed channel name | Dedupe by id; per-user/team channel + removeChannel |
| BUG-42 | P2 | ConfirmModal second call orphans first promise; nested Escape | resolveRef overwritten; no stopPropagation | Resolve previous false; capture-phase Escape |
| BUG-43 | P2 | CropModal wrong/stuck photo, dead Square, upload race | imgSrc not reset, async promise executor, revoke-before-fetch, always circular | Reset+reader error, proper promise, capture blob first, honour shape |
| BUG-44 | P2 | Mobile sidebar unreachable (Export/switcher/sign-out) | sidebarOpen never set true | Hamburger toggle in mobile bar |
| BUG-45 | P2 | Summary period race; auth session resurrection race | No request token; getSession after SIGNED_OUT | Sequence guards both |
| BUG-46 | P2 | Break sync wedges when schedule changes mid-run | runningRef early-return, no retrigger | Pending flag + re-check tick |
| BUG-47 | P3 | SW caches error page as offline fallback; installing null crash | No res.ok check | Cache only ok; null guard; noscript added |
| BUG-48 | P3 | AccSwitcher removal not reflected; Enter on Remove logs out | Non-state prop; nested interactive keydown bubble | Local list state; keydown stopPropagation |
| BUG-49 | P3 | Light theme dark auth screens; modal 92vh; toast overflow; hover-only remove | loadMode only in Layout; CSS | loadMode before first paint; 92dvh; toast max-width; focus/touch opacity |

## Documented, not fixed
| ID | Sev | Issue | Blocker / exact next step |
|---|---|---|---|
| BUG-31 | P1 | Team = guessable free-text string; anyone typing it reads teammates' profiles (email/settings) + full activity history via RLS | Needs schema migration + product decisions (invite flow). Plan in SECURITY-AUDIT. Do not half-fix. |
| BUG-32 | P2 | Whole-settings JSONB overwrite clobbers concurrent tab/device edits (incl. dayOverrides) | Needs server-side merge (RPC jsonb patch) or refetch-before-write + profile realtime; design decision |
| BUG-33 | P2 | Account switcher actually logs out (no real multi-session) | Supabase single-session; real switching needs stored refresh tokens (security design) |
| BUG-34 | P2 | Dead Express/Anthropic `server/` still in repo | Deletion is a product call; README now marks it legacy/not deployed |
| BUG-35 | P2 | Oversized PWA icons (1.5 MB each, 1024px in 192/512 slots) | Binary files can't go through the text-only push path; resized files already prepared for manual upload |
| BUG-36 | P3 | Overnight shifts (22:00-06:00) impossible | Schedule model assumes same-day; product decision |
| BUG-37 | P3 | No midnight rollover re-render; malformed JSONB can crash render | Needs date-tick + settings normalisation pass; lower risk, follow-up |
| BUG-38 | P3 | Old dependencies (mid-2024), no CI | `npm audit` blocked here; upgrade + CI is a separate change with regression pass |
