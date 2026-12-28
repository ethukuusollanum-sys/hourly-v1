# Business Logic Audit — Hourly (2026-12-28)

Rules verified against code (client helpers + RPCs + constraints);
no business rules invented. Anti-abuse caps added are flagged.

- Logging: duration >0, within slot, no overlap with breaks/logs,
  no future dates (client); DB enforces duration 0–1440, name 1–200,
  slot format/ordering, date 2000–2100 (new). Overlap rules remain
  client-side only — a direct API caller can insert overlapping own
  logs. Accepted: self-data only, reports tolerate it.
- Breaks: scheduled breaks materialize for today only; reports
  synthesize uncovered scheduled break time (PR #13). Duplicate break
  rows now impossible (unique index) — previously two tabs could
  double-count break time.
- Day types: holiday/leave/day-off via settings.dayOverrides;
  settings merge guard prevents stale-screen clobber of overrides.
- Teams: one primary team in UI (earliest membership); owner
  promotion to earliest member on leave; last member out deletes
  team; join code rotation owner-only. **New caps (anti-abuse, owner
  may tune): max 20 memberships/user, 10 failed joins/hour.**
- Categories: custom category ids resolved to names (PR #13);
  categories array ≤100 / ≤32KB now enforced.
- Reports/exports: summary-first, day-type aware (PR #13); category
  share %; scheduled-break capture without double count.
- Timestamps: created_at/updated_at now DB-owned; client backdating
  of created_at no longer possible (date/slot remain user-chosen by
  design for back-filling logs).
- Settings: work/break validation client-side (breaks within work
  hours, non-overlapping); DB only bounds JSONB size/shape.
