# design system

Owns: the global styles and every design token. The values in these files are the truth;
no other document lists them.

## How it loads

`src/styles.scss` uses `_design.scss`, which loads in this order: theme
(`theme/_theme_index.scss`, which uses `theme/theme-mint.scss`), `ui-style/ui-style-default.scss`,
`tokens/_token.scss` (mixins only), `_layout.scss`, `_typography.scss`, `_component.scss` (button, input),
`_form.scss`. Nothing loads `_color.scss`.

## Rules

- One theme, Mint, is compiled in and applied to `:root`. There is no runtime switch. To
  change theme, point `theme/_theme_index.scss` at another file that defines the primary and
  neutral ramps and the three status colours, then includes `default-configuration`,
  `interaction-tokens`, one navigation-bar mixin and one footer mixin.
- The top bar's colours are the nine `--nav-bar-*` tokens of the navigation-bar mixin that
  `theme-mint.scss` includes (now `navigation-bar-theme-by-page-color`). The teal bar is one
  include away: `navigation-bar-theme-by-primary-color-reverse`.
- A token exists only if it is defined in `theme/theme-mint.scss`, `tokens/_token.scss`,
  `_layout.scss` or the `:root` block of `_typography.scss`. Check before using one.
- Components use `var(--token)` directly. The only Sass file a component may import is
  `_breakpoint.scss` (variables only), by relative path. Importing `typography`,
  `component`, `form` or `design` copies global CSS into that component's stylesheet and
  counts against its 8 kB warning and 12 kB error budget.
- The page ground is `--surface-page`; a raised surface (card, dialog, menu, a sticky bar
  lifted by a shadow) is `--neutral-color-0`. A sticky bar flush with the ground stays
  `--surface-page`.
- Text needs 4.5 to 1 on its ground. Teal text is `--primary-color-700`, never `--primary-color`
  or `-600`. Green and orange status text are `--success-text-color` and
  `--warning-text-color`; `--success-color` and `--warning-color` are for fills, borders and
  icons.
- Media queries are `max-width` with the variables in `_breakpoint.scss`.
- Type scale in templates: the global classes
  `text-{display|headline|title|body|label}-{large|medium|small}`. `body` sets the main text
  colour; secondary text is set in SCSS with `var(--text-secondary-color)`.
- Text sizes are 12, 14, 16, 20, 24 and 28. Weights are 400 and 600, with 700 for inline bold
  and the wordmark. A new text style takes a `text-*` class or a role token (such as
  `--body-large-size`), never a literal size, weight 500 or positive tracking; an uppercase
  overline keeps 0.5px. Icons, avatar and course-cover initials, the "⚡" glyph and the
  wordmark keep their own sizes.
- The role of each class:
  - `text-headline-medium`: page title, one step smaller on a phone.
  - `text-headline-small`: dialog title.
  - `text-title-large`: section heading, sidebar course title.
  - `text-title-medium`: card title, row title, parent sidebar row, table header, form
    `label` and `legend`, side sheet title, the chosen question in By question, an exercise's
    name and its questions on one student's review.
  - `text-title-small`: small heading.
  - `text-body-large`: body text, question and answer text, answer option, tab, table cell.
  - `text-body-medium`: meta line, child sidebar row, breadcrumb, chip.
  - `text-body-small`: fine print, field error.
  - `text-label-large`: badge.
  - `text-label-medium`: counter, uppercase overline.
  - `text-display-*`, `text-headline-large`: no role.
- A `lib-button` or a plain action button carries no text class: the global rule gives 14/20
  at 600, and `size="lg"` gives 16/24. A button with another role (tab, chip) takes that
  role's class or tokens.
- `lib-input` and `lib-textarea` style their own floating label, which is not a
  `text-title-medium` form label.
- Nesting: a parent row is 16 and a child row 14. A meta line under a 16 title takes 14 and
  `--text-secondary-color`.
- A selected tab or child row keeps its own class or tokens: of its text style only the weight
  changes, to 600. Put that weight on the element that carries the text class, because the
  class sets the weight.
- A heading over 16px form labels or over 14px child rows takes `text-title-medium`, not
  `text-title-small`.

## Page width

- The three widths are `--page-width-form`, `--page-width-reading` and `--page-width-wide`,
  and the side margin is `--page-gutter`. A width is the content's; the gutters sit outside it.
- The global class `page-column`, with `--form`, `--reading` or `--wide`, centres that column
  in its parent and pads it; `page-column--fill` gives it the parent's height. Beside a sidebar
  the parent is the content area, so nothing centres on the window.
- A screen in a frame never sets its own page width, auto margin or outer padding. Its route
  names `data.pageWidth` (`form`, `reading`, `wide` or `none`; missing means wide), plus
  `pageFill: true` when it scrolls inside itself and needs the frame's height. The frame wraps
  its outlet in `lib-page-column`.
- The exceptions: games (`none`); the exercise attempt, which has its own layout and whose
  column takes `--page-width-reading`; and the Fisher quiz editor, which keeps the whole
  window. Its question column and empty card take `--page-width-reading` and carry
  `data-page-width`, which `scripts/fisher-editor.mjs --layout` reads.

## Design principles

1. **Unified surface.** A sidebar and the background that holds its content share one
   background. No `background`,
   `background-color`, `border-left` or `border-right` on a desktop sidebar; separate the
   columns with space only. If you see one, it is a bug: remove it.
2. **The mobile drawer is the exception.** At `$mobile-large-breakpoint` (768px) and below,
   a sidebar becomes a fixed drawer. It must have a background and sit at the drawer level
   (`--z-index-drawer`, 400) above a backdrop, and a visible hamburger toggle must appear. A two-column screen with no
   toggle on mobile is a bug.
3. **Breathing room.** Content padding is at least `--spacing-lg` (24px), and never below
   `--spacing-md` (16px) on mobile. The frame centres a screen (see Page width).
4. **Elevation over borders.** Distinguish with `--shadow-sm`, `--shadow-md` or
   `--shadow-lg`; a card on the page ground uses `--shadow-md`. Borders are for form inputs,
   table rows and dividers inside one column.
5. **Hierarchy through type.** Use the type scale and the two text colours, not background
   colour, to show importance.
6. **Quiet interaction.** An item selected on the page ground uses `--primary-color-100`
   with a 3px left accent in `--primary-color-600`. Hover uses `--duration-normal`, expand
   and collapse `--duration-slow`.

## Gotchas

- The global `button` rule in `components/_button.scss` hits every `<button>`: flex
  centring, 36px minimum height, no border, white text, a 2px lift on hover. A raw button
  must reset what it does not want.
- Everything is `border-box`. `h1` to `h6` and `p` get the type scale and a 16px bottom
  margin globally.
- These names are used in the code but defined nowhere: every other `--surface-*`
  (`--surface-page` and `--surface-hover` are defined), `--border-default`,
  `--border-subtle`, `--border-strong`, `--shadow-xs`, `--shadow-xl`, `--spacing-2`,
  `--text-color`, and the template classes `text-primary` and `text-secondary`. Where a
  `var()` has a fallback, the fallback is what renders.
- `[data-ui="default"]` in `ui-style/ui-style-default.scss` never matches; nothing sets
  that attribute.
- Each status colour (warning, success, error) has a single shade, except that warning and
  success also have a darker text shade: `--warning-text-color`, `--success-text-color`.
