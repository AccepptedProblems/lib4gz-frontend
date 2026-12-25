# layout

Owns: the navbar with its bell, `notification-panel/` (the list under the bell), and `bare-layout/`, the frame of a screen with no sidebar (the page column
around a router outlet): Dashboard, Profile and the exercise editor are its children.
`footer/` and `sidebar/` are unused stubs: the app has no footer, and the real sidebars live in
`components/course/course-layout/` and `components/course-teacher/manage-layout/`.

## Rules

- The navbar is removed and recreated whenever a navbar-hidden route is entered or left
  (see `hiddenRoutes` and `hiddenRoutePatterns` in `src/app/app.component.ts`). Its
  `getMe` refresh therefore runs on every mount. That refresh is how a newly granted role
  reaches the stored user.
- The navbar is 64px high, and that number is repeated as a literal in
  `course-layout.component.scss` and `manage-layout.component.scss`. Change all three
  together.
- The avatar click must call `stopPropagation`, or the `document:click` listener closes the
  menu in the same click. So do the bell's click and the clicks inside its panel.
- `notification-panel/notification-text.ts` is the one place that turns a notification item into
  its sentence, link and icon.
  An item lacking a title, id or actor that they need reads as the plain line, with no link.
- A line whose path is the address already open (query ignored) rebuilds the screen: the panel
  leaves it and comes back with `skipLocationChange`, after `bustFreshness()`. The router alone
  would not reload it.
- The panel asks `seen` only after its first page has arrived: an announcement is bold while the
  seen time is older than it.
- On a phone the panel is positioned against the navbar, not the bell, to take the full width:
  the bell's wrapper must stay unpositioned there.
