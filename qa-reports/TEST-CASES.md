# Test Cases (executed results only)

Automated: `cd client && npm test` → **28 tests, 28 pass, 0 fail** (final run).
Each row below is a real `node:test` case in `client/tests/`.

| ID | Module | Scenario | Expected | Actual | Status |
|---|---|---|---|---|---|
| TC-01 | helpers.getSlots | On-hour, partial first/last, invalid range | Exact slot lists, [] for end<=start | As expected | Pass |
| TC-02 | helpers.timeToMin | 08:30, 24:00, garbage/null | 510, 1440, 0 | As expected | Pass |
| TC-03 | helpers.getBreakSlots | Break inside/straddling slots, empty, reversed | Overlap minutes per slot | As expected | Pass |
| TC-04 | helpers.getBreakSlots | Overlapping breaks 13-14 + 13:30-14:30 | One entry/slot, 60+30 (regression: was duplicate 60+30 in one slot) | As expected after fix | Pass |
| TC-05 | helpers.localDateString | Local fields near midnight | Local YYYY-MM-DD | As expected | Pass |
| TC-06 | helpers.isBreakActivity | Flag/id/renamed/null categories | Correct, no crash | As expected | Pass |
| TC-07 | helpers.parseSlot | Normal + null slot | Parsed / 0 duration, no crash | As expected | Pass |
| TC-08 | helpers.getSlotSegments | Break+log fill slot; log before slot | No availability; outside log clipped | As expected after fix | Pass |
| TC-09 | helpers.hasOverlapWithBreaks | Touching edges vs overlap | Edge touch = no overlap | As expected | Pass |
| TC-10 | helpers.getSuggestedWorkStart | Free, after break, full | 09:00 / 13:30 / null | As expected | Pass |
| TC-11 | helpers.calculateRemainingTime | Normal, over-full, negative duration | 10 / 0 / 60 | As expected | Pass |
| TC-12 | helpers.durationMins | 45, explicit 0, null, missing, negative | 45/0/60/60/0 | As expected | Pass |
| TC-13 | helpers.esc | `A & B <x>` as React text | Unchanged (no `&amp;`) | As expected after fix | Pass |
| TC-14 | helpers.hexToRgba | Valid/invalid/null hex | rgba / fallback, never NaN | As expected after fix | Pass |
| TC-15 | getDaySchedule | No override, null settings | Usual schedule, defaults | As expected | Pass |
| TC-16 | getDaySchedule | Late 09:00 + OT to 19:30 + short break | lateStart, OT 120m, 11 slots | As expected | Pass |
| TC-17 | getDaySchedule | Leave/holiday/dayoff, preserved times, bogus type | Non-working; times kept; bogus=work | As expected | Pass |
| TC-18 | getDaySchedule | Invalid override times; skipped breaks | Fall back to usual; [] breaks | As expected after fix | Pass |
| TC-19 | getDaySchedule | Sunday with Mon-Sat workingDays; explicit work; OT override | dayoff / work / work | As expected after fix | Pass |
| TC-20 | local.computeStats | Totals/focus/active days | 180 work, 30 break, 86% | As expected | Pass |
| TC-21 | local.computeStats | Min day (regression: always 0) | Smallest positive day = 60 | As expected after fix | Pass |
| TC-22 | local.computeStats | Zero-duration + outside-range logs | Count 0; outside ignored | As expected after fix | Pass |
| TC-23 | local.computeStats | Empty/null activities+categories | Zeros, no crash | As expected | Pass |
| TC-24 | local.computeStats | Scheduled breaks with leave + skipped-break days | 90m (3 of 5 days) | As expected after fix | Pass |
| TC-25 | local.computeStats | Idle gap after 30m session | 1 gap, 90m | As expected after fix | Pass |
| TC-26 | local.generate | Weekly summary break wording | `30m (2h 30m scheduled)`, no double-count sum | As expected after fix | Pass |
| TC-27 | local.generate | No data | null summary, no recommendations | As expected | Pass |
| TC-28 | build/lint/smoke | Build, ESLint, preview curl /, manifest, sw.js, icon | All pass / HTTP 200 | As expected | Pass |

## Blocked test cases (not executed)
| ID | Scenario | Blocker |
|---|---|---|
| TC-B1 | Sign-up → verify → onboarding → first log (live) | No test Supabase project/account; prod must not be used |
| TC-B2 | Log CRUD + break-sync writes against DB | Same |
| TC-B3 | Team view with real teammates / RLS behaviour | Same |
| TC-B4 | Photo upload to Avatar bucket | Same |
| TC-B5 | Excel export download/open | Needs browser; export logic audited statically |
| TC-B6 | Responsive rendering 360-1920px, light/dark | No browser; static CSS audit only |
| TC-B7 | Chrome/Edge/Firefox/Safari rendering | No browsers available |
| TC-B8 | Dependency vulnerability scan | npm audit endpoint blocked by registry policy |
