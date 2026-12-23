# shared components

Owns: the `lib-` components every screen reuses. `../pipes/` follows the same rules.

## Rules

- A shared component is standalone, has a `lib-` selector, uses signal `input()` and
  `output()` only, styles itself with CSS custom properties (no Sass imports), and imports
  nothing from `services/` or `components/`.
- A new one adds its line to `index.ts`. Screens import from that barrel.
- Screens do not rebuild buttons, confirm dialogs, toasts, skeletons or spinners.
- `lib-button`: its colours and sizes come from the global
  `src/assets/design-system/components/_button.scss`, not from `button.component.scss`. It
  emits `(buttonClick)`, and `type` defaults to `button`, so a form needs `type="submit"`.
  Four variants: `primary`, `secondary`, `destructive`, `tertiary` (quiet text button).
- A status is a `lib-badge`, a filter is a `lib-chip`.
- `lib-page-column` is for a frame, around its `<router-outlet />`, never for a screen. It reads
  `data.pageWidth` and `data.pageFill` of the deepest active route and sets the `page-column`
  classes and `data-page-width` on itself; `none` makes it `display: contents`.
- Toasts: `<lib-toast />` is mounted once in `src/app/app.component.html`. A screen injects
  `ToastService` and never renders the component.
  An error toast starts no timer and stays until dismissed; the other variants vanish after 4
  seconds, 6 with an action.
- `lib-dialog` is a confirm dialog with a fixed Cancel and Confirm footer; the parent owns
  `open`, `loading` and `confirmDisabled`. For custom content with a footer, use
  `lib-side-sheet`.
- `lib-side-sheet` lays out the children of the one projected `sideSheetFooter` block as a
  right-aligned row with the footer's gap. Put the footer's buttons directly inside that
  block.
- `lib-photo-viewer`: the parent owns `open` and `index`. It hears Esc and the arrow keys on
  itself and stops them, so a side sheet or dialog underneath stays open. Focus returns to the
  opener through `cdkTrapFocusAutoCapture`. Host it outside `lib-dialog`'s panel, whose
  `transform` would confine it to the panel; inside a side sheet it still fills the window.
- `lib-input` works only as a form control (`ngModel` or a form control). `label` is
  required and `error` is a string the parent supplies.

## Gotchas

- `LinkifyPipe` returns `bypassSecurityTrustHtml` over its raw input. Anything bound through
  it renders as HTML, unsanitized.
- Toast and dialog name status tokens that do not exist (`--success-color-8` and the like),
  so the literal fallback after the comma is what renders. Badge and chip use the real
  `--success-text-color` and `--warning-text-color`; their error text is still a fallback.
  A theme change does not recolour the fallbacks.
- `lib-spinner` wraps Angular Material's spinner and no Material theme is loaded. Only
  `color="inherit"` sets a stroke colour.
- There is no `lib-pagination` and no `lib-dropdown-menu`.

## Verify

Only `button`, `otp-input`, `page-column`, `photo-viewer` and `toast` have specs.
