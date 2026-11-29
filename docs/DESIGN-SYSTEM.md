# HPDS Atlas — Design system 0.9.0

The interface uses Tailwind CSS, local Vazirmatn Variable, and RTL-first layouts. It is independent of application data and workflow rules.

## Visual tokens

| Token | Light theme | Purpose |
| --- | --- | --- |
| Brand | `#51A399` | HPDS identity, chart marks, decorative accents |
| Primary | `#276e65` | Accessible foreground and primary actions |
| Surface | `#ffffff` | Cards, navigation, forms |
| Background | `#f8fafc` | Workspace canvas |
| Border | `#e2e8f0` | Subtle separation |
| Foreground | `#182230` | Main text |

Use `text-sm` for normal controls, `text-xs` for supporting labels, `text-base` for card headings, `text-2xl` or `text-3xl` for page titles and key metrics. Prefer medium-weight labels and bold headings. Avoid Latin letter-spacing applied to Persian text.

## Shared components

- `Button`: primary, outline, ghost, reset, Excel and PDF variants; maintain keyboard and disabled states.
- `Input`, `controlClass`, `fieldClass`: consistent borders, labels, focus rings and invalid/disabled states. Native select and textarea share global base styles.
- `Badge`: semantic neutral, success, warning, danger and brand tones, with text labels rather than color alone.
- `Card` and `CardHeader`: standard surface, padding, heading, supporting text and optional action. Existing `panel` surfaces share tokens.
- Tables: muted header, subtle alternating rows, hover feedback, and horizontal scrolling inside the containing card.
- Navigation: right-hand sidebar, icon-only desktop collapse, mobile overlay, nested-route active state, and persisted desktop preference.

## Responsive and accessibility rules

Use responsive grids with `min-w-0` and allow controls to wrap. Preserve logical RTL reading order and LTR identifiers when needed. Provide accessible names for icon-only controls, visible keyboard focus, and reduced-motion handling. Use actual numeric data for charts, and display the counts alongside the chart marks.
