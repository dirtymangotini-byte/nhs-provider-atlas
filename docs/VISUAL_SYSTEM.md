# Visual system

The light-only visual system for Provider Atlas v1.34.0. All values live in `web/src/styles/tokens.css`; shared rules live in `web/src/styles/visual-system.css`. New screens use these steps instead of hard-coded sizes.

## 8 point grid

Use the grid tokens for page padding, card padding, gaps, margins and section rhythm.

| Token | Step | Use |
| --- | --- | --- |
| `--grid-1` | 4 px | Tight icon and badge offsets only |
| `--grid-2` | 8 px | Compact gaps and small inline spacing |
| `--grid-3` | 16 px | Default gap, card padding, page side padding |
| `--grid-4` | 24 px | Comfortable panel padding and block spacing |
| `--grid-5` | 32 px | Section padding and large gaps |
| `--grid-6` | 48 px | Section rhythm and page top/bottom spacing |
| `--grid-7` | 64 px | Large section breaks |

The legacy `--space-*` names map onto these steps. 4 px is reserved for tight icon or badge offsets.

## Type scale

Two families: Newsreader for display headings and key figures, Inter for body, labels and controls. Each step has a fixed line height.

| Token | Size | Line height | Use |
| --- | --- | --- | --- |
| `--type-12` | 12 px | 1.45 | Eyebrows, table headers, badges |
| `--type-14` | 14 px | 1.45 | Secondary controls, notes, table cells |
| `--type-16` | 16 px | 1.55 | Body text, inputs, primary buttons |
| `--type-20` | 20 px | 1.3 | Card headings, lede text, secondary figures |
| `--type-25` | 25 px | 1.2 | Section headings |
| `--type-31` | 31 px | 1.15 | Hero key figures and compact display headings |
| `--type-39` | 39 px | 1.1 | Page display headings |

Weights: 400 for serif display, 500 for quiet labels and links, 600 for body emphasis, key figures and primary actions. Secondary controls (filters, toggles, exports, notes) use 14 px and `--ink-2`, so they stay readable without competing with the headline.

## Depth levels

Three translucent levels sit over the ambient page field. Each has a solid fallback under `@supports not (backdrop-filter: blur(1px))`.

| Level | Token | Look | Use |
| --- | --- | --- | --- |
| 0 | `--paper` / `--glass-base` | Opaque light base with ambient fields | Page background |
| 1 | `--glass-raised` + `--blur-raised` | Translucent white, 14 px blur, 16–20 px radius, soft shadow | Cards, panels, tiles, stat blocks, tables |
| 2 | `--glass-floating` + `--blur-floating` | Stronger translucent white, 22 px blur, floating shadow | Sticky scope bar, header, menus, floating controls |

Text uses `--ink` or `--ink-2` on every level to keep WCAG AA contrast (4.5:1 or better). Avoid placing small text directly on a busy gradient: ambient fields stay behind the base layer and under the hero summary.

## Colour meanings

| Meaning | Tokens / classes | Notes |
| --- | --- | --- |
| Calm national | `--ambient-calm-a`, `--ambient-calm-b` | Soft sage and pale blue field behind national scope and public data |
| Warmer provider level | `--ambient-warm-a`, `--ambient-warm-b` | Soft amber and peach field for provider, trust and ICB scope |
| Fresh data | `--ambient-fresh-a` | Calm green shift when freshness is current |
| Overdue data | `--ambient-overdue-a`, `--ambient-overdue-b` | Amber shift when any dataset is overdue |
| Insights | `--ambient-insight-a`, `--ambient-insight-b` | Cooler teal field for the Insights door |
| Actions and focus | `--accent`, `--focus` | Forest green for links, primary actions and focus rings |
| Alerts and caution | `--signal`, `--signal-soft` | Terracotta for warnings and cautionary notes |

The ambient fields are static CSS gradients. They do not animate or move on their own, and they respect `prefers-reduced-motion` through having no motion at all.

## Hero

The full-bleed hero runs edge to edge above the page content, with no card border and no side gaps. It carries the national summary: the published rows, published datasets, trusts and measures in the atlas index, the data freshness date, the current scope, and the NHS rules and 2025/26 labels. On phones it fills the top of the screen and content scrolls beneath it. The primary figure (published rows) is the only 31 px figure in the hero; other totals use 20 px.
