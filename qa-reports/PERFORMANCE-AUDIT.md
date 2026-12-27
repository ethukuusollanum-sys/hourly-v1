# Performance Audit (measured numbers only)

## Bundle (production build)
| Chunk | Baseline | After QA fixes |
|---|---|---|
| Main JS | 536.31 kB (gzip 152.02) | 541.47 kB (gzip 153.52) |
| CSS | 43.47 kB (gzip 8.70) | 43.47 kB (gzip 8.70) |
| ExcelJS (lazy) | 938.56 kB (gzip 271.04) | unchanged, lazy |
| WeeklyReport (lazy) | 35.38 kB | 35.93 kB |
| Settings (lazy) | 18.49 kB | 19.15 kB |
| TeamView (lazy) | 4.90 kB | 5.15 kB |

Main bundle +5.2 kB for pagination/validation/orphan-log UI — acceptable.
Vite chunk-size warning remains (main + ExcelJS > 500 kB); ExcelJS only
loads on export, which is the right trade-off.

## Fixed
- **Activities fetch**: paginated at 1000/page (correctness; same result set,
  more requests only when history actually exceeds 1000 rows).
- **TeamView N+1**: one query per teammate → profiles query + realtime
  context rows (zero extra activity queries).
- **Dead code removed**: `client/src/api/ai.js`, `Scene1_Desktop.jsx/css`
  (unreferenced; not in bundle, repo hygiene).

## Known, not fixed
- **PWA icons**: `icon-192.png` and `icon-512.png` are both ~1.5 MB
  (1024x1024). Not precached by the SW, but install/first paint pays.
  Binary replacement can't go through the text-only push path; resized
  192/512 files were prepared earlier for manual upload.
- **Realtime refetch**: any activities change refetches all pages.
  Bounded-window queries would change Team/Weekly semantics — follow-up.
- **No runtime timing measured**: no browser available; no LCP/INP claims.
