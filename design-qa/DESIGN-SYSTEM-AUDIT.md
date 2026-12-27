# Design System Audit & Standardization

Before: ~20 tokens (colour/radius/shadow/font/z-index/easing), no type or
spacing scale, hard-coded rgba tints of the default teal/orange/red in
CSS + JSX, button height contradiction (38 vs 40), semantic colours not
mode-aware, accent theme mode-blind.

Now (all in `client/src/styles/index.css` `:root` + light block):
- Colour: `--bg/--sf/--sf2` surfaces, `--bd/--bd2`, `--tx/--tx2/--tx3`,
  semantic `--red/--or/--bl/--pu/--gr` (mode-aware values), accent
  `--ac/--ac2/--acbg/--acbd` (contrast-adjusted per mode by
  `accessibleAccent()`), `--on-ac` text-on-accent (black dark / white
  light — both ≥4.5 on every adjusted gradient stop, unit-tested).
- Type scale tokens `--fs-cap…--fs-xl`; spacing `--sp1…--sp6`; radius
  `--rs/--r/--rl`; shadows `--sh/--sh-sm`; motion `--dur-fast/--dur/
  --dur-slow` + existing easings; z-index tokens already existed.
- Components standardized: buttons (4 variants × default/hover/active/
  focus-visible/disabled), inputs/selects/textarea (44px, focus ring,
  aria-invalid, disabled), chips (selected = tint + ring + accent text),
  tags (neutral ink, ellipsis), cards (subtle shadow, wrapping header),
  modals (16px radius, sticky header/footer, safe-area footer, bottom
  sheet ≤560px), sidebar nav (42px, active = tint + accent bar + semibold),
  bottom nav (accent-following pill), timeline rows (break = dashed card
  + icon + label, overtime = text badge, free/full = text), toasts
  (safe-area aware), empty states, section labels, skeletons.
- Tints derived with `color-mix()` from tokens instead of hard-coded
  rgba of default colours, so all 8 accent themes + both modes stay
  coherent. Remaining hard-coded hex in JSX is data, not styling:
  theme/category colour definitions and fallbacks.
- Not done: eliminating ~485 inline styles (documented risk), new
  component library, icon/font changes, brand colour changes.
