# Component Improvements

- Buttons `.btn/.bp/.bs/.bg2/.bdr`: 40px single height, 1px border
  contract, unified disabled (opacity .45 + not-allowed), active press,
  primary hover brightness (not opacity), token-derived shadow.
- Inputs: 44px, focus ring, `[aria-invalid]` ring, disabled state,
  placeholder opacity pinned.
- Chips: selected state adds inset ring (not colour alone); disabled.
- Tags: 11px, neutral ink, ellipsis at container width.
- Cards/stat cards: subtle shadow token, wrapping header, min-width:0,
  tabular nowrap values.
- Modals: radius token, sticky mh/mf, overscroll contain, bottom sheet.
- Icon buttons: 32px/44px hit area, non-overlapping.
- Nav items: 42px, active bar; bottom nav accent pill.
- Timeline: token break tint, dashed break card, legend token colours.
- Empty state / section label / truncate utilities added; skeletons
  labelled. Flatpickr `--sf3` typo fixed to `--sf2`.
- Theme engine: `accessibleAccent()` + `contrastRatio()` exported from
  helpers.js, unit-tested; `applyMode`/`loadMode` re-derive accent.
