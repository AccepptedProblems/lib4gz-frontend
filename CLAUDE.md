# Lib4GZ frontend

The web app for Lib4GZ, a learning platform for small teaching groups. Angular 19
(standalone components, signals), TypeScript 5.5, SCSS, hosted on Firebase.

What the product does: `../docs/README.md`. Contract with the backend: `../CLAUDE.md`, and
each game's in `../contracts/`.

## Run

- `npm run start:local` serves `http://localhost:4200` and proxies `/api` to a backend on
  `localhost:8080`.
- `npm run start:dev` does the same against the deployed backend.
- `npm start` has no proxy, so no API call works. Use one of the two above.
- `npm run build` makes the production build in `dist/lib4gz-fe/browser`. It calls the
  absolute backend URL in `src/environments/environment.ts`.

## Verify

- `npm run build` passes. It also enforces the style budget: 8 kB warning and 12 kB error
  per component stylesheet.
- Tests, once and without watching:
  `CHROME_BIN="<path to a Chromium browser>" npm test -- --watch=false --browsers=ChromeHeadless`.
  Plain `npm test` watches and never exits. `CHROME_BIN` is needed when Google Chrome is not
  installed; any Chromium browser works. `ChromeHeadless` has no WebGL, so the Lightning
  Kart mode 7 and race scene specs go pending there; `--browsers=ChromeHeadlessGL` (a
  launcher in `karma.conf.js` that draws WebGL in software) runs them too.
- `scripts/check-docs.sh` fails when a `CLAUDE.md` names a file that no longer exists, and
  lists folders whose code changed without their doc.
- Specs cover the app shell and where it hides the navbar, the auth, cache and sign-up flow services, the sign-in screen, the invite page, the invite service and pending invite, the auth and
  registration guards, the token and error interceptors, `apiErrorMessage`, the Fast Create parser, the code input,
  the page column, the app's route table (`app.routes.spec.ts`), the notification service's calls, the navbar's bell and its triggers, the notification panel and its sentences and links,
  the shared button's `tertiary` variant, the photo viewer, the review service's calls, the profile screen, the 404 page, the toast, the dashboard's join-code box and course visibility choice, the course's Games page, the lesson screen's landing on Exercises, the lesson's exercise cards and the teacher's review above them, the exercise attempt's save queue, its photos and when a mark shows, the lesson submissions tab, the answer card, the lesson detail's delete dialog, the exercise editor's Fast Create sheet and leave question, the course material
  screen's reorder and delete dialogs and its failed first load, the enrolment screen's paging and
  failed first load, the cursor pager, the enrollment service's paged read, the attachment service's calls, the photo name rule and the photo shrinking (with a real HEIC through `heic-to`), the game questions page, the quiz list and quiz editor pages of Tangerine Fisher (the editor's parts, its call queue, checks and paste reader), the manage layout's sidebar, the Submissions page with a lesson's By student and By question and one student's review, the race service's calls,
  the game host's calls, Tangerine Fisher's service, host calls, home, lobby, round and ranking screens (Phaser on the Canvas renderer), the race track geometry, the race engine, the mode 7 view and the
  race scene (WebGL launcher only), the game's scene flow (Phaser on the Canvas renderer), every
  character and kart drawing, Tangerine Fisher's drawings and its contact sheet switch. The rest of
  the course and teacher screens have none, so a change there is not verified by the tests;
  say so.
- `node scripts/fisher-sheet.mjs <out.png> [1|2]`, after `npm run build`, saves a screen of Tangerine
  Fisher's contact sheet as a picture (1 the fish, the default; 2 everything else): it serves the build locally, drives headless Brave (`CHROME_BIN`
  overrides the path) over the DevTools Protocol, answers every `/api/` request from fixtures
  and never reaches the real backend. It fails if a request leaves for any host but the two
  font hosts.
- `node scripts/fisher-rounds.mjs <folder> [moment ...]`, after `npm run build`, saves pictures of Tangerine
  Fisher's round screens the same way, from a scripted game on a fake socket in the page (`?demo=rounds`), each
  moment at 1600 by 900 and at a phone's 800 by 450 held sideways; some moments first press the gear and the menu's buttons, ask
  for less motion, send an answer from the typing bar or raise a phone's keyboard, and `sideways` is one picture of a
  phone held upright.
- `node scripts/fisher-editor.mjs <folder> [moment ...]`, after `npm run build`, saves pictures of the Tangerine
  Fisher quiz editor the same way, each moment at 1440 by 900, 800 by 450 and 390 by 844: `choice`, `fill`, `not-saved`,
  `menu` (the Add menu open), `fast` (the Fast Create sheet with a paste, its warnings and Clear), `empty` (an empty
  quiz with a paste typed in the centre box, so its Add and Clear show),
  `empty-fast` (the same after pressing the list's Fast Create), `title-failed` (a refused rename with its Retry) and
  `notice` (a refused delete: its sentence on the page with Dismiss).
  With `--census` it also writes beside each picture a JSON file of the styles of the page's text and typing boxes
  (`scripts/type-census.mjs`). With `--layout` it also writes `<picture name>.layout.json` and fails when a moment has
  no question column or empty card, or one is wider than the reading width or narrower than both that and its cell;
  centring is not checked.
- `node scripts/fisher-home.mjs <folder> [first|second]`, after `npm run build`, saves pictures of Tangerine Fisher's
  home as a teacher sees it the same way, each moment at 1600 by 900 and at a phone's 800 by 450 held sideways: `first`
  (the quizzes on page 1 with the chevron pager, and the finished games list at its top: 12 loaded, 6 in view, the scroll
  thumb showing) and `second` (after pressing the quizzes' Next chevron, and after scrolling the finished list to its end
  with wheel events through the DevTools Protocol, so the next batch has loaded). It waits for the fixtures to
  answer the paged requests plus a short settle time, and fails on any `/api/` call it has no fixture for.
- `node scripts/screens.mjs <folder> [moment ...]`, after `npm run build`, saves pictures of the course and teacher
  screens the same way, each moment at 1440 by 900 and at a phone's 390 by 844 (`<moment>-<desktop|phone>.png`, 42 files
  for the 21 moments): `login` (nobody signed in), `dashboard`, `profile`, `lesson-summary`, `lesson-exercises`,
  `lesson-submissions`, `lesson-submissions-sheet` (the first exercise opened and its first question pressed, so the
  side sheet of hand-ins is open), `attempt` (an exercise attempt whose first exercise is multiple choice),
  `manage-material`, `manage-enrollment`, `manage-lesson`, `manage-editor`, `manage-game-questions`, `manage-submissions`, `manage-submissions-students` (one lesson's two
  lists of students), `manage-submissions-student` (one student's review) and `manage-submissions-questions` (one lesson's
  By question, its first question chosen), `course-home` (the "select a lesson" state of a course with no lesson yet, seen
  as a student), `course-games` (the Games page), `manage-fisher-quizzes` and `bell` (the dashboard with the
  notification panel open, so its number is already cleared; the other moments with a navbar show the number); `manage-submissions-student` and `manage-submissions-questions` are taller than the other pictures. The fixtures are
  one course, one module, one lesson with three exercises (multiple choice, text answer, open answer) and four students
  with hand-ins, two of them still a draft, shaped from `src/app/shared/models/` (`lesson-exercises`, `attempt`, `course-home` and `course-games` are seen as a student); a new call on one of these screens needs a
  fixture in the script. A moment waits for a text of its data, plus a settle time. The Google sign-in script is blocked
  like any other host, so `login` shows no Google button. With `--census` it also writes beside each picture a JSON file
  of the styles of the page's text and typing boxes (`scripts/type-census.mjs`). With `--layout` it measures each page
  column (`scripts/layout-census.mjs`) at both sizes, writing `<moment>-<desktop|phone>.layout.json`, and again in a 1920
  by 1080 window (`<moment>-wide.layout.json`, no picture). It exits 1 when a column is off centre, lacks the page's
  gutter, is not the width its name says or names another than its moment's (`WIDTHS` in the script), or when a moment
  other than `login` and `attempt` has no column.

## Deploy

Do not run `deploy/deploy-dev.sh` unless the owner asks for a deploy. It runs `npm ci`,
switches to `production` and merges `main`, commits everything with `git add -A`, pushes,
and deploys to Firebase.

## Map

Every folder below has its own `CLAUDE.md`, which loads when you open a file there. Read it
before changing that folder.

| Folder under `src/` | Owns |
| --- | --- |
| `app/services/` | HTTP calls, session, client cache; guards and interceptors |
| `app/shared/components/` | The reusable `lib-` components and pipes |
| `assets/design-system/` | Global styles, tokens, the design principles |
| `app/components/auth/` | Sign in, sign up, the Google button |
| `app/components/home/` | The dashboard |
| `app/components/course/` | Student course screens, the exercise attempt and the Games page |
| `app/components/course-teacher/` | Teacher manage screens and the exercise editor |
| `app/components/layout/` | The navbar and the bare frame (no sidebar) |
| `app/components/profile/` | Own profile |
| `app/games/lightning-kart/` | The Lightning Kart game (Phaser 3) and its Angular host |
| `app/games/tangerine-fisher/` | The Tangerine Fisher game (Phaser 3) and its Angular host |

Routes are in `src/app/app.routes.ts`. Design documents for work in this repository alone live
in a plans folder at the root; a plan is deleted when its work is done and its lasting rules
have moved to a module `CLAUDE.md`.

## Rules that cross folders

- Standalone components only. Routes lazy-load with `loadComponent`.
- State is signals: `signal()`, `computed()`, `toSignal()`.
- Selector prefix `app-` for screens and layout, `lib-` for shared components.
- Import services, models and shared components from their barrels: `app/services/index.ts`,
  `app/shared/models/index.ts`, `app/shared/components/index.ts`.
- The course id route param is `id`, not `courseId`. A child screen reads it from its own
  route, which works only because of `paramsInheritanceStrategy: 'always'` in
  `src/app/app.config.ts`. Its `canceledNavigationResolution: 'computed'` makes a guard that
  refuses a Back or Forward return the browser to the page it left; the default writes that page
  over the history entry the browser had moved to.
- A full-screen screen, with no sidebar and no navbar, needs two things: its route declared
  before the layout route, and a pattern in `hiddenRoutePatterns` in
  `src/app/app.component.ts` (or, for a fixed path, an entry in `hiddenRoutes` there).
- A screen with no sidebar that should still get the page column goes inside the bare frame
  (`app/components/layout/bare-layout/`).
- A route with an empty path and children is accepted even when no child matches, if nothing of
  the address is left. So among the manage routes the redirect to `material` stays first,
  above every pathless frame, and the top-level bare frame has a child for the empty address.
- A screen names its page width on its route (`data.pageWidth`), never in its stylesheet. The
  rule and its exceptions: `src/assets/design-system/CLAUDE.md`.
- A game keeps the sidebar and hides only the navbar. Its route stays under the layout
  route; the `games/<slug>` pattern in `hiddenRoutePatterns` hides the navbar and the
  layout's `inGame` gives back the navbar's height. Both match `games/<slug>` only: another
  screen of that kind needs its own pattern and its own height switch in the layout.
- A new game is one entry in `src/app/games/games.ts` and one folder under `src/app/games/`.
  Its route, its card on the Games page, the hidden navbar and the sidebar highlight follow
  from the entry. The entry reaches the game only through a lazy `import()`, so the game's
  code stays out of the main bundle. Games share no code.
- What a teacher prepares for a game is a normal page in the manage area with its own row in that
  sidebar, and the game links out to it: Lightning Kart's "ADD QUESTIONS" to `manage/game-questions`
  (with `?module=<id>` to land on a module), Tangerine Fisher's "Edit quizzes" to
  `manage/fisher-quizzes`. The bank belongs to the course and serves every game. A quiz is
  Tangerine Fisher's own and may copy questions in from the bank. Inside a game a teacher only
  runs it: Tangerine Fisher's Open room and Close room.
- `roleGuard` always returns true, so `data: { roles }` on a route does nothing. Only the
  server enforces roles.
- Read server error text only with `apiErrorMessage`. Never read `err.error` in a component.
- Never add a background or a side border to a desktop sidebar.
- IDs from the backend are opaque strings. Never parse them.

## Before you finish

- `npm run build` passes and the tests pass.
- The `CLAUDE.md` in every folder you changed still tells the truth, and
  `scripts/check-docs.sh` is clean.
- `../docs/features/` is updated if a user-visible feature changed.
- No commit, push, or deploy unless the user asked for one.
