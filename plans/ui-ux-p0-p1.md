# UI and UX fixes from the December audit: the broken items and the friction items

Status: DONE

## Why

On 2026-12-13 the live site was walked screen by screen against the owner's six interface
rules and Nielsen's ten heuristics, and the web app's code was read alongside. The audit
found eight things that are broken today (called P0) and a list of things that slow people
down (called P1). The owner asked for one plan that fixes both groups.

What hurts today: a wrong address shows a developer's placeholder line. A teacher cannot
see the button for the next page of students. A join code pasted and confirmed at once does
nothing. One click rejects a student with no way back. On a laptop the student table hides
its own buttons off the side. A teacher cannot find the join code inside the course, cannot
tell that a lesson's name is the door to its exercises, and reads system words such as
LEARNER and PUBLIC. Error messages blame the wrong thing and vanish after four seconds.
An exercise being edited can be lost by clicking away. A student who opens an approved
exercise can change it, and one Submit on a lesson drops the teacher's approval of every
exercise in it. A draft save that fails says nothing, and Submit then hands in the older
answers.

This plan fixes those in the web app alone. Nothing changes on the server.

One grilling round ran on 2026-12-13. The owner answered seven of nine questions and asked
for more explanation on two. Both were explained and the owner accepted both proposals on
2026-12-14; they are steps 12 and 13. A list of smaller defaults was shown in the first
round and none was objected to.

One audit finding was withdrawn after the round: students do see a done mark on each
lesson. The audit viewed the course as its teacher, where the marks are hidden on purpose.

## Behaviour

| Where | Today | After |
| --- | --- | --- |
| A wrong address | A bare line reading "not-found works!" | A "Page not found" screen with a button back to the dashboard |
| The browser tab | Every page is named "Lib4gzFe" | The page's name, then "Lib4GZ" |
| The join-code box on the dashboard | Pasting a code and pressing Enter at once does nothing | The lookup runs on whatever is in the box |
| A join code that matches nothing | "Course not found", also shown when the network is down | "No course has this code" for a wrong code; a connection message when the lookup itself failed |
| Creating a course | Visibility reads PUBLIC, PRIVATE, UNLISTED | Public, Private, Unlisted, with one line saying what the chosen one means |
| The student list, next page | The button is white on white | The button is visible |
| The student list on a laptop | The joined date and the row buttons sit off the right edge | Everything fits: the email sits under the name and the row number is gone |
| Roles and states in the student list | LEARNER, TEACHER, ACTIVE, PENDING | Student, Teacher, Active, Pending |
| Rejecting a request to join | One click, final | The confirmation message carries an Undo that puts the request back to waiting. A rejected row also has an Approve button. A second click while the first is being sent does nothing |
| A lesson's name in the teacher's material list | Looks like plain text, mouse only | Looks and behaves like a link, reachable by keyboard |
| Adding a module or lesson | Pressing Enter twice can create two | One |
| The join code, for the teacher | Only on the dashboard card | Under the course title in the course's management area, with a Copy button |
| Opening a course that does not exist | "Course not found with id: ..." and a Retry button | "This course does not exist, or you do not have access to it" and a button back to the dashboard |
| Signing in while the server cannot be reached | "Invalid credentials" | A connection message |
| Leaving the exercise editor with unsaved edits | Asked only when using the editor's own Back or Cancel | Asked on every way out |
| Messages that pop up | Gone after four seconds, errors too; not read out by screen readers | Errors stay until dismissed; all are read out |
| A lesson with exercises and no summary | Opens on an empty Summary tab | Opens on Exercises |
| Games, in the student's course menu | Below every module | At the top |
| An exercise that was handed in | The button says "Review" and opens the answer form, editable, with no word about it | The button says "Edit answers". The form says that a change made there replaces the handed-in answers |
| An approved exercise | The button says "Review". The answers can still be changed. A Submit on the lesson, even for another exercise, puts it back to "submitted" and the approval is gone | The button says "View answers". The answers are read-only and are never sent again |
| A draft save that fails | Nothing is shown. Cancel says the draft was saved. Submit hands in the older answers | "Not saved" with a Retry beside the answered count. Cancel says the changes are not saved. Submit hands in nothing until the save works |

## Decisions

| Question | Decision |
| --- | --- |
| Remove the bell until notifications exist? | No. Keep it as it is: notifications are coming soon (owner, 2026-12-13). |
| Reject: Undo instead of a confirmation dialog? | Yes (owner, 2026-12-13). Undo puts the request back to waiting, never to enrolled. |
| Show the join code in the course's management area with a Copy button, and name it in the empty student list? | Yes (owner, 2026-12-13). |
| "Student" everywhere instead of LEARNER, states in normal case, each visibility choice with one line of explanation, all three choices kept? | Yes (owner, 2026-12-13). |
| Darken the navbar teal one step to pass the contrast minimum? | No. Keep the colours (owner, 2026-12-13). |
| Keep the app in English and rewrite the error messages in plain English? | Yes (owner, 2026-12-13). |
| One plan in the web app's plans folder, the broken items first and deployable alone, then the friction items? | Yes (owner, 2026-12-13). |
| The smaller defaults shown in the round: the 404 page, the next-page button, the join-code box, the student table's width, the lesson name as a link, error wording, the editor's leave question, lasting error messages, the Exercises landing, Games at the top, tab titles, one send per Enter. | Shown to the owner on 2026-12-13; none objected to. |
| A handed-in exercise says "Edit answers" and the form warns about replacing the earlier answers; an approved one says "View answers" and opens read-only? | Yes (owner, 2026-12-14). |
| A last step for the failed draft save, started only after the latency plan's web app work is committed: a saved or not-saved line beside the answered count and a truthful Cancel dialog? | Yes (owner, 2026-12-14). |
| Where does the handed-in warning sit, and what does it say? | On the exercise itself, not in the Submit dialog (planner, from the code read on 2026-12-14): the autosave already writes a change onto the handed-in work before any Submit, so a warning at Submit would come too late. |
| Does Submit also wait for a failed save? | Yes (planner, from the code read on 2026-12-14): it is the same failure. Today Submit opens its dialog after a failed save and hands in the answers the server last had. |
| Fix the next-page button at the shared button rule, as the round's default said? | No, on the planner's reading of the code afterwards: that rule colours every plain button in the app, and changing it risks many screens for one button. The pager's own style gets the colour. The shared rule is listed under Out of scope. |
| Step 2 only: may the delayed search skip a value that Enter already took? | Yes (coordinator's choice while building step 2 on 2026-12-14, kept by the reviewer): without it the delayed search wipes the lookup's error when the answer comes back within 300 ms. |
| Step 4 only: does an Approve or a removal of the row end that row's Undo? | Yes (coordinator's choice while building step 4 on 2026-12-14, kept by the reviewer): the server's update checks no present state, so without it Reject, Approve, Undo would put an enrolled student back to waiting. It holds within one open screen; a second tab or a reopened screen is not covered, and only a server check could cover it. |
| Step 8 only: how does a Back answered Stay keep the browser's history right? | The router setting `canceledNavigationResolution: 'computed'` in `src/app/app.config.ts`, one file more than step 8 names (reviewer's finding on 2026-12-14, accepted by the session running the plan): with the default, Back, Stay, Back, Leave landed one page too far back. The setting is app-wide; coordinator and reviewer each read the router's source and went through every guard, redirect and history use, and found none that gets worse. The quiz editor's own Back then Stay is fixed by it too. |
| Step 8 only: is the question asked while the editor is still loading, or after it failed to load? | No (coordinator's choice on 2026-12-14, kept by the reviewer): the form holds nothing then. |
| Step 12 only: start while the latency plan's web app work is built and accepted but not committed? | Yes (owner, 2026-12-15: "continue, the latency plan is implemented"). Steps 12 and 13 build on that work in the working tree. From then on the two `exercise-attempt` files hold both plans' work: the latency plan's step 4 is committed together with steps 12 and 13, or by staging hunks. |

## Steps

For every step:

- All paths are relative to `lib4gz-fe/` unless they start with `../`.
- Who does a step: the session that runs this plan writes no code. It starts one fresh
  agent per step and ticks the step only after the reviewer's own run of the step's verify
  passed. Steps 2, 4, 8, 12 and 13 are risky and get the full team of `../CLAUDE.md`
  (an Opus 5.5 coordinator who codes the risky core, a Sonnet 5.5 coder, an independent
  Opus 5.5 reviewer). Every other step gets a Sonnet 5.5 coder and an Opus 5.5 reviewer.
  A rejection is one row in `../harness-log.md`.
- Line numbers were read on 2026-12-13 and 2026-12-14, before step 1. An earlier step can
  move them: when a number no longer fits, find the place by the name given beside it.
- Read the `CLAUDE.md` of each folder the step touches before changing it, and update it in
  the same step when a rule in it stops being true.
- Shared verify, run by the coder and again by the reviewer:
  1. `npm run build` passes.
  2. The specs pass. Only one test browser may run on this machine at a time, across every
     agent, and no build may run during a spec run. Start a run only through this lock:

     ```sh
     until mkdir /tmp/lib4gz-karma.lock 2>/dev/null; do sleep 5; done
     CHROME_BIN="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" npm test -- --watch=false --browsers=ChromeHeadless; rc=$?
     rmdir /tmp/lib4gz-karma.lock; exit $rc
     ```

     A run that loses its browser ("no message in 60000 ms") is a rerun. A FAILED spec is not.
  3. `scripts/check-docs.sh` exits 0 and prints no `MISSING` line. Its reminder that a
     folder's code changed without its `CLAUDE.md` is answered in the report: the doc was
     updated, or no rule in it changed.
  4. `git status --short` lists only the step's files, the `CLAUDE.md` of a folder the step
     changed, the files earlier steps of this plan changed, this plan file, and the four
     files that were already changed before this plan started.
- Those four files belong to step 4 of `../plans/latency.md`, built and not yet committed:
  `CLAUDE.md`, `src/app/components/course/CLAUDE.md`,
  `src/app/components/course/exercise-attempt/exercise-attempt.component.ts` and
  `src/app/components/course/exercise-attempt/exercise-attempt.component.spec.ts`. Steps 1
  to 11 change neither `exercise-attempt` file. Steps 12 and 13 do, and each starts only
  after that work is committed (its own first line says how to check). A step that adds a
  spec adds its name to the "Specs cover" sentence in `CLAUDE.md` and changes nothing else
  there. Step 10 adds
  lines to `src/app/components/course/CLAUDE.md` and removes none.
- `CLAUDE.md` and `src/app/components/course/CLAUDE.md` carry the latency plan's
  uncommitted lines, and steps of this plan add lines to both. Once step 1 has run, a
  commit of the latency work alone needs those two files staged in part. This plan works
  either way; the order of commits is the owner's.
- A raw `<button>` inherits white text and a hover lift from the global rule in
  `src/assets/design-system/components/_button.scss:3`. Any raw button a step adds sets its
  own `color` and `background`, and `transform: none` on hover, as `.icon-btn` does in
  `src/app/components/course-teacher/fisher-quizzes/fisher-quizzes.component.scss:26-33`.
- Server error text is read only with `apiErrorMessage`
  (`src/app/shared/utils/api-error.ts`). A step may branch on `err.status`. It never reads
  `err.error`.
- Never commit, push or deploy.

Steps 1 to 4 are the broken items and can be deployed without the rest. Steps 12 and 13
are broken items too, held at the end because they wait on the latency plan's commit.

1. **The 404 page and the tab titles.** Not risky.
   Files: `src/app/components/not-found/not-found.component.html`, `.ts`, `.scss`, a new
   `not-found.component.spec.ts`, `src/index.html`, `src/app/app.routes.ts`, `CLAUDE.md`.
   - The 404 page renders `lib-empty-state` with icon `search_off`, title "Page not found",
     message "This address does not lead anywhere in Lib4GZ." and a `lib-button` "Back to
     dashboard" that navigates to `/`. Pattern: the `lib-empty-state` in
     `src/app/components/course-teacher/course-management/enrollment-management/enrollment-management.component.html:65-71`.
   - `src/index.html`: the title becomes `Lib4GZ`.
   - `src/app/app.routes.ts`: the routes named here get a `title`, read by Angular's
     built-in title strategy (no custom `TitleStrategy`). A child route with none shows
     its parent's, so the course front page and the lesson tabs show the layout's: "Sign in · Lib4GZ",
     "Create account · Lib4GZ" (both register routes), "Dashboard · Lib4GZ",
     "Profile · Lib4GZ", "Course · Lib4GZ" (the student layout route),
     "Exercise · Lib4GZ" (the attempt and both editor routes), "Games · Lib4GZ", each
     game's `name` from `src/app/games/games.ts` followed by " · Lib4GZ",
     "Course material · Lib4GZ" (both material routes), "Enrollment · Lib4GZ",
     "Game questions · Lib4GZ", "Fisher quizzes · Lib4GZ" (the list and the editor),
     "Page not found · Lib4GZ".
   - `CLAUDE.md`: delete the sentence that calls `app/components/not-found/` an unstyled
     stub.
   - Leaves alone: guards, the order of routes, redirects, `hiddenRoutes` in
     `src/app/app.component.ts`.
   - verify: the shared verify; the new spec finds "Page not found" and a control that
     navigates to `/`; `grep -c 'works!' src/app/components/not-found/not-found.component.html`
     prints 0; `grep -c '<title>Lib4GZ</title>' src/index.html` prints 1;
     `grep -c 'title:' src/app/app.routes.ts` prints 18 (it prints 0 today; the games' routes
     are one line).

2. **The dashboard: the join-code box, its error text, the visibility choice.** Risky: the
   bug is a race between the Enter key and a 300 ms debounce.
   Files: `src/app/components/home/user-dashboard/user-dashboard.component.ts`, `.html`, a
   new `user-dashboard.component.spec.ts`, `src/app/components/home/CLAUDE.md`, `CLAUDE.md`.
   - `onSearchKeydown` (`.ts:190`) takes the code from the input element itself
     (`(event.target as HTMLInputElement).value.trim()`), writes it to `searchCodeInput` at
     once, and only then matches joined courses and sends the lookup. The debounced stream
     stays for filtering while typing.
   - The lookup's error handler (`.ts:221`) branches on `err.status`: 404 shows "No course
     has this code. Check the digits and try again."; anything else shows "Could not look up
     the course. Check your connection and try again." The message element
     (`.html:80-82`) gets `role="alert"`.
   - The visibility select (`.html:209-214`) shows "Public", "Private", "Unlisted" through a
     label map; the values sent stay `PUBLIC`, `PRIVATE`, `UNLISTED`. One hint line under
     the select follows the chosen value. Public: "Anyone with the join code can ask to
     join." Private: "Only people already enrolled can open it." Unlisted: "Nobody new can
     join with the code. The same as Private today."
   - `src/app/components/home/CLAUDE.md`: the rule that any failure shows "Course not
     found" is replaced by the two messages.
   - Leaves alone: the Create button's enabled state, the apply dialog, the resume card,
     the one request that fills both tabs.
   - verify: the shared verify; the new spec, in `fakeAsync` with no `tick` between them,
     sets the input's value and dispatches `keydown` Enter and sees `getByCode` called once
     with that value; a 404 gives the first message and status 0 the second;
     `grep -c '{{ opt }}' src/app/components/home/user-dashboard/user-dashboard.component.html`
     prints 0.

3. **The student list: the next-page button, the width, the words.** Not risky.
   Files, all under
   `src/app/components/course-teacher/course-management/enrollment-management/`:
   `enrollment-management.component.html`, `.scss`, `.ts`, `.spec.ts`.
   - `.pagination-btn` (`.scss:118`) gets `color: var(--text-secondary-color)` and
     `transform: none` on hover.
   - The table (`.html:77-108`) loses its "#" column (header and cell) and its Email
     column. The email moves into the name cell as a second line in
     `text-body-small text-secondary`. The remaining headers are Name, Role, Status, Joined
     and the unnamed actions column.
   - The role badge shows "Student" for `LEARNER` and "Teacher" for `TEACHER`; the status
     badge and its `ariaLabel` show "Active", "Pending", "Rejected", "Inactive". Two label
     functions in the component, in the pattern of `getSubmissionStatusLabel` in
     `src/app/components/course/lesson-exercises/lesson-exercises.component.ts:93`. The role
     toast (`.ts:266`) says "Role changed to Student" or "Role changed to Teacher". The
     tooltip "Toggle Role" becomes "Change role".
   - Leaves alone: the enum values, the filter chips, the search, the paging logic, the
     approve and reject handlers (step 4).
   - verify: the shared verify; the spec, with the host element 669 px wide (the table's room on a screen
     1024 px wide) and a row whose
     email is 40 characters long, sees `.table-wrapper` with `scrollWidth <= clientWidth`;
     the next-page button's computed `color` differs from its computed `background-color`;
     no cell's text is `LEARNER`, `TEACHER`, `ACTIVE` or `PENDING`;
     `grep -c '{{ enrollment.role }}\|{{ enrollment.status }}' <the html>` prints 0.

4. **Reject with Undo.** Risky: it changes who is enrolled.
   Files: `enrollment-management.component.ts`, `.html`, `.spec.ts` (same folder as step
   3), `src/app/components/course-teacher/CLAUDE.md` (its lines on the enrollment screen
   gain Undo and the Approve on a rejected row), `../docs/features/enrollment.md`.
   - After a successful reject, the toast reads "Request rejected" and carries the action
     "Undo" (`ToastAction` in `src/app/shared/components/toast/toast.component.ts:6`). Undo
     calls `enrollmentService.update(id, { status: EnrollmentStatus.PENDING })`, then
     refreshes the page of rows. Undo never calls `approve`: that would enrol the student.
     A failed Undo shows "Could not undo. The request stays rejected."
   - A row whose status is `REJECTED` shows the same "Approve" button a pending row has,
     before its two icon buttons (today it falls in the `@else` branch with those two
     buttons only).
   - Approve and Reject keep the ids being sent in one signal holding a `Set`. A row whose
     id is in it shows `[isLoading]` on its buttons, and a second click returns at once.
   - The failure toasts of approve and reject take their text from
     `apiErrorMessage(err, <the present text>)`.
   - Server fact, read on 2026-12-13: `updateEnrollment` accepts a status from a teacher of
     the course (`../lib4gz/src/main/kotlin/com/example/lib4gz/courses/service/EnrollmentService.kt:137-159`),
     and `approveEnrollment` has no check on the present status (`:100-117`).
   - Interface with step 9: step 9 changes how long a toast stays, not `ToastAction`.
   - `../docs/features/enrollment.md`: say that a rejection can be undone from its message
     and that a rejected request can still be approved; move its "Last checked" date.
   - verify: the shared verify; the spec sees the reject toast carry an action whose run
     calls `update` once with `{ status: 'PENDING' }` and `approve` zero times; two clicks
     on Reject before the answer send one request; a `REJECTED` row renders an Approve
     button.

5. **The material list: the lesson's name as a link, one send per Enter.** Not risky.
   Files, under `src/app/components/course-teacher/course-material/`:
   `course-material.component.html`, `.ts`, `.scss`, `.spec.ts`.
   - The lesson title span (`.html:134-137`) becomes an anchor with a `routerLink` to
     `['lesson', lesson.id]`, which is all `enterLessonDetail` (`.ts:277`) does. It keeps
     the classes and gains a trailing `chevron_right` icon with `aria-hidden="true"`.
   - The module toggle button (`.html:42`) gets an `aria-label`: "Collapse " or "Expand "
     followed by the module's title.
   - `submitAddModule` (`.ts:168`), `saveEditModule` (`:200`), `submitAddLesson` (`:228`)
     and `saveEditLesson` (`:256`) return at once while their own request is in flight,
     each on its existing busy signal or a new one beside it.
   - Leaves alone: reorder, the delete dialogs, the module title's own click.
   - verify: the shared verify; the spec presses Enter twice in the add-module input before
     the answer and sees `moduleService.create` called once, and the same for a lesson; the
     lesson title is an `a` element;
     `grep -c '(click)="enterLessonDetail' <the html>` prints 0.

6. **The join code in the management area.** Not risky.
   Files: `src/app/components/course-teacher/manage-layout/manage-layout.component.html`,
   `.ts`, `.scss`, `.spec.ts`, and `enrollment-management.component.html` (the empty
   message at `:69-70` only).
   - In the sidebar heading's reading branch, under the description: the label "Join
     code", the course's `code`, and an icon button "Copy join code". The copy follows `copyAiPrompt` in
     `src/app/components/course-teacher/game-questions/game-questions.component.ts` (`:364-370`):
     success toast "Join code copied", the same failure text as there.
   - The empty student list reads "No students yet. Share the join code shown under the
     course title."
   - Leaves alone: the course edit form, the four navigation rows, the sidebar's width.
   - verify: the shared verify; the spec finds the code's text and sees
     `navigator.clipboard.writeText` called with it on a click.

7. **Error wording: a course that is not there, a sign-in that cannot reach the server.**
   Not risky.
   Files: `src/app/components/course/course-layout/course-layout.component.ts` and `.html`
   (`.html:24-36`, `.ts:302`),
   `src/app/components/course-teacher/manage-layout/manage-layout.component.ts`, `.html`
   (`.html:20-29`) and `.spec.ts`, `src/app/components/auth/login/login.component.ts`
   (`:48-53`), a new `login.component.spec.ts`, `CLAUDE.md` (the "Specs cover" sentence).
   - Both layouts: when the course fails to load with status 403 or 404, the screen shows
     "This course does not exist, or you do not have access to it." and a `lib-button`
     "Back to dashboard" to `/`, with no Retry. Any other failure keeps today's text and
     Retry.
   - Sign-in: status 0 or 500 and above shows "Could not reach the server. Check your
     connection and try again." A 4xx keeps `apiErrorMessage(err, 'Invalid credentials.
     Please try again.')`.
   - Leaves alone: the skeletons, the 401 refresh in the error interceptor, the register
     screens.
   - verify: the shared verify; the manage-layout spec sees the new text and no Retry on a
     404, and Retry on a 500; the new sign-in spec sees the connection message on status 0
     and on 503, and the server's own text on a 401. The student layout has no spec: its
     branch is checked by the grep below and by the reviewer reading the diff, and the
     report says so;
     `grep -c 'Back to dashboard' src/app/components/course/course-layout/course-layout.component.html`
     prints 1.

8. **The exercise editor asks before every way out.** Risky: a guard and the editor's own
   dialog must not both ask.
   Files: `src/app/components/course-teacher/exercise-editor/exercise-editor.component.ts`
   and `.spec.ts`, `src/app/app.routes.ts`.
   - The editor gets `canLeave(): Promise<boolean>`. Not dirty: true. Dirty: it opens the
     existing unsaved dialog (`showUnsavedDialog`) and resolves true from `confirmLeave`
     and false from `stayOnPage`. A second call while the dialog is open resolves the
     first as false.
   - `goBack` (`.ts:791`) only navigates; the guard does the asking. `confirmLeave`
     (`.ts:811`) clears the dirty state and resolves the promise; it no longer navigates
     itself, and `pendingNavigation` goes away. `onSaveSuccess`
     (`.ts:773`) already clears the dirty state before it navigates, so a save leaves
     without a question.
   - Routes `exercise/new` and `exercise/:exerciseId/edit` (`app.routes.ts:74-75`) get the
     same `canDeactivate` line the quiz editor has at `:80`.
   - The `beforeunload` listener (`.ts:166`) stays.
   - Leaves alone: how dirty is computed, the save calls, Fast Create.
   - verify: the shared verify; the spec covers: dirty and a router navigation opens the
     dialog and the address stays until answered; Stay keeps the address; Leave navigates;
     clean navigates with no dialog; a save navigates with no dialog; the editor's Back
     while dirty opens the dialog once. `grep -c 'canDeactivate' src/app/app.routes.ts`
     prints 3.

9. **Messages that last and are read out.** Not risky.
   Files: `src/app/shared/components/toast/toast.component.ts` and `.scss`, a new
   `toast.component.spec.ts`, `src/app/shared/components/CLAUDE.md`, `CLAUDE.md`.
   - `show` (`.ts:47-51`) starts no timer for the `error` variant. The other variants keep
     4 seconds, 6 with an action.
   - The container gets `aria-live="polite"`. An error toast has `role="alert"`, every
     other `role="status"`.
   - Each toast gets a raw close button with `aria-label="Dismiss"`, so a keyboard can
     dismiss it. A click on the toast still dismisses it.
   - Leaves alone: `ToastAction`, the four public methods, every caller.
   - verify: the shared verify; the spec, in `fakeAsync`, sees an error toast still present
     after 10 seconds and gone after its Dismiss button, a success toast gone after 4
     seconds, and the two roles.

10. **The student's course menu: Games at the top, Exercises as the landing.** Not risky.
    Files: `src/app/components/course/course-layout/course-layout.component.html` and
    `.scss`, `src/app/components/course/course-lesson/course-lesson.component.ts`, a new
    `course-lesson.component.spec.ts`, `src/app/components/course/CLAUDE.md`, `CLAUDE.md`.
    - The Games block (`course-layout.component.html:190-205`) moves to just above the
      "Course Material" label (`:91-93`), under the same condition.
    - When a lesson has loaded, the active child route is `summary`, the lesson's
      `hasSummary` is false and its `exerciseCount` is above 0, the lesson screen navigates
      to `exercises` with `replaceUrl: true` and `queryParamsHandling: 'preserve'`. It does
      this once per loaded lesson, so a click on the Summary tab afterwards still shows the
      empty summary.
    - `src/app/components/course/CLAUDE.md`: add the landing rule.
    - Leaves alone: the progress marks, the locked-content state, the lesson tabs' own
      requests, `trackProgress`.
    - verify: the shared verify; the spec covers the three cases (no summary with
      exercises redirects; a summary does not; no summary and no exercises does not) and a
      later visit to `summary` of the same lesson staying put; in the html, the line number
      of `games-link` is lower than the line number of `sidebar__material-label`.

11. **The product docs.** Not risky.
    Files: `../docs/features/courses.md`, `../docs/features/lessons-and-modules.md`,
    `../docs/features/accounts-and-login.md`, `../docs/roadmap.md`.
    - Say, in plain words with no code: where a teacher finds the join code; what the
      three visibility choices are called and what the form says about each; that a lesson
      with exercises and no summary opens on its exercises; that Games sits at the top of
      the course menu; that a wrong address shows a "Page not found" screen. Move each
      file's "Last checked against the code" date. Keep each file under about 120 lines.
    - `../docs/features/accounts-and-login.md` is 124 lines and `../docs/roadmap.md` 137
      today: reword in place there and add no more than two lines to either.
    - verify: `wc -l` prints at most 125 for the two shorter feature files, at most 126
      for `accounts-and-login.md` and at most 139 for `roadmap.md`; each file's "Last
      checked" line carries the day of the edit; none of the four holds a backtick.

12. **A handed-in exercise says so, an approved one is read-only.** Risky: it decides which
    work is sent to the server again, inside the one save queue.
    Start only when the latency plan's web app work is committed:
    `git status --short -- src/app/components/course/exercise-attempt/` prints nothing and
    `git ls-files --error-unmatch src/app/components/course/exercise-attempt/exercise-attempt.component.spec.ts`
    succeeds. If either fails, stop and tell the owner.
    Files: `src/app/components/course/lesson-exercises/lesson-exercises.component.ts`, a new
    `lesson-exercises.component.spec.ts`,
    `src/app/components/course/exercise-attempt/exercise-attempt.component.ts`, `.html`,
    `.scss` and `.spec.ts`, `src/app/components/course/CLAUDE.md`, `CLAUDE.md`,
    `../docs/features/exercises-and-submissions.md`.
    - The card's button (`lesson-exercises.component.ts:68-76`): `SUBMITTED` gives "Edit
      answers", `APPROVED` gives "View answers". Start, Continue and Revise stay.
    - The answer form keeps each exercise's state as it was when the page loaded, read from
      `mySubmission.status` in `hydrateFromExpandedExercises`, in a map beside
      `submissionIds`. An exercise whose state is `APPROVED` is locked.
    - A locked exercise: its radio buttons and its `lib-textarea` are `disabled`; the Fast
      Fill button is hidden on its tab; `updateAnswer` and `confirmFastFill` return at once;
      `saveDraft` sends nothing for it; `confirmSubmit` leaves its submission out of the
      submit calls. The progress calls after a submit keep counting it as done.
    - A line above the questions, `role="status"`: for a locked exercise, "Approved by your
      teacher. These answers can no longer be changed."; for a `SUBMITTED` one, "You
      already handed this in. Any change you make here replaces those answers."
    - When every exercise of the lesson is locked, both Submit buttons are gone and the
      header's Cancel reads "Back".
    - Server facts, read on 2026-12-14: a save writes onto the existing submission whatever
      its state and leaves the state as it is
      (`../lib4gz/src/main/kotlin/com/example/lib4gz/exercise/service/SubmissionService.kt:59-113`);
      a submit sets "submitted" from any state
      (`../lib4gz/src/main/kotlin/com/example/lib4gz/exercise/model/entity/Exercise.kt:143-148`).
      The web app is the only thing that keeps an approved exercise as it was.
    - Interface with step 13: `saveDraft` keeps its shape, an `Observable` that completes
      and never errors. Step 13 adds the failure record to it.
    - `src/app/components/course/CLAUDE.md`: add the locked rule and what Submit leaves
      out. `../docs/features/exercises-and-submissions.md`: say that approved work can be
      read and not changed, and that handed-in work can still be changed, with the form
      saying so; move its "Last checked" date.
    - Leaves alone: the save queue's order, the dirty flag's rules, the 2 second autosave,
      the teacher's submissions screen, the `NEEDS_REVISION` path.
    - verify: the shared verify; the attempt spec covers: a locked exercise's inputs are
      disabled; `updateAnswer` on it sends no save after the autosave delay; Submit with one
      approved and one draft exercise calls `submit` once, with the draft's id; a
      `SUBMITTED` exercise shows the handed-in line and stays editable; with every exercise
      approved no Submit button is rendered. The new card spec sees "Edit answers" for
      `SUBMITTED` and "View answers" for `APPROVED`.
      `grep -c "'Review'" src/app/components/course/lesson-exercises/lesson-exercises.component.ts`
      prints 0.

13. **A draft save that fails says so.** Risky: the save queue, where order decides what
    reaches the server.
    Start only after step 12 is ticked; it changes the same files.
    Files: `src/app/components/course/exercise-attempt/exercise-attempt.component.ts`,
    `.html`, `.scss` and `.spec.ts`, `src/app/components/course/CLAUDE.md`,
    `../docs/features/exercises-and-submissions.md`.
    - The form keeps the ids of the exercises whose last save failed, in one signal holding
      a `Set`: `saveDraft` adds the id in its `catchError` (`.ts:505-508`) and removes it
      when the save succeeds. It also keeps whether a save is in flight.
    - The footer line (`.html:133-135`) gains a second part with `role="status"`: "Saving…"
      while a save is in flight; "Not saved" and a Retry button while the set is not empty;
      "Saved" when the last save succeeded and nothing is dirty; otherwise nothing.
    - Retry, and Submit when the page is dirty or the set is not empty, put
      `saveAllDrafts()` on `saveQueue`. Nothing subscribes to a save outside the queue.
    - Submit (`handleSubmit`, `.ts:333-339`) opens its dialog only when the set is empty
      after its saves. Otherwise it shows the error toast "Your answers could not be saved,
      so nothing was submitted. Check your connection and try again."
    - Cancel (`handleCancel`, `.ts:260-271`): when the set is not empty after its save, the
      dialog's title is "Leave without saving?" and its text is "Your latest changes could
      not be saved. If you leave now, those changes are lost." Otherwise today's text
      (`.html:186-187`). Cancel also saves first when the set is not empty.
    - Closes a gap in today's code: a failed save of an exercise the student has left sets
      the dirty flag, the next save of the active exercise clears it, and Submit then sends
      nothing for the first one.
    - `src/app/components/course/CLAUDE.md`: add the failure record and what Submit, Cancel
      and Retry do with it. `../docs/features/exercises-and-submissions.md`: say that the
      form shows whether the answers are saved and that nothing is handed in while a save
      is failing; move its "Last checked" date.
    - Leaves alone: the queue itself (`concatMap`, not stopped when the page is left), the
      2 second autosave, the rule that an exercise with no answer is never saved, step
      12's lock.
    - verify: the shared verify; every spec already in the file still passes; new specs
      cover: a failed save shows "Not saved" and Retry; Retry sends the save again and a
      success shows "Saved"; Submit after a failed save opens no dialog and calls `submit`
      zero times; Submit saves an exercise whose earlier save failed even when the dirty
      flag is clear; Cancel after a failed save shows the "Leave without saving?" text and
      after a good save today's text.
      `grep -c 'subscribe(' src/app/components/course/exercise-attempt/exercise-attempt.component.ts`
      prints the number it printed before the step (9 on 2026-12-14): no save is
      subscribed to outside the queue.

## Out of scope

- The bell in the top bar. It stays as it is, doing nothing, until notifications are built
  as their own task (owner's decision).
- The navbar's teal and the teal text on white, which sit just under the contrast minimum
  (owner's decision: keep the colours).
- Vietnamese. The app stays in English; a translation layer is its own task.
- The shared button rule that colours every plain button white and lifts it on hover. Only
  the one invisible button is fixed here.
- Messages written by the server that carry internal ids. The web app stops showing the
  one a person meets most; rewording the rest is server work.
- The audit's lower group: one icon set, one button component everywhere, headings and
  breadcrumbs on every screen, the dashboard's layout, the profile picture's letter and
  colour, the sign-in page while already signed in, a way to recover a password, help and
  first-use guidance.
- The two games and the sign-up screens. The audit did not walk them.
- A server rule that refuses a save or a submit on approved work. Steps 12 and 13 stop the
  web app from sending one; a request written by hand still gets through. That rule is
  server work.

## Open

Nothing is open.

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
- [x] Step 10
- [x] Step 11
- [x] Step 12
- [x] Step 13

Last session 2026-12-14: the owner asked for the plan to be implemented, which accepts it. Steps 1 to 11 passed their reviewers' own runs of the verify (1122 specs after step 10); steps 1 to 4 are the broken items that can be deployed alone. Steps 3, 8, 9, 10 and 11 were each rejected once and passed on the second review; the rows are in `../harness-log.md`. Step 3 (the width case could not fail on the old table: the headless browser opens 756 px wide, under the old 768 px breakpoint) and passed after the case widened the test frame to 1024 px. Left as they are, from the reviews' optional remarks: "Course · Lib4GZ" sits on the `course/:id` route, the parent of the student layout route (the same title on every screen); on the dashboard, an error that is showing stays beside an empty box when the person clears the box and presses Enter within 300 ms, until they type again; an Undo that fails cannot be tried again, and the row is not read again after it; the material spec does not assert the address the lesson link leads to (read by hand: the same address the old click used). Seen for the first time during step 3 and not explained: the Tangerine Fisher case "fail-stop stops at the first throw" (`scenes/guard.spec.ts:66`, "the canvas, before: Expected null to be <canvas>") failed alone in 2 of about 24 full runs and passed on the rerun; 6 runs without the enrolment spec and 12 seeded runs of the two spec files together never failed, so a link to step 3's test frame resize is neither shown nor ruled out. During step 5 a second Tangerine Fisher case failed once the same way (`scenes/round.spec.ts:141`, "Cannot read properties of undefined (reading 'game')"); two replays of that run's seed passed all 1087. Full runs from step 4 on record the spec order and seed. From step 6's review: the "Join code" label carried `text-secondary`, a class defined nowhere; step 7 gave it a rule in the manage layout's stylesheet, one file more than step 7 names. Step 7 also changed how step 6's join-code case stubs the clipboard: the exercise editor's spec leaves its own stub behind, and the old way failed whenever that spec ran first. Left as they are from step 8's review: Escape while the leave question sits over the open Fast Create sheet answers Stay and also closes the sheet, losing the paste; after Leave, a navigation that then fails leaves the editor on screen with its edits no longer counted as unsaved. Step 8 names no product doc; step 11 checks whether one needs a line. Step 9 also hides the toast's icons from screen readers (reviewer's remark, taken). Left as it is from step 9's review: error messages pile up with no cap, and five of them cover much of the top of a phone screen. Step 11 passed its reviewer's own run of its verify; it also changed one sentence in the exercises doc (the editor's leave question) and three words in the enrolment doc (student for learner). For the owner, found by step 11's review: step 6's message in the empty student list, "No students yet. Share the join code shown under the course title.", almost never shows, because the list always holds the teacher who made the course; it is built as the plan says. Step 10 was rejected for a landing that still fired after the person had left the lesson screen; the landing now does nothing once the screen is gone or while another navigation is running. Nothing of this plan is committed.

Last session 2026-12-15: the owner said to continue because the latency plan's web app work is implemented, and committed it during the session (`ba4cb74`), so step 12's start check holds. Step 12 passed its reviewer's own run of the verify on the first review (1131 specs, build, `check-docs.sh`, two mutation runs); the task was paused once by the owner in the middle and resumed with the same coordinator. Left as they are from step 12's review, all optional: a lesson whose only handed-in work is approved, with the rest unanswered, still shows Submit, and confirming it goes back with no message; the Submit dialog's unanswered list counts an approved exercise's blank questions; an approved written answer shows at the disabled opacity, under the contrast minimum; the lock is read once when the page loads, so an approval given while the page is open is not seen (only a server rule closes that, Out of scope); `../docs/roadmap.md` does not say approved work is read-only. Step 13 passed its reviewer's own run of the verify on the first review (1143 specs, build, `check-docs.sh`, the `subscribe(` count still 9, three mutation runs). One existing case of the attempt spec changed besides its status-line selector: it asserted that Submit opens its dialog after a failed save, the behaviour step 13 removes, and now expects no dialog (reviewer: the honest reading). Choices made while building step 13, kept by the reviewer: Cancel with a failing save saves every exercise; Retry decides at its turn in the queue; the Cancel dialog's text follows the record while it is open; a Submit decided after the page is gone shows nothing. Left as they are from step 13's review, all optional: the save line is taken out of the page while blank, so a screen reader may miss a "Saving…" that follows a blank state; pressing Retry removes the button and keyboard focus falls to the page; the confirm of Submit still runs outside the save queue, as before the step. The session running the plan added one sentence to `../docs/roadmap.md` (approved work read-only, the save line; 140 lines) and moved its date, because the two steps name only the features doc. Every step is ticked and every lasting rule sits in a module `CLAUDE.md`. Steps 1 to 13 are uncommitted in the working tree; the owner decides the commit and the deploy, and deletes this file.
