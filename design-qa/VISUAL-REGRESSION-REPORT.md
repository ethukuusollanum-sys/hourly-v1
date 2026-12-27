# Visual Regression Report

Honest scope: **no rendered screenshots were taken** — this environment
has no chromium/playwright and authenticated screens need a test
Supabase account (production data must not be used). No before/after
images are claimed.

What was verified instead:
- `npm test`: 41/41 pass (40 existing + new accent-contrast test).
- `npm run lint`: 0 errors (154 pre-existing warnings, mostly
  JSX-unused-vars config noise; unchanged in kind).
- `npm run build` (dummy Supabase env): succeeds; main chunk 545.65 kB
  (gzip 155.15), ExcelJS lazy chunk unchanged.
- `vite preview` smoke: `/` HTTP 200.
- Contrast: computed from token values for all 8 accent themes ×
  dark/light, semantic colours, body text, on-accent text (numbers in
  ACCESSIBILITY-AUDIT.md).
- Static responsive reasoning at 360/390/430/768/1024/1280/1440/1920
  (RESPONSIVE-AUDIT.md).

Recommended before merge: screenshot Auth + Dashboard + Weekly +
Settings + one modal at 390px and 1440px, dark + light, Teal + Amber
themes; confirm bottom-sheet modal and light-mode accent darkness feel
right to the owner (brand hue preserved, lightness reduced in light).
