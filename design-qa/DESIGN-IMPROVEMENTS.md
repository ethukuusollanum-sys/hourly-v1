# Design Improvements (implemented)

Per screen/component, before → after in words:
- **Auth:** light mode panel text invisible-on-dark → pinned dark brand
  tokens; mobile card-in-card chrome → full-screen form; "AI summaries"
  copy → honest summary copy; sole h1 is the form title.
- **Onboarding:** inherits button/input/modal-system upgrades (44px
  inputs, unified states); defaults-first flow untouched.
- **Dashboard:** redundant daily banner removed; human date primary;
  break/legend/banner colours follow tokens/theme; edit/delete targets
  no longer overlap; skeleton labelled; mobile timeline wider content.
- **Daily Logs:** bare "Loading…"/empty text → skeleton + empty state
  with next action; time column tabular, narrower; names wrap safely.
- **Team View:** name/role truncation, latest-task wrap, micro-labels
  9.5→10.5px, skeleton already present kept.
- **Weekly Report:** loading skeleton; empty state pattern; chart labels
  ≥10.5px; heatmap follows accent theme (was fixed teal); category names
  neutral ink; medal ranks readable in light mode; sticky week bar offset.
- **Settings:** six copy-pasted inline section-label styles → one class;
  profile name/email truncate; category tags neutral ink.
- **Layout/nav:** active nav = tint + accent bar + semibold; bottom-nav
  pill follows accent (was fixed emerald); logo/avatar icon colour via
  `--on-ac`; install banner wraps on small screens.
- **Modals (all):** h2 titles, 40px close, sticky header/footer,
  bottom-sheet on ≤560px with split footer actions, safe-area footer.
- **ActivityModal:** error association aria-invalid/describedby.
- **ConfirmModal:** h2 title, token tints. **Crop/Category/Export/
  AccSwitcher/DaySchedule:** heading + close-target + sheet treatment.
- **Toast/Loading/Splash/ErrorBoundary:** safe-area toasts, status role,
  aria-hidden decoration; splash/error already sound, untouched visually.
- **SummaryCard:** "AI Productivity Summary" → "Productivity Summary".
