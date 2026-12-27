# A design system page, open only to people who know its address

Status: DONE 2026-12-27, not committed. 2,434 specs pass; start-up download +0.8 kB compressed; the page itself is 26 kB.

## Why

The app has 20 shared components and a full set of colour, text and spacing tokens, and no place
to see them. To learn which button variants exist, someone has to read the source. This page shows
every one of them live, with its options and when to use it.

The structure follows Material 3 (read 2026-12-27): a side rail with Styles and Components, an
index of cards grouped by purpose, and one page per component made of Overview, Specs, Guidelines
and Accessibility.

## Behaviour

| Address | Shows |
| --- | --- |
| `/design-system` | A short introduction and the index: a card per style and per component, each with a small live preview, its name and one line on what it is for. Toast, Dialog, Side sheet, Photo viewer and Page column show an icon there instead, because they cover or size the whole window. |
| `/design-system/styles/<name>` | Color, Typography, Spacing, Shape, Elevation, Motion, Icons, Layout. |
| `/design-system/components/<name>` | One component, in four sections: Overview (every variant, live), Specs (its inputs and outputs with types and defaults, sizes, states, the tokens it uses), Guidelines (when to use it, when not to), Accessibility (keys, roles, labels). |
| Any other address under it | The app's "Page not found". |

Desktop has the side rail on the left and an "On this page" list on the right. On a phone the rail opens from
a burger button and the "On this page" list is hidden.

Component groups:

| Group | Components |
| --- | --- |
| Actions | Button |
| Text input | Input, Textarea, OTP input, Small input (CSS only) |
| Selection | Chip, Checkbox (CSS only), Select box (CSS only) |
| Communication | Badge, Empty state, Progress bar, Skeleton, Spinner, Toast |
| Containment | Card, Dialog, Side sheet |
| Navigation | Tabs, Breadcrumb, Sidebar toggle |
| Media | Avatar, Photo viewer |
| Layout | Page column |

That is all 20 exports of `shared/components/index.ts`, plus three CSS-only patterns that screens use today.

## Decisions

"Owner" rows come from the request of 2026-12-27. The rest are the agent's choice, open to correction.

| Question | Decision |
| --- | --- |
| Links (owner) | Nothing in the app links to the page, and the page links to nothing in the app outside itself. |
| Who can open it (owner) | Anyone who knows the address. No sign-in. |
| How private that is | Hidden, not locked. The address is inside the JavaScript every visitor downloads, so a determined person can find it. The page therefore holds no user data, no server calls and no secrets. |
| Search engines | The page adds a `noindex` tag while it is open and removes it on leaving. |
| App navigation bar | Hidden here, as on the sign-in and invite screens. |
| Examples | The real `lib-*` components, never copies, so a change to a component shows here at once. |
| Token values | Read from the running page's styles. Only names and purposes are typed by hand, so a value cannot go stale. |
| Guidelines text | Written from how the app's screens use each component today. Where screens disagree, the page says so and picks no side. |
| Look | The app's own Mint theme and text styles. Only the structure comes from Material. |
| Download size | The page loads on its own when opened. Other visitors download only its route entry. |
| New dependencies | None. |

## Steps

New code goes in `src/app/components/design-system/`. The only existing files touched are `app.routes.ts`,
`app.component.ts` and their specs. The other uncommitted work in this repository is left alone.
Spec runs take the lock `/tmp/lib4gz-karma.lock`; `CHROME_BIN` points at Brave.

1. **Address and frame.** The routes, the hidden navigation bar, `noindex`, the side rail, the phone menu and the index.
   Verify: specs show that (a) `/design-system` opens signed out with no redirect and no server call, (b) the
   navigation bar is hidden, (c) an unknown name under it gives "Page not found", (d) `noindex` is there on the
   page and gone after leaving. A search of `src/app` finds the address only in the routes, `app.component.ts`,
   the new folder and specs.

2. **Styles.** The eight style pages.
   Verify: a spec changes a token's value and the page shows the new value; every token name listed resolves to a value.

3. **Components.** The 23 component pages, group by group.
   Verify: a spec compares the list with the exports of `shared/components/index.ts` and fails when a component
   has no page; every page opens with no console error; Dialog, Side sheet, Photo viewer and Toast open and close.

4. **Check.** A design-system moment in `scripts/screens.mjs`: the index, Color, Button and Dialog, on desktop and phone.
   Verify: `npm run build` passes, the full specs pass, the start-up download grows by less than 2 kB, and the
   pictures are looked at and shown to the owner.

## Out of scope

Found while reading the styles. The page does not change them.

1. Unused styles: `--button-border-radius` and its padding tokens, and the classes `medium-input`, `checkbox-primary`,
   `page-title`, `screen-title` and `group-title` appear in no screen.
2. 112 lines of component styles write a colour as a raw hex value, not a token.
3. Two icon fonts are loaded, Material Icons and Material Symbols, and screens mix them.
4. A dark theme.
5. `assets/design-system/_color.scss` is imported nowhere, so `--success-color-0..9`, `--warning-color-0..9` and
   `--error-color-0..9` have no value in the running app. Everything that uses them has a fallback. The Color page says so.
6. `lib-spinner` draws nothing with its default color, `primary`, nor with `accent`, because the app loads no Angular
   Material theme. Only `inherit` shows. Measured: the line's stroke is `none`.
   Invite, Profile and Enrollment use it that way, so nothing shows there while they load.
7. The number on a chosen `lib-chip` is white on white, as on Enrollment's Pending filter.
8. A focused checkbox shows no focus ring, and the select box's container clips its ring away.
