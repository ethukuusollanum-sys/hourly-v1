# Regression Test Report

## Commands (final, this clone)
```
cd client
npm test                 # node --test tests/*.test.js
npx eslint src --quiet
VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build
npx vite preview --port 4173   # + curl smoke
```

## Results
| Check | Baseline | Final |
|---|---|---|
| Unit tests | none existed | **28 pass / 0 fail** |
| ESLint | 0 errors | 0 errors |
| Production build | pass (10.63s) | pass (10.94s) |
| Main JS | 536.31 kB / gzip 152.02 | 541.47 kB / gzip 153.52 |
| Smoke `/` | — | 200, 2335B, asset refs present |
| Smoke `/manifest.json` | — | 200 application/json |
| Smoke `/sw.js` | — | 200, cache `hourly-tracker-v7` |
| Smoke `/icons/icon-192.png` | — | 200 (1,469,967B — oversized, known) |
| npm audit | blocked (registry 403 policy_denied) | still blocked; no counts claimed |

## Regression coverage notes
- Every logic bug fixed in helpers/local summary has a failing-before/
  passing-after style test case (TC-04, 08, 13, 14, 18, 19, 21, 22, 24, 25, 26).
- Flexible-day behaviour (overtime/late/leave/holiday/dayoff/working-days)
  covered by TC-15..19, 24.
- UI/DB flows could not be regression-tested live (no test account);
  changes there are minimal, lint/build-verified, and listed for manual
  verification in FINAL-QA-REPORT.
