# Accessibility Audit (WCAG 2.2 AA target)

Contrast computed programmatically from token values (node script,
relative-luminance formula); accent adjustment pinned by unit test.

Before → after (text on surface):
- Light accent themes on white: 1.91–3.96 → all ≥4.5 vs #f1f5f9
  (Teal #007961 4.91, Amber #866705 4.85, Green #16803d 4.58, …).
- Dark accent themes on #111827: Purple 4.48→4.86, Blue ac2 3.97→4.85,
  rest already ≥4.82 unchanged.
- Light semantic text on white: red 3.67→#be123c, orange 2.80→#c2410c,
  blue 3.68→#1d4ed8, purple 3.96→#7e22ce, green 2.28→#15803d (≥4.5).
- Body text already strong: dark tx 14.39, tx2 8.00, tx3 5.87;
  light tx 17.85, tx2 7.58, tx3 5.43 (on surface).
- Text on accent gradient: black (dark) 4.70–11.00; white (light,
  adjusted accents) 4.94–5.43. `--on-ac` token carries this.
- Category tag text: user colour (unpredictable) → neutral `--tx`.

Other:
- Headings: modal titles `<h2>`; auth form title is the sole `<h1>`
  (panel headline demoted; it was hidden on mobile). Page h1s existed.
- Focus: global `:focus-visible` accent outline (existing) now visible
  in light mode too because accent is darkened; dialog focus trap
  (existing `useDialogFocus`) untouched and re-verified by reading.
- Targets: icon buttons 32px visual/44px hit area (was 28px with
  overlapping hit areas); modal close 40px; inputs 44px; nav 42px.
- Colour-not-alone: slot state text labels, break icon+label, overtime
  badge text, category icon+name, toast icon+text, chart value labels +
  text summary line, donut legend with values.
- Forms: ActivityModal `aria-invalid`/`aria-describedby`; labels/htmlFor
  already present; error text 12px (was 11.5).
- Motion: `prefers-reduced-motion` block already present; splash skips.
- Loading: `role=status` + aria-label on skeletons/LoadingScreen;
  decorative spinner/icons `aria-hidden`.
Remaining: heatmap cells rely on title/aria-label per cell (verbose for
SR; a text summary exists in Weekly Summary), category colour dots are
decorative beside text (fine), flatpickr popup keyboard behaviour is
library-owned.
