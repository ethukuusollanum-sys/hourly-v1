# Responsive Audit (static analysis — no browser available)

Breakpoints in code: ≤560 (new, modal/auth), ≤768 (sidebar→bottom nav),
769–1024 (tablet), ≥1600 (content max-width 1140). Widths reasoned:
360/390/430 phone, 768/1024 tablet, 1280/1440/1920 desktop.

Fixes:
- 360–430: timeline row reclaimed (time column 100→62px, padding 18→12,
  gap 12→8) so log content isn't squeezed beside +Log; stat grid
  `repeat(2,minmax(0,1fr))` (was minmax(150px) — overflow risk at 320px);
  stat value 21px nowrap, sub-label wraps; team grid 1 column; toasts
  full-width inset; install banner wraps.
- ≤560: modals become bottom sheets (full width, top radius, 94dvh,
  sticky header/footer, footer buttons split full-width, safe-area
  padding); auth form full-screen (no card chrome, safe-area bottom).
- 768: sidebar off-canvas (existing, visibility-hidden when closed),
  bottom nav with safe-area inset (existing), inputs 16px (existing,
  prevents iOS zoom).
- 1024: 2-col stats, 20px page padding. 1280/1440: unchanged 1060px
  content. 1920: content caps at 1140px instead of stretching.
- Horizontal overflow guards: `overflow-x:hidden` body (existing),
  truncation/wrap guards on names/emails/team label/stat text, heatmap
  region scrolls horizontally (existing), modal `overscroll-behavior`.
- PWA safe areas: bottom nav, sticky save bar, modal footer, toasts,
  auth — all `env(safe-area-inset-*)` aware.

Not verified: actual rendering at any width (no chromium/playwright in
environment; authenticated screens also need a test account). Recommend
screenshot pass at 360/390/768/1440 in both modes before/after merge.
