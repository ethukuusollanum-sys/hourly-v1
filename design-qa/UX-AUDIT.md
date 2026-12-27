# UX Audit

Heuristics pass (Nielsen) over first-time + returning flows. Workflows,
business logic and calculations untouched; changes are presentational.

- **Visibility of status:** skeletons now consistent (Dashboard, Daily
  Logs, Weekly, Team) with `role=status`; toasts unchanged (icon + text,
  not colour-alone); slot states already labelled in text (Full / Xm free
  / Overtime / Break card) — kept, legend retained.
- **Recognition over recall:** Dashboard date now human-first
  ("Today"/"Sunday, December 27, 2026", ISO secondary). Category tags
  keep icon + name; colour is decoration, not the only signal.
- **Cognitive load:** removed the daily redundant timeline banner;
  Weekly "More detail" progressive disclosure kept; onboarding
  defaults-first kept. One primary action per modal/screen verified
  (Save Log / Adjust day / Go to Dashboard empty-state CTA).
- **Error prevention/recovery:** ActivityModal errors now associated via
  `aria-invalid` + `aria-describedby`; save-reason text in footer kept;
  ConfirmModal focus-on-cancel kept.
- **Consistency:** one button system (primary/secondary/ghost/danger,
  40px, unified disabled/active/focus), one empty-state pattern, one
  section-label pattern in Settings, accent theme now applies to heatmap
  and bottom nav (previously fixed teal/emerald broke the mental model).
- **Flexibility:** touch targets ≥40px (44px hit area on icon buttons,
  44px inputs); modal footer actions full-width split on ≤560px.
- Remaining (documented, not changed): account switcher still logs out
  (known product issue); lazy-modal first click can no-op (toast covers
  Export/Category; ActivityModal is eager); ~485 inline styles remain.
