# One page width, centred, on every screen

Status: DONE

## Why

On a wide monitor many screens push their content against the left edge and leave a large
empty field on the right. The teacher's Submissions screen shows it worst. Other screens
centre their content, but each at its own width: seven different widths across the app, and
three different ideas of what "centre" means. One screen centres on the whole window, most
teacher screens centre on nothing, and the rest centre inside their own box.

The cause is the same kind as the text sizes before the typography task: no single place
owns the page's width. Every screen invented its own, and one shared frame capped the width
but forgot to centre it.

This task gives the app one rule. A small set of named widths lives in the design system.
The frame around a screen, not the screen, places the content in the middle. A new screen
lands centred without anyone thinking about it.

Grilling of 2026-12-23: three rounds, thirteen questions, all answered. The answers are
under Decisions. Two points found while writing this plan were settled by the owner the
same day; they are the last two rows there.

## Behaviour

Nothing a person can do changes. What they see changes.

| Screen | Looks like after the work |
| --- | --- |
| Any screen with a sidebar | Content sits in the middle of the space right of the sidebar, with equal empty space on both sides. |
| Any screen without a sidebar | Content sits in the middle of the window. |
| Profile | Narrow column, for a form. |
| The exercise editor, the teacher's page for one lesson | Medium column, for reading. |
| Dashboard, course home, Games page, a student's lesson, every teacher list, all Submissions views | Wide column. |
| Fisher quiz editor | Keeps the whole window. Its question sits in a medium column, the same width as the exercise editor, centred between the list and the settings. |
| Phone | Full width with one side margin, as today. |
| Games and the exercise attempt | Unchanged. |
| Sign-in, register, invite | Unchanged. |

Visible moves the owner accepted: the student lesson gets wider and sits in the middle of
the space beside the sidebar; teacher lists get wider.

## Decisions

| Question | Decision |
| --- | --- |
| Centre on what | The content area: the space right of any sidebar. Never the window. The lesson screen's window formula goes. |
| How many widths | Three named widths: form 560, reading 800, wide 1120. The number is the content; side margins sit outside it. Tuned once against the pictures, then frozen. |
| Who owns the column | The frame around a screen (teacher frame, student frame, and a new bare frame for screens with no sidebar). A screen only names a width, on its route. A screen that names nothing gets wide. |
| Exceptions | Only the games and the exercise attempt. |
| Scope | Every signed-in screen. Sign-in, register and invite stay as they are. |
| Side margins | One rule owned by the frame: 32 px on desktop, 16 px on a phone. |
| Proof | A script with an exact answer: per screen it records the left gap, the right gap and the column width, and fails when the gaps differ or the width is not one of the three. Plus before and after pictures. |
| Unused teacher frame | The old course-management frame is deleted. Checked 2026-12-23: nothing imports it and no route opens it. Its two subfolders are live and stay. |
| Which screen gets which width | Form: Profile. Reading: the student lesson (summary, exercises, hand-ins), the exercise editor, the teacher's page for one lesson. Wide: everything else. |
| Editors | Both editors follow the rule. The exercise editor moves into the bare frame at reading width. |
| Fisher quiz editor | Its question list and its work area together form one centred block at wide width. |
| Student lesson moves | Accepted: it shifts right by about 140 px on wide monitors. |
| Exercise attempt | Keeps its own layout. Its column takes its number from the reading width, so the two never drift. |
| Stale tab after a deploy | Not part of this plan. A tab opened before a deploy cannot open a screen it had not loaded yet; that gets its own small task. |
| When and where | Uncommitted Submissions work sits in this repository; this plan builds on it and reverts none of it. The owner names the branch when resuming. Nothing is committed until the owner says. |
| Branch (2026-12-23) | The owner chose a new branch: `page-width`, cut from `review-answer`. The Submissions work was already committed there, so the branch started clean. |
| Fisher quiz editor, again (2026-12-23) | The editor has three parts, not two: list, question, settings. Inside one wide block the question would get 576 px. So the editor keeps the whole window, and only its question column is capped at the reading width, centred in what remains. This replaces the "Fisher quiz editor" row above. |
| Top space (2026-12-23) | 24 px above the content on every screen, owned by the frame. Dashboard and Profile move up 8 px. |
| Found while working: empty address under a pathless frame (2026-12-23) | A route with an empty path and children is accepted even when no child matches, if nothing of the address is left. With the bare frame placed first, the teacher area's own address opened an empty page. The redirect to Course material now sits first among the teacher routes, above both frames. A spec over the real routes covers it. |
| Found while working: the check was blind at laptop width (2026-12-23) | On a 1440 window the space beside the sidebar is narrower than a wide column, so the column fills it and the two gaps are equal even when nothing centres it. The reviewer removed the centring and the check still passed on the teacher lists. The check now also measures every screen in a 1920 window. |
| Found while working: the loading blocks jumped sideways on a lesson (2026-12-23) | Both frames drew their loading blocks at the wide width always, so a lesson opened directly shifted 148 px when it arrived. The loading blocks now sit in the same column as the screen that is loading, so they take that screen's width. |
| Tuning after the pictures (2026-12-23) | The owner looked at the pictures and asked for the lesson at the wide width, 1120, on desktop. It applies to the whole lesson (title, tabs and all three tab pages), since one column holds them and a width per tab would make the title jump. With that the three widths are frozen: form 560, reading 800, wide 1120. This replaces "the student lesson" under reading in the rows "Which screen gets which width" and "Student lesson moves": the lesson no longer narrows, it widens from 900 to 1120 where the window allows. Reading now holds the exercise editor, the teacher's page for one lesson, the Fisher quiz editor's question and the exercise attempt. |

## Steps

Facts every step relies on:

- A component stylesheet may import only `_breakpoint.scss` (design system `CLAUDE.md`). So
  the shared rule is a **global class plus custom properties**, never a mixin a component
  includes.
- Spec runs are serialised machine-wide with the lock `/tmp/lib4gz-karma.lock`. One test
  browser at a time, agents included.
- `ChromeHeadless` needs `CHROME_BIN` set to a Chromium browser (Brave on this machine).
- Pictures go in `plans/page-width-pictures/` (`before/`, `after/`).

The interface between steps (step 2 makes it, every later step uses it):

- Tokens on `:root`: `--page-width-form: 560px`, `--page-width-reading: 800px`,
  `--page-width-wide: 1120px`, `--page-gutter` (`var(--spacing-xl)`, and `var(--spacing-md)`
  at `$mobile-large-breakpoint` and below).
- Global class `page-column` with modifiers `page-column--form`, `page-column--reading`,
  `page-column--wide`: full width up to the token plus two gutters, `margin-inline: auto`,
  `padding-inline: var(--page-gutter)`, `padding-block: var(--spacing-lg)`.
- Shared component `lib-page-column` (`src/app/shared/components/page-column/`). It wraps a
  frame's `<router-outlet />`, reads `data.pageWidth` of the deepest active route after each
  `NavigationEnd`, and sets on its host the class above plus the attribute
  `data-page-width="<value>"`. Values: `'form' | 'reading' | 'wide' | 'none'`. Missing means
  `wide`. `none` puts no class on the host and makes it `display: contents`.
- Route data keys: `pageWidth`, and `pageFill: true` for a screen that scrolls inside itself
  and needs the frame's full height. `pageFill` adds the class `page-column--fill`
  (`height: 100%`) so a child's `height: 100%` still resolves. Without it the column grows
  with its content and the frame's content area scrolls.
- `paramsInheritanceStrategy: 'always'` (`src/app/app.config.ts`) makes a child route inherit
  its parent's `data`. So a key set on `lesson/:lessonId` reaches its three tab routes.
- The column's parent must be a block or a flex column whose width is the content area.

1. **Before pictures and missing moments.** Not risky. Touches `scripts/screens.mjs` only.
   Add moments `course-home` (student course home), `course-games` (Games page) and
   `manage-fisher-quizzes` (teacher's quiz list), each with the fixtures its calls need,
   copying how `manage-game-questions` is declared and fed. Then `npm run build` and save
   every moment to `plans/page-width-pictures/before/`. Also save the Fisher editor's
   `choice` and `empty` moments with `scripts/fisher-editor.mjs` into the same folder.
   Leaves alone: every existing moment and fixture, all app code.
   Verify: `node scripts/screens.mjs plans/page-width-pictures/before` exits 0 and the folder
   holds two pictures for each of the 20 moments.

2. **The primitive.** Not risky. New file `src/assets/design-system/_layout.scss` with the
   tokens and the class, loaded from `_design.scss` after `tokens/token`. New component
   `src/app/shared/components/page-column/` with a spec, exported from
   `src/app/shared/components/index.ts`. Pattern for the component and its spec:
   `src/app/shared/components/breadcrumb/`. Pattern for reading the deepest route: the
   `NavigationEnd` subscription in `manage-layout.component.ts`. The spec covers: missing
   data gives wide, each named value gives its class and attribute, `none` gives no class,
   a navigation between two routes with different values updates the host, a value set on a
   parent route reaches its child, and `pageFill` adds its class.
   Leaves alone: every frame and screen. Nothing uses the component yet.
   Verify: `npm run build` passes, and the page-column spec passes in a run of
   `npm test -- --watch=false --browsers=ChromeHeadless` taken under the lock.

3. **The check.** Not risky. New file `scripts/layout-census.mjs` exporting page code, in
   the shape of `scripts/type-census.mjs`. `scripts/screens.mjs` gains `--layout`. For each
   moment and each viewport the page code finds every element with `data-page-width`, and
   reports: its value, the left gap and right gap between its content box and its parent's
   inner box (`clientWidth`, so a scrollbar does not count), and its content width. An
   element whose value is `none` is skipped. Tolerance everywhere: 1 px. The script fails (exit 1, one line per failure) when:
   a moment has no such element and is not in the exception list (`login`, `attempt`); the
   two gaps differ by more than 1 px; or the content width is neither the token for its value
   nor the parent's width minus two gutters. Step 7 adds the flag to `scripts/fisher-editor.mjs`.
   With `--layout` every moment is also measured in a window 1920 wide, with no extra picture
   (found while working, see Decisions): at 1440 a wide column fills the area beside the
   sidebar, so its two gaps are equal whether it is centred or not. The check also compares
   the column's side padding with `--page-gutter` and each moment's width with the width the
   plan assigns to that screen.
   Leaves alone: `--census` and its output, app code.
   Verify: `node scripts/screens.mjs <scratch folder> --layout` exits 1 and names every
   moment except `login` and `attempt` as having no column. That failure is the expected
   starting point.

4. **Teacher frame.** Not risky. In `manage-layout.component.html` replace the
   `content-inner` div with `<lib-page-column>` around the outlet; remove `.content-inner`
   and its phone override from `manage-layout.component.scss`; the 24 px above and below the
   content (`--spacing-lg`) moves to `padding-block` on the `page-column` class, so every
   frame gets it from one place. In `app.routes.ts` add `data: { pageWidth: 'reading' }` to
   `material/lesson/:lessonId`; the other children name nothing. Delete
   `course-management.component.{ts,html,scss}`. Check each child screen's stylesheet for a
   page-level `max-width`, auto margin or side padding and remove it; inner elements (a
   320 px search box, a split grid) stay.
   The loading skeleton's content block (`.manage-content--skeleton`) takes the classes
   `page-column page-column--wide` in place of its own padding, so nothing jumps sideways
   when the data arrives.
   Leaves alone: the sidebar and its skeleton, the two subfolders of `course-management/`,
   the uncommitted Submissions work except for page-level width rules.
   Verify: `node scripts/screens.mjs <scratch folder> --layout` reports no failure for any
   `manage-*` moment except `manage-editor`; `npm run build` passes; the manage layout and
   Submissions specs pass.

5. **Student frame.** Not risky. In `course-layout.component.html` wrap the outlet in
   `<lib-page-column>`. In `app.routes.ts`: `data: { pageWidth: 'wide' }` (first built as `reading`; the owner's tuning of 2026-12-23
   made it wide, see Decisions) on
   `lesson/:lessonId` together with `pageFill: true`, and `data: { pageWidth: 'none' }` on
   every game route built from `GAMES`. The lesson screen needs `pageFill`: its title and tab
   bar stay put while only the tab's content scrolls, which works through a chain of
   `height: 100%` from the content area down (`:host` and `.lesson-content` in
   `course-lesson.component.scss`). A game needs `none` for the same chain: `display: contents`
   keeps it unbroken.
   In `course-lesson.component.scss` delete the `viewport-centered-column` mixin and its two
   uses, and the padding the column now gives (sides, top and bottom); the title and
   tab bar must still stay put while the tab's content scrolls. Remove the page-level padding (sides, top and bottom) from `course-games.component.scss`
   (`.games`) and from `course-home.component.scss` (its `24px 32px`). Pattern: step 4.
   The frame's loading skeleton (`.content-area--skeleton`) takes `page-column
   page-column--wide` in place of its own padding.
   Leaves alone: the sidebar, the celebration overlay, both games' folders.
   Verify: `--layout` reports no failure for `lesson-*`, `course-home` and `course-games`;
   in the `lesson-summary` desktop picture taken at a height of 500 the tab bar is still in
   view after the tab's content is scrolled to its end (add that as a moment or check it in
   the page with the DevTools Protocol); both games still fill the content area (their host
   specs pass);
   `grep -rn "50vw" src/app/components` prints nothing; `npm run build` passes; the lesson
   screen and Games page specs pass.

6. **Bare frame.** **Risky**: it moves guarded routes under a new parent, so sign-in and
   role checks and the editor's leave question must still run. New component
   `src/app/components/layout/bare-layout/` whose template is only
   `<lib-page-column><router-outlet /></lib-page-column>`. In `app.routes.ts`: Dashboard and
   Profile become children of a pathless route that loads it, each keeping its own guards,
   title and path; Profile gets `pageWidth: 'form'`. Under `course/:id/manage`, the two
   `exercise/...` routes become children of a second pathless bare-frame route placed before
   the sidebar frame, keeping their `canDeactivate`, with `pageWidth: 'reading'`. Remove
   `.dashboard`'s and `.profile`'s own `max-width`, auto margin and padding, top and bottom
   included: the column gives 24 px. In the exercise editor the width sits on
   `.editor-container` and the padding on `.editor-page`; both go, in all three of its states
   (loading, error, loaded). `.editor-page`'s `min-height: 100vh` goes too (found while
   working: with the column's 24 px above and below it made a short page scroll 48 px, and
   nothing needs it; the page ground comes from `body`).
   A pathless parent route matches every address first. The router falls through to the
   later routes when none of its children match, **except when nothing of the address is
   left**: then it accepts the pathless parent with no child (found while working, see
   Decisions). So the root frame needs a child for the empty address (the Dashboard), the
   parent adds no guard of its own, and under `course/:id/manage` the redirect to `material`
   sits first, above both frames, not inside the sidebar frame. (The step 9 review removed
   the Dashboard child's `pathMatch: 'full'` and no case broke; it stays, but nothing rests
   on it.)
   Verify: `--layout` reports no failure for `dashboard`, `profile` and `manage-editor`; the
   auth guard, registration guard, app shell, dashboard, profile and exercise editor specs
   pass; the 404 spec passes and an unknown address still shows the 404 page; a course
   address still opens the course; a spec added in this step proves that leaving the
   exercise editor with unsaved work still asks first under the new parent route.

7. **Fisher quiz editor.** Not risky. Touches `fisher-quiz-editor.component.{html,scss}`
   and `scripts/fisher-editor.mjs`. The screen keeps the whole window, its top bar and its
   three-part grid. It does not use `lib-page-column` or the `page-column` class. `.canvas`
   changes `max-width: 880px` to `max-width: var(--page-width-reading)` and carries the
   attribute `data-page-width="reading"`; it stays `justify-self: center`. `.state` (800) and
   `.empty` (720) take `max-width: var(--page-width-reading)` too. In `fisher-editor.mjs` the
   `--layout` flag checks the width rule only: the canvas is never wider than the reading
   token, and is exactly that wide when its grid cell is wider. The gap rule is skipped here,
   because the canvas sits in a grid cell beside the settings column, not alone in a parent.
   Leaves alone: the call queue, the Fast Create sheet, the list and settings columns, the
   phone strip at 992 px and below.
   Verify: `node scripts/fisher-editor.mjs <scratch folder> --layout` reports no failure;
   the quiz editor specs pass.

8. **Exercise attempt and the sweep.** Not risky. In `exercise-attempt.component.scss`
   `.page-container`'s `max-width: 800px` becomes `max-width: var(--page-width-reading)`.
   Nothing else in that file changes.
   Verify: `grep -rnE "max-width: *(1200|960|900|880|800)px" src/app/components --include=*.scss`
   prints nothing, and `node scripts/screens.mjs <scratch folder> --layout` exits 0.

9. **Tune, freeze, document.** Not risky. First two leftovers from the reviews of steps 4
   and 5: each frame's loading skeleton sits inside `<lib-page-column>` in place of the fixed
   `page-column page-column--wide` classes, so it takes the width of the route that is
   loading; and `src/app/app.routes.spec.ts` gains cases that the lesson route's column
   carries `page-column--fill` and the reading width, a game route's carries `none`, and a
   teacher list's is wide. Then save every moment to
   `plans/page-width-pictures/after/` and show the owner before and after side by side. Four
   screens are also saved at 1920 wide, before (built from the last commit in a scratch
   copy) and after, in `plans/page-width-pictures/wide/`: at 1440 the teacher lists look the
   same before and after. If
   the owner changes a width, change the token only and rerun step 8's verify. Then add the
   layout rule to `src/assets/design-system/CLAUDE.md` (the three tokens, the class, "a
   screen never sets its page width; it names `pageWidth` on its route", the two
   exceptions), replace design principle 3's "Centred content uses `max-width` with auto
   margins", update the `CLAUDE.md` of each folder touched and the `--layout` flag in the
   repository `CLAUDE.md`. Check `../docs/` for any sentence about where content sits.
   Verify: `npm run build` passes; the whole spec suite passes under the lock;
   `scripts/check-docs.sh` passes; `--layout` exits 0.

## Out of scope

- Sign-in, register and invite: they already centre one shared card.
- Both games' own screens: they fill the window by design.
- The exercise attempt's layout, beyond taking its number from the shared width.
- Reloading a stale tab after a deploy: a separate fault with a separate fix.
- Any change to sidebars, colours, text or spacing inside a screen.

## Progress

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Step 5
- [x] Step 6
- [x] Step 7
- [x] Step 8
- [x] Step 9

Last session 2026-12-23: all nine steps ticked, the three widths frozen; the code is commit `ddc731b` on `page-width` and `production`, released to the live site the same day and checked byte for byte on both addresses.
