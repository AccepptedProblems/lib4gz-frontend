# Align typography with Coursera

Status: DONE

## Why

Text in the app looks uneven today. One role has several looks: a page title shows in three
styles, a form label in three, a button in three sizes. Nested lists do not step down, so a
lesson row looks as large as its section. Body text sits on tight lines. Buttons and typing
boxes fall back to the browser's own small size. Some text shows pure black and some dark
grey.

On 2026-12-21 the owner asked for a review against Coursera. Both apps were measured in a
browser, element by element. Coursera's learning screens use six sizes, two weights, one look
per role, and a clear rule for nesting. This task brings our text to that system while
keeping our own font and our Mint colours.

Grilling round of 2026-12-21: ten questions, all answered. The answers are under Decisions.
The plan was checked against the code on 2026-12-22; that check changed the steps, and the owner
settled the one open item the same day.

## Behaviour

Nothing a person can do changes. What they see changes.

| Element | Looks like after the work |
| --- | --- |
| Page title | One look on every screen: large and semi-bold. One step smaller on a phone. |
| Section heading | One look, a step under the page title. |
| Sidebar | Section rows at normal size. Module and lesson rows one step smaller. The open one turns semi-bold. |
| Cards, list rows, table cells | A normal-size title with a smaller grey line under it. |
| Body text | Normal size on roomy lines. |
| Buttons | One text size and weight everywhere. |
| Typing boxes | Normal-size text on desktop and phone. |
| Form labels | One look everywhere. |
| Tabs | Normal size. The open tab turns semi-bold. |
| Tables | Normal-size cells, semi-bold grey header. |
| Badges | One small semi-bold look. |
| Text colour | Dark grey for main text, mid grey for secondary. No pure black. |
| Font | The device's own font: San Francisco on Apple, Segoe UI on Windows, Roboto on Android. |

The games' own drawings do not change.

## Decisions

| Question | Decision |
| --- | --- |
| Typeface | Keep the system font. Fix the stack so Windows and Android get their own system font. No downloaded font; it can come later as its own task. |
| Scale | Adopt Coursera's app scale: 12/18, 14/20, 16/24, 20/24, 24/28, 28/36. Weights 400 and 600, plus 700 for inline bold. Sizes 11, 13, 13.33, 18 and 23 and weight 500 go away for text. Display sizes stay as they are, unused. |
| Token names | Keep the existing class names and change their values. Where an element needs a different size than its class now gives, switch it to the class whose name suits it. |
| Nesting rule | Parent 16, child 14, selected turns 600. A title at 16 with grey meta at 14 under it, in cards, rows and table cells. |
| One style per role | Page title 28/36 at 600. Form label 16/20 at 600. Button 14/20 at 600. Input 16/24. Table cell 16/24, header 16/20 at 600. Badge 14/18 at 600. Tab 16, selected 600. |
| Text colour | Set the main text colour once on the page body. Keep our two greys. Do not copy Coursera's blue-grey. |
| Coverage | Every Angular screen, including the teacher pages that prepare a game (game questions, Fisher quizzes). Both games' folders stay untouched. |
| Phone | One step only: page title 28 to 24 under 768 px. |
| Proof | Before and after pictures from the picture scripts, plus a measured list of every text style on those screens. |
| Form label line height (2026-12-22) | A form `label` and `legend` take `text-title-medium`, 16/24 at 600, not 16/20. It reuses a class, and one line of text only grows 4 px. This replaces the form label's 16/20 in the "One style per role" row. |
| Table header line height (2026-12-22) | A table header takes `text-title-medium`, 16/24 at 600, not 16/20, for the same reason as the form label. This replaces the header's 16/20 in the "One style per role" row. |
| When and where | Not started until the review-answer plan is done. The owner names the branch when resuming. Nothing is committed until the owner says. |
| Exceptions found while working (2026-12-22) | A heading that sits over 16 px form labels or over 14 px child rows takes `text-title-medium`, not `text-title-small` (the Fisher editor's "Questions" and "Settings", the exercise editor's "Question N"). The Fisher quiz editor's question box stays the page's main text at 24/28, and 20/24 at 992 px and below; its title box is 20/24 at 600. The two buttons of the Fisher editor's phone strip stay 12/18 at 600 in a 96 px column. The manage sidebar has no child rows, so every row is 16. |
| Start (2026-12-22) | The owner said to start now, on branch `review-answer`, on top of that plan's uncommitted app work; its open step 21 is server only. The starting `git status --short` has 42 lines, this plan file among them. |

## Steps

No step holds risky code (nothing concurrent, no sign-in, no scores, no migration). Each step
needs a Sonnet 5.5 coder and an Opus 5.5 reviewer. Run from `lib4gz-fe/`. Every browser run
takes the lock directory `/tmp/lib4gz-karma.lock` (`mkdir` to take, `rmdir` to release, exit
code kept in `rc`).

Nothing is committed between steps, so `git status` keeps listing earlier steps' files.
Before step 1, save `git status --short` as the starting list. Each step's diff check reads:
nothing new shows outside the paths that step and the earlier steps name.

Target values, used by every step:

| Class | Size / line height | Weight | Tracking | Role |
| --- | --- | --- | --- | --- |
| `text-headline-medium` | 28 / 36 | 600 | 0 | Page title |
| `text-headline-small` | 24 / 28 | 600 | 0 | Dialog title |
| `text-title-large` | 20 / 24 | 600 | 0 | Section heading, sidebar course title |
| `text-title-medium` | 16 / 24 | 600 | 0 | Card title, row title, parent sidebar row, table header, selected tab, form label |
| `text-title-small` | 14 / 20 | 600 | 0 | Selected child row, small heading |
| `text-body-large` | 16 / 24 | 400 | 0 | Body text, question and answer text, table cell |
| `text-body-medium` | 14 / 20 | 400 | 0 | Meta line, child sidebar row, breadcrumb, chip |
| `text-body-small` | 12 / 18 | 400 | 0 | Fine print, field error |
| `text-label-large` | 14 / 18 | 600 | 0 | Badge |
| `text-label-medium` | 12 / 18 | 600 | 0 | Counter. An uppercase overline keeps its own 0.5 px tracking in its component. |
| `text-label-small` | 12 / 18 | 600 | 0 | Same as label-medium; its one use moves to label-medium |

`text-display-*` and `text-headline-large` keep their values.

Rules for reassigning a class, used by steps 3 to 5 (the use counts were taken before the
review-answer screens landed; `course/review-answer` and `course-teacher/submissions` follow
the same rules, in steps 3 and 4):

- `text-body-medium` (86 uses): paragraph, question or answer text becomes `text-body-large`.
  A meta line, breadcrumb, chip or child row keeps `text-body-medium`.
- `text-body-small` (48 uses): bold text becomes `text-title-small`. Regular text that must
  stay 14 px becomes `text-body-medium`. Only fine print keeps `text-body-small`.
- `text-label-large` (23 uses, on 7 `label`, 4 `legend`, 5 `button`, 3 `p`, 2 `h2`, 1 `h3`,
  1 `span`): a form `label` or `legend` becomes `text-title-medium`. A `button` loses the
  class; the global button rule gives its text. A heading becomes `text-title-small`. Only a
  badge keeps `text-label-large`.
- `text-label-medium` (19 uses): a grey meta line under a title becomes `text-body-medium`.
  A counter or an uppercase overline keeps it.
- `text-title-large` (15 uses): a page title becomes `text-headline-medium`. A section
  heading keeps it.
- An answer option is a `label` too. It takes `text-body-large`, never the form-label look.
- In a stylesheet, or in the inline styles of a `.ts` component, replace every literal text
  `font-size`, `font-weight: 500`, `--font-weight-medium`, `line-height` and positive
  `letter-spacing` with a class on the element or a token from the table, or delete it where
  the class already gives it.
- Keep the size of icons (`.material-icons`, `.material-symbols-outlined`, `.icon-btn`), of
  avatar and course-cover initials, of the "⚡" glyph, and the brand wordmark's size.

1. **Add a text census to the picture scripts.** Touch only `scripts/screens.mjs`,
   `scripts/fisher-editor.mjs`, one new file `scripts/type-census.mjs`, and the paragraphs
   about those scripts in `CLAUDE.md`. `type-census.mjs` exports one string of page code:
   walk every visible text node (skip `script`, `style`, zero-size and hidden elements, and
   any element whose first font family contains `Material`), read the parent's computed
   `font-size`, `line-height`, `font-weight`, `letter-spacing` and `color`, and return the
   distinct styles with a node count and two sample texts each. It also reports every visible
   `input`, `textarea` and `select` (not radio, checkbox, file, range or hidden), empty ones
   included, marked as a control: the control's own computed style when it shows a value,
   its `::placeholder` style when only a placeholder shows. A placeholder's line height
   is read from the control, because the browser reports `normal` for an `input`'s `::placeholder`
   whatever the stylesheet says (found in step 2; a `textarea` reports its real value, and no
   stylesheet sets a placeholder line height today). A box of 1 px or less counts as
   hidden (added 2026-12-22 after the first review: step 2 changes exactly these controls). Both scripts take an optional
   `--census` argument, removed from the argument list before the moment names are checked,
   and then write `<picture name>.json` beside each picture. Copy the `value(...)` and
   `writeFileSync` pattern each script already uses for its picture. Leave fixtures and
   moments alone. Then run both into a "before" folder outside the repository — verify:
   `npm run build && node scripts/screens.mjs <before> --census` exits 0 with 34 pictures
   and 34 JSON files (the script draws 17 moments since the review-answer work); `node scripts/fisher-editor.mjs <before>/fisher --census` exits 0 with
   one JSON file per picture; both scripts still run without `--census`; `scripts/check-docs.sh` exits 0
   or prints only reminders older than this step; the diff check names only the four files.

2. **Change the tokens and the global rules.** Touch only
   `src/assets/design-system/_typography.scss`, `theme/theme-mint.scss`,
   `components/_button.scss`, `components/_input.scss` and the design-system `CLAUDE.md`.
   - `_typography.scss`: set the role tokens to the table; `--title-large-size` becomes
     `var(--font-size-m)`. Map `h1` to headline-medium, `h2` to title-large, `h3` to
     title-medium, `h4` to title-small, `p` to body-large; leave `h5` and `h6`. On `body` add
     `color: var(--text-primary-color)`, `font-size: 16px`, `line-height: 1.5`. On
     `input, select, textarea` add `font-size: inherit; line-height: inherit` (not on
     `button`). Under `bp.$mobile-large-breakpoint`, next to the display rule already there,
     set `--headline-medium-size: 24px` and `--headline-medium-height: 28px`.
   - `theme-mint.scss`: `--font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`.
   - `_button.scss`: on the global `button` rule set `font-size: 14px`, `line-height: 20px`,
     `font-weight: 600`. `.sm` keeps 14 px. `.lg` gets 16 px on 24.
   - `_input.scss`: delete the phone-only `font-size`, `font-weight` and placeholder block of
     `.medium-input`; the inherit rule now gives 16/24 at every width.
   - Design-system `CLAUDE.md`: remove the ".text-body-small is bold" gotcha; name each
     class's role in one line.

   Leave `_form.scss`, `--font-size-*`, `--font-weight-*`, spacing, colour and every component
   file alone. Nine component rules read role tokens directly and change with them:
   `--body-small-size` and `--body-small-weight` in the invite, login and register
   stylesheets, `--body-small-size` in profile, `--label-small-size` in course-management,
   `--body-medium-size` in the Google sign-in component. Steps 3 and 4 settle them — verify:
   `npm run build` passes; the spec run passes; a census run shows no `13.3333` size and no
   `normal` line height in any file; the diff check names only the five files.

3. **Reassign classes on the student screens.** Touch only files under
   `src/app/components/auth`, `course`, `home`, `layout`, `profile`, `not-found`: templates,
   stylesheets, and the inline styles of `auth/google-sign-in/google-sign-in.component.ts` and
   `auth/email-code-dialog/email-code-dialog.component.ts`. Apply the reassigning rules
   (51 `text-body-medium` and 5 `text-body-small` uses here). In the course sidebar
   (`course-layout`): course title `text-title-large`, section row `text-title-medium`,
   module and lesson rows `text-body-medium`, the open row `text-title-small`, the meta line
   `text-body-medium` in `--text-secondary-color`. Settle the direct token reads in invite,
   login, register, profile and Google sign-in. For how classes sit in a template, copy
   `course/exercise-attempt/exercise-attempt.component.html`. Leave `course-teacher`,
   `shared` and `games` alone — verify: build and specs pass; a census run on `login`,
   `dashboard`, `profile`, `lesson-summary`, `lesson-exercises`, `lesson-submissions`,
   `lesson-submissions-sheet` and `attempt` shows only sizes 12, 14, 16, 20, 24, 28 and
   weights 400, 600, 700, apart from the kept sizes in the rules; the diff check names only
   those six folders. No script draws register, the invite page, the Games page or the 404
   page: the reviewer reads their diff and says so in the report.

4. **Reassign classes on the teacher screens.** Touch only
   `src/app/components/course-teacher` (31 `text-body-medium`, 42 `text-body-small`, 13
   stylesheets). Apply the reassigning rules. In `manage-layout`: section row
   `text-title-medium`, child row `text-body-medium`, open row `text-title-small`. Tables:
   header `text-title-medium` in `--text-secondary-color`, cell `text-body-large`, second
   line `text-body-medium`. Badges `text-label-large`. Settle `--label-small-size` in
   course-management. Copy the pattern from step 3's finished `course-layout`. As step 3 did: a grey meta line under a title
   takes `color: var(--text-secondary-color)` in its stylesheet where it carries the class
   `text-secondary`, which is defined nowhere; a selected row's weight goes on the element
   that carries the text class, or the class resets it. Leave the
   student folders, `shared` and `games` alone — verify: build and specs pass; a census run
   on the nine `manage-*` moments and on `node scripts/fisher-editor.mjs <folder> --census`
   shows the same size and weight sets as step 3; the diff check names only
   `course-teacher`. From step 2's review: on the phone enrolment table the taller rows break
   an email after one or two letters; settle it here. No script draws the new-exercise page, the Fisher quiz list or the race
   questions page: the reviewer reads their diff and says so.

5. **Shared components.** Touch only `src/app/shared/components` (12 stylesheets, 5 class
   uses), plus two lines elsewhere: in `src/assets/design-system/_typography.scss` add a
   rule `input:enabled, select:enabled, textarea:enabled { color: inherit; }` (typed text was
   still pure black: 49 boxes after step 2; a disabled box keeps the browser's own grey, since
   a plain `color: inherit` on every box made disabled ones read like live ones), and in
   `scripts/type-census.mjs` correct the comment on placeholders to say `input` only. Each takes its text from the table: button 14/20 at 600, tab `text-body-large` with
   the open one `text-title-medium`, dialog title `text-headline-small`, chip
   `text-body-medium`, badge `text-label-large`, breadcrumb `text-body-medium`, input and
   textarea 16/24. The button's `tertiary` variant keeps its colours (the `warning` variant was removed by the
   review-answer work). Leave
   every other folder alone — verify: build and specs pass; a full census run of both
   scripts shows, across every file, only sizes 12, 14, 16, 20, 24, 28 and weights 400, 600,
   700, apart from the kept sizes; on the `-phone` files every page title reads 24/28; the
   diff check names only `shared/components`.

6. **Close out.** Run both scripts with `--census` into an "after" folder and give the owner
   both folders. Update each module `CLAUDE.md` whose folder changed, run
   `scripts/check-docs.sh`, set this plan to DONE — verify: `scripts/check-docs.sh` is clean;
   `npm run build` passes inside the style budget; the spec run passes;
   `grep -rnE "font-weight:\s*500|font-weight-medium" src/app src/assets --include=*.scss --include=*.ts | grep -v -e games/ -e "font-weight-medium: 500"`
   prints nothing.

Interfaces between steps: step 1 gives every later step the census files; step 2 gives steps
3 to 5 the class values in the table, which they must not change.

## Out of scope

- A downloaded font such as Source Sans. It adds a download to first load; decide it apart.
- Both games' folders. They draw their own text.
- Line length of lesson text. Coursera runs just as wide; it needs its own design choice.
- The three light greys under 4.5 to 1 found in the review. They may be disabled or
  placeholder text and need checking first.
- Deleting the unused display tokens and the unused `.page-title`, `.screen-title` and
  `.group-title` rules.
- The feature documents. Nothing a person can do changes.

## Progress

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Step 5
- [x] Step 6

Last session 2026-12-22: the owner said to start on branch `review-answer`. Steps 1 to 5 are ticked, each after an independent review's own run of its verify clause (steps 1 and 3 on their second review; two rows in `harness-log.md`). Step 5's review: build clean, 1,743 specs passed, 0 failed, 39 skipped; across all 61 census files only sizes 12, 14, 16, 20, 24, 28 at 400, 600, 700, apart from the kept items and the recorded exceptions; every phone page title 24/28; no text or box reads pure black; no box lost a colour of its own to the new rule; the weight 500 grep prints nothing; no file under `src/app/games` changed. Larger badges on a phone: an exercise name wraps beside its badge on the manage lesson page, and the enrolment table's Status column is cut at the edge until swiped (a fix would go in the enrolment stylesheet). For the owner's eye: in one student's review a question and its answer look the same (both 16/24 regular), so only order tells them apart where no "Right answer" line sits between; the side sheet's title is 16/24, the same as the card names inside it; "Seconds, 5 to 120" reads as heavy as its legend; about 27 lines still carry the undefined class `text-secondary` and draw dark; the attempt screen's sticky tabs slide under its header (older); a selected chip's count is white on white (older, read from code). From step 3: four meta lines turned grey and the dashboard search box is 320 px wide. Read from code or a scratch page only, not in the app: register, invite, Games page, 404, new exercise, Fisher quiz list, dialogs, toasts, the code input, the navbar menu, the bank picker. Only Brave was used. Step 6 is ticked on its second review (the first rejected two false sentences in the design-system `CLAUDE.md`; third row in `harness-log.md`): build clean, 1,743 specs passed, 0 failed, 39 skipped; `scripts/check-docs.sh` exits 0 with four reminders (auth, home, layout, profile), whose files were read and are still true; the weight 500 grep prints nothing. Measured over the 61 census files, before to after: distinct text styles 42 to 17; weights 400, 500, 600, 700 to 400, 600, 700; pure black text nodes 208 to 0; pure black typing boxes 49 to 0. The lasting rules are in `src/assets/design-system/CLAUDE.md`, and the Fisher quiz editor's own sizes in `src/app/components/course-teacher/CLAUDE.md`. The before and after pictures are in the session's scratch folder (temporary). The plan is DONE; the owner deletes this file. Committed on 2026-12-23 as part of `64fdb78` on `review-answer`, together with the answer review screens, on the owner's word; released the same day with `3a9825e` (pushed to `production` and deployed to Firebase).
