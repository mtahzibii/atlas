# HPDS Atlas — Design system 0.9.0

The interface uses Tailwind CSS, local Vazirmatn Variable, and RTL-first layouts. It is independent of application data and workflow rules.

## Visual tokens

| Token | Light theme | Purpose |
| --- | --- | --- |
| Brand | `#51A399` | HPDS identity, chart marks, decorative accents |
| Primary | `#276e65` | Accessible foreground and primary actions |
| Surface | `#ffffff` | Cards, navigation, forms |
| Background | `#f5f8f8` | Workspace canvas |
| Border | `#e2e8f0` | Subtle separation |
| Foreground | `#182230` | Main text |

Use a responsive 20–26px title in the workspace and `text-sm` for normal controls, 12px medium-weight captions for field labels, `text-base` for card headings, and `text-3xl` for key metrics. Inline checkbox and radio labels keep their normal readable size. The order creation and preview flow uses a compact 13px body/control scale and 16px section headings while preserving control hit areas. Avoid Latin letter-spacing applied to Persian text.

Use plain metadata grids with subtle section dividers for order summaries instead of separate boxes around every field. Keep long histories collapsed by default and use a descriptive accordion summary with a count. Display saved stage notes as compact labeled text, allowing multiline content to wrap.

## Shared components

- `Button`: primary, outline, ghost, reset, Excel and PDF variants; maintain keyboard and disabled states.
- `Input`, `controlClass`, `fieldClass`: consistent borders, labels, focus rings and invalid/disabled states. Native select and textarea share global base styles.
- `Badge`: semantic neutral, success, warning, danger and brand tones, with text labels rather than color alone.
- `Card` and `CardHeader`: standard surface, padding, heading, supporting text and optional action. Existing `panel` surfaces share tokens.
- Place list exports above their result table and keep search and reset actions beside the filters. Filter controls use compact desktop sizing and a 44px minimum height on touch screens.
- Use the shared horizontally scrollable section navigation for device details, catalog sections and report types.
- Tables: muted header, subtle alternating rows, hover feedback, and horizontal scrolling inside the containing card.
- Navigation: right-hand sidebar, icon-only desktop collapse, mobile overlay, nested-route active state, and persisted desktop preference.

## Responsive and accessibility rules

Use responsive grids with `min-w-0` and allow controls to wrap. Preserve logical RTL reading order and LTR identifiers when needed. Provide accessible names for icon-only controls, visible keyboard focus, and reduced-motion handling. Use actual numeric data for charts, and display the counts alongside the chart marks.
