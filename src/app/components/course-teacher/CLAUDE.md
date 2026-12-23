# course-teacher (manage screens)

Owns: the teacher's area under `/course/:id/manage`.

Kept in both repositories: the bank's limits in `../contracts/lightning-kart.md`, the quiz
limits in `../contracts/tangerine-fisher.md`, both paths from this repository's root. Read the
one that applies before changing a limit here.

Live screens: `manage-layout/`, `course-material/`,
`course-management/lesson-detail-management/`, `course-management/enrollment-management/`,
`exercise-editor/`, `submissions/` (the lessons with hand-ins at `manage/submissions`, a sidebar row
"Submissions"; one lesson's students at `submissions/lesson/<lessonId>`, with the tabs kept in `?view=` (`questions` is By question, anything else By student); one student's
lesson at `.../student/<userId>`, which hosts the answer card of `components/course/review-answer/`), `game-questions/` (the course's bank of questions for every game, a sidebar item of the
layout, routed at `manage/game-questions`; `manage/race-questions` redirects to it),
`fisher-quizzes/` (Tangerine Fisher's quizzes: the list at `manage/fisher-quizzes`, a sidebar row "Fisher Quizzes",
and one quiz's editor at `manage/fisher-quizzes` plus a quiz id, a full screen with no sidebar).

Dead code, not routed or imported anywhere: the stubs in `enrollment/` and `enrollment-requests/`.
Editing them changes nothing on screen.

## Rules

- The route's `roleGuard` does nothing. Only the server stops a non-teacher.
- Unlike `components/course/`, the child screens here do not inject the layout. Each loads its own data
  from the inherited `id` param.
- The exercise editor and the quiz editor are routed outside the layout and hide the navbar through
  `hiddenRoutePatterns` in `src/app/app.component.ts`.
- `manage-layout/` puts its outlet in the page column; the page for one lesson
  (`course-management/lesson-detail-management/`) is reading width, its other screens wide. The exercise editor sits in the bare frame
  (`components/layout/bare-layout/`) at reading width. The quiz editor has no page column: it
  keeps the whole window, and its question column and empty card take `--page-width-reading`
  and carry `data-page-width`.
- Creating an exercise needs `?lessonId=`, set by the lesson detail screen. Without it the
  save stops.
- The editor's save compares `JSON.stringify(meta)` against `originalQuestions`, a shallow
  copy that shares each `meta` object. Always replace `meta`; a change made in place is
  not sent.
- Saving an edit is two calls, the exercise then the question changes, with no rollback.
- Fast Create parses through `shared/utils/fast-create.ts`. Fast Fill in
  `components/course/exercise-attempt/` uses the same file but its own rule, `splitAnswers`:
  only `1.` and `1)` start an answer there, and a change to `NUMBERED` does not reach it.
  The prompt Fast Create copies lives in `shared/utils/fast-create-prompts.ts` and must
  describe the format that parser reads.
- A multiple-choice question may have no correct option. The radio toggles off when the
  marked option is clicked again, and nothing pre-marks the first option.
- The game questions page reuses that parser but refuses a question, one by one, with a
  warning: no text, no right answer, a mark on an option after the fourth, fewer than two
  options, an empty option, text over `MAX_TEXT_LENGTH`, an option over `MAX_OPTION_LENGTH`, the
  same option twice, and anything past `MAX_PER_ADD` in one Add. Refused questions stay in the
  paste box, rebuilt and renumbered from 1. A question with more than `MAX_OPTIONS` options and
  its mark inside the first four is cut to four and added. Those four constants copy the
  backend's, and `MAX_OPTIONS` the length of the game's `C.ui.cards.fill`.
- The page has no Save, no header Cancel and no unsaved-changes dialog. It holds the picked
  module's loaded rows and changes them only after the server answers: an Add is one POST for
  the picked module, the drawer's Done is one PUT, a delete is one DELETE after the dialog. A 404
  on a delete or on Done removes the row. One `busy` flag locks Add, Done, delete, the paste box,
  the picker and the drawer's closing while a call is out.
- The list is the picked module's rows only: the first 20 on every module change (a `?module=`
  landing too), then Load more appends 20 while a cursor is held; there is no Previous. The
  picker's labels come from `questionCounts`, read again after every Add, delete, move to another
  module and 404 on a row; a failed re-read leaves the labels. An Add's rows join the list only
  when no cursor is held (every page loaded); otherwise they show when their page loads. A delete
  or move removes the row locally and renumbers nothing. A page answer for a module no longer picked is dropped (a token per list). Add waits
  while the first page loads or a Load more is out, and Load more waits while a write is out. Done and Delete do not wait for a Load more:
  the cursor is the last row's sort values and rows are matched by id. With no row
  loaded and a cursor held, the list shows Load more, not the empty message.
- The module picker scopes both the list and the paste; `?module=<id>` picks the module first.
- A stored question with five or six options shows them all in the drawer and cannot be saved
  until it has four. Done runs the same text, option and length checks before it sends: empty
  text, an empty option, `textFault` (text, option length, a repeated option) and `MAX_OPTIONS`.
- Status and paste warnings share one `aria-live="polite"` block. Two equal statuses in a row
  differ by a trailing no-break space, or the second is not announced. When a row leaves the
  list, focus moves to the next row, else the previous, else the picker.
- "Copy AI prompt" is `gameQuestionsPrompt()` in `shared/utils/fast-create-prompts.ts`. It must
  describe what this page's parser and its four-option rule accept.
- Screens change their state only after the server succeeds. The exceptions are a
  drag-and-drop reorder in `course-material/` (the row moves at once, the server's answer
  then sets the order, and a failure puts the old order back) and the whole quiz editor (below).
- A reorder sends the full ordered id list of the course's modules or of one module's
  lessons. Each module's lessons are their own drop list, not connected to the others; the
  backend cannot move a lesson to another module.
- Rows drag only by their handle. Dragging is off while a title is being edited or any save
  is in flight. Collapsing or deleting a module ends a lesson edit inside it, or the hidden
  edit would keep every handle locked.
- The handles are buttons, so the keyboard can reorder: arrow up or down on a focused handle
  moves the row one place through the same reorder call. They are never `disabled` (that
  would drop focus mid-save); a locked handle ignores the keys.
- A reorder's answer only sorts the rows on screen. Rebuilding them from it would undo an
  add or delete that finished while the save ran.
- The delete dialogs for a module, lesson or exercise read the item with
  `?expand=submissionCount` and keep Delete disabled until that count arrives or fails. Their
  sentences come from `shared/utils/delete-warning.ts`.
- The enrollment screen loads its own list, 20 a page, in the server's order (newest request first), with Previous and Next
  and no total. The state tag sends one `status`; All sends none. The search box is sent 300 ms after the last keystroke.
  A search or tag change returns to the first page. Approve, reject, a role change and a removal read the shown page again;
  approve, reject and a removal also read the course again with `pendingCount` for the Pending tag's number. An emptied page
  that is not the first steps back one page. A failed Next or Previous undoes the move, keeps the rows and shows the error.
  A rejected or inactive row has Approve before its icon buttons. A removal keeps the row as Inactive (the server does not delete it), and an inactive row has no Remove button. A reject's toast carries Undo, which sends the status back to
  `PENDING` through `update` and never calls `approve` (that would enrol the student); an approve or a removal of the row
  ends that Undo. Approve, reject and Undo hold the row's id in `sending`: its buttons show loading and a second click
  returns at once. They are not cancelled when the screen closes.
- The quiz list page has no Save: a create and a delete is one call behind `busy`, and the list changes after the
  server answers. It reads 20 quizzes a page, in the server's order, with Previous and Next and no total
  (`CursorPager`; no pager while everything fits on one page). A delete reads the shown page again, and a page left
  empty that is not the first steps back one page. A create opens the new quiz, so it reads nothing. A failed
  first read shows the error with Retry; a failed later read keeps the rows and puts the pager back.
- The quiz editor holds every question on the page and the server follows. A question is sent only
  when `formFault` (`fisher-question-form.ts`) finds nothing: `SAVE_DELAY_MS` (800) after its last
  change, when another question is chosen, and when the page is left. An unfinished one is never sent.
- Every editor call (add, update, delete, reorder, copy, rename) goes through one `CallQueue`
  (`fisher-call-queue.ts`): one call travels at a time, in order, and each step reads the page when its
  turn comes, so a change made while its question travels is sent after it with the latest content.
  Inputs are never disabled by a call. A save step is queued once per question while it waits. The
  queue closes when the page is destroyed: the saves waiting (add, update, reorder, copy, rename) are
  dropped, but a step marked `cleanup` (a confirmed delete, an orphan's delete) is still sent, and no
  answer touches the page after that.
- The quiz title follows the questions' rules: kept on each keystroke, checked by `titleFault`, sent
  `SAVE_DELAY_MS` after the last one, at once when the field is left, and on leaving. It counts as not
  saved, with the server's sentence and a Retry under it when refused.
- A question has a page `key` for life and a server `id` that is null until its first add lands. Deleted
  before that, it goes with no call; if its add was travelling, the id in its answer is deleted as soon as
  the add lands, ahead of every waiting call (`pushFront`), so a full quiz never holds 51. That delete is
  sent even when the page was left meanwhile.
- The delete dialog closes on Delete. A saved question then shows "Deleting…" until its DELETE lands;
  a failure puts it back with the sentence. The picker closes at any time; a copy already sent still
  lands or fails in the queue. A copy that lands closes only the sheet it was sent from, not one opened
  since. A copy that fails while that sheet is open shows in it; otherwise the page shows it with how many
  questions were not copied, and leaving asks until it is dismissed or a copy is sent again.
- A failed delete, a failed reorder, an orphan's failed delete and a copy failed out of its sheet each show
  one notice on the page, with Dismiss. One kind's success never takes another's away. Besides Dismiss,
  the delete notice goes when the next delete is confirmed, the reorder notice when a reorder succeeds,
  the copy notice when the next copy is sent; the orphan notice is only replaced by the next orphan
  failure.
- The server puts an added or copied question last. Whenever the saved ids in the page's order differ
  from the server's order, a reorder of every saved id follows; unsaved questions keep their place on
  the page. A refused reorder puts the saved questions back in the server's order.
- A refused or failed save marks the question "Not saved" with the server's sentence and a Retry;
  nothing is retried by itself, but a new change to it is a new save. A 404 on an update clears its id,
  so Retry adds it again. A 404 on a delete drops the question. "Retry all" beside the save state shows
  when more than one question or the title failed.
- An add whose answer is lost and is then retried can leave a duplicate on the server: the server has no
  idempotency key. A reorder is then refused until the page is reloaded.
- Unsaved, unfinished and failed questions count toward the 50. Leaving the editor (Done, the back
  arrow, any navigation) runs the route's `canDeactivate`, which sends what it can, waits for the queue
  at most `LEAVE_WAIT_MS` (8 seconds), then asks once if anything is still not saved or still on its
  way, a copy failed, or the Fast Create box still holds text. A call that fails during that wait keeps the
  page without asking, its failure in sight; leaving again asks or goes. A failed save of a question whose
  confirmed delete waits does not count. There is no HTTP timeout. Closing or reloading the tab warns
  through `beforeunload` while anything is not saved, a call is out, a copy failed, or the Fast Create box
  holds text. Nothing is kept in local storage: a reload loses unsaved questions and an unsaved title.
- Under 768 px every touch target of the editor is at least 44 by 44. The shared buttons are raised
  through `::ng-deep` in the editor's stylesheet.
- The quiz editor has its own text sizes: the question box (`.sheet__text`) is
  24/28, and 20/24 at 992 px and below; the title box is 20/24 at 600; the two buttons of the
  list's strip under 768 px (`add__toggle`, `add__fast`) are 12/18 at 600 in a 96 px column.
- Both kinds' answers stay in a question's form, so switching kind and back restores them; only the
  shown kind's fields are sent.
- Removing a choice question's marked answer card leaves none marked, which stops the save. The mark
  never moves to another answer.
- The quiz limits live twice: in `fisher-quizzes/fisher-quiz-limits.ts` and in the backend's Fisher
  quiz service (its `fisher` package). They are title 100, text 1,000, option 200, accepted answer 200,
  2 to 4 options in a choice question, 1 to 10 accepted answers, 50 questions, and time 5 to 120 with 20 by default. The pages
  refuse a broken rule before sending, in the server's own sentence, and still show the server's
  sentence when it refuses anyway. A change to one needs the same change to the other.
- A 404 on a copy, while its sheet is open, reads the counts and the open module's first page again, clears the ticks and says so.
- The quiz editor's cards drag only by their handle, and the arrow keys on a handle move a card. The
  list is a column, and under 768 px a horizontal strip, so the drop list's orientation follows a
  media query.
- The quiz editor's picker reads nothing of the bank until it opens. It then reads the modules and
  `questionCounts` and shows one module at a time (the first with questions), 20 a page with Load more.
  Ticks are kept by id across Load more and module changes; the copy sends every tick, in the order
  ticked. It copies bank questions in with one call through the queue. A bank question with fewer than two or more than four options is greyed with its reason; ticking stops at the
  places left (50 less the questions on the page).
- The quiz editor's Fast Create reads one paste for both kinds through `splitNumbered` and
  `parseMultipleChoiceBlock` of `shared/utils/fast-create.ts`, in `fisher-quiz-paste.ts`. A block with
  lettered options is a choice question: two to four options, one marked `*`. A block without them is a fill
  question: a `___` blank, then a line starting with `=` that lists the accepted answers split by `|`,
  so an accepted answer cannot hold `|`. A block's first line is its text, except that a block whose
  first line is option a with option b next is refused as having no question text. Options written
  `(a)` are not read, so such a block is refused as a fill question with no blank.
  A refused block stays in the box, renumbered from 1, with a warning naming its new number; one with
  more than four options and its mark in the first four is cut to four. What does not fit under 50
  stays too. The lines before the first number and every code fence line (`unreadLines` of
  `fast-create.ts`) stay at the top of the box, exactly as typed, with a warning: after an Add every
  non-blank line of the paste is in a question added or still in the box, but for the options a cut drops.
  When nothing is added the box keeps exactly what was typed, and a paste with no numbered line says how
  to number. A Clear shows while the box holds text; it empties the box, its warnings and its status. The rest are added last with the default time, through the queue. In an
  empty quiz the list's Fast Create focuses the paste box in the centre instead of opening the sheet.
  The prompt and the placeholder are `fisherQuizPrompt()` and `fisherQuizPlaceholder()` in
  `shared/utils/fast-create-prompts.ts`, and must describe what `fisher-quiz-paste.ts` reads.

## Gotchas

- The sidebar's Submissions number is the layout's own read of the course's review lessons, made when the layout starts and
  again on each arrival at a `submissions` address, not when a mark is set. A failed read shows no number. The Submissions
  page reads the same call itself.
- The student review screen never reads again after a mark or a comment: it moves "left to review" itself, by its own
  `needsMark` (handed in, has an answer, no mark, `answeredAt` above 0), which must stay the server's rule.
- Its re-read (the card's `stale`, or once per student for a broken photo) keeps the review, the text typed in the
  review box and, of each answer, the newer copy (`answeredAt`, then `updatedAt`).
- Previous and Next keep the student screen and change its `userId`, so a save or a mark can answer after the teacher left
  a student and came back. While a review save is out, that student's box shows the text sent and is locked while
  that screen stays open. A save that
  answers during the read of its student wins over that read's review; a read sent after the answer is taken as it is.
  A first read takes from `AnswerMarksService.newest` any answer newer than its own, and moves "left to review" by it.
- By question (`submissions/submissions-questions.component.ts`) asks for no student list; a switch back to By student
  reads the lessons and both lists again.
- Its "to mark" and comment numbers come from one read of the questions and then move on screen, by its own `needsMark`
  (no mark, `answeredAt` above 0), which must stay the server's rule. Every copy of an answer, read or saved, goes
  through `take`, which counts it against the copy last counted; a mark answered after its question was left arrives
  through `AnswerMarksService.events`. The tally never moves.
- Its re-read (`stale`, or once per chosen question for a broken photo) replaces the answers with the first page, and
  Load more is locked meanwhile: the cursor held belongs to the old list. An answer the student has emptied is no longer
  sent, so its question's numbers stay until the questions are read again.
- Review text not yet saved is dropped without a question by Previous, Next and leaving the screen.
- The sidebar's pending-requests badge is the layout's own number from the course read (`pendingCount`), loaded once. It does not
  change when the enrollment screen approves or rejects.
- The exercise editor asks before every way out while its edits are not saved: the routes'
  `canDeactivate` calls its `canLeave`, which opens the one unsaved-changes dialog. Its own Back
  and Cancel only navigate and never ask themselves, or the question would come twice. A save
  clears the dirty state before it navigates; a failed save stays dirty. Closing the tab warns
  through `beforeunload`. The game questions page has none: nothing on it waits unsaved.
- Switching an exercise from multiple choice to text wipes every option, after a
  confirmation.
- An Open answer exercise has no question list in the editor: the server keeps its one question, and the editor
  neither shows nor sends it. Create sends title, type and `settings: { allowPhotos }`, no questions; an edit sends the loaded settings with
  `allowPhotos` replaced, and no question call. The type of a saved exercise cannot move into or out of Open answer.
- The course edit form saves the title and description only.
- Load failures are swallowed in lesson detail alone, which renders nothing. Course material,
  enrolment and the game questions page show an error with Retry.

## Verify

Eleven screens have specs: the quiz list, the quiz editor, the manage layout, game questions, the
exercise editor, course material, enrolment, the lesson detail's delete dialog and the Submissions page (`submissions/submissions-lessons.component.spec.ts`: rows,
tags and links, no hand-ins, the failed first load and Retry). `submissions/submissions-lesson.component.spec.ts`: the two
lists and their rows, the not-handed-in line, an empty list, `?view=`, each list's Previous and Next, a failed Next or
Previous, an emptied page, a page read cancelled by a change of lesson, the failed first load. `submissions/submissions-questions.component.spec.ts`
(widens the test page, which headless opens under 768 px): the list, `?q=`, the tally, Load more, the phone layout and
its arrows, the numbers after a mark and a comment, a mark answered after its question was left, the newest copy from the
marks service, both re-reads and a failed one, reads for a question already left, both Retries, no questions, a failed
lessons read, the switch back to By student. `submissions/submissions-student.component.spec.ts`: the order of exercises, the right
answer, drafts, Previous and Next, a read for a student already left, "left to review" after a mark, the re-reads, the
review box (save, remove, the limit, a refusal, a save that answers after moving on), a review save and a mark each
crossing a read of the same student, in both orders, and a 404. The quiz list's covers every call, each refusal, the title limit, Previous and Next, and the re-read after a delete. The quiz editor's
(with its parts, the queue, the checks and the paste reader) covers the 800 ms delay, the order of calls, a change during a
save, a failed save and its Retry, an unfinished question never sent, leaving and closing the tab, reorder with an unsaved
question and its rollback, the real drag and the arrow keys, Duplicate, adding and removing answer cards, Delete saved and never saved, a delete racing its add
(also in a full quiz, and its DELETE failing), the picker (closed while a copy waits), the limit of 50, the title saved like a
question, a call that never answers, Done pressed twice while leaving waits, a call failing while leaving waits (save,
delete, reorder, rename, copy; not a save of a question being deleted), the page destroyed with calls waiting (saves dropped, a confirmed delete and an orphan's delete still
sent, no timer left), the notices and Dismiss, a copy failing after its sheet closed, a copy landing after the sheet was
opened again, Retry all, the touch targets under 768 px, the empty quiz, each limit at and past its edge, and Fast Create
(both kinds, each refusal, two and three options, the first line as text, the cut to four and at 50, the text before the first number kept on
top, every pasted line accounted for after an Add, a paste kept exactly when nothing is added, text left in the box
asking on leaving and on closing the tab, Clear, the prompt copied and its example parsing clean, a failed add in the middle). The manage layout's covers the sidebar rows and the active one, and the Submissions row's number: a failed read, the re-read on arrival, a switch of course, an older read overtaken.
The game questions spec covers the paste, its refusals and the four-option
cap, the module picker, the drawer's Done, the delete, the 404 cases, the calls locked while one
is out and the failed first load. The exercise editor's covers the type box's shown kind (on a loaded edit of each kind, after a change by the page, picked by hand), the Open answer cases (create with the photo box ticked and unticked, the locked type box, the box counting as an unsaved edit for the leave question, an edit sending title and settings with no question call), Fast Create (the paste, the
hint, the prompt copy, the placeholder, saving with no correct answer, the radio toggle) and the leave question (a link
and the browser's Back waiting on it, Stay, Leave, Back after a Stay landing on the page before, leaving clean or after a save, a failed save still asking, Back and
Cancel asking once, a second ask, the page closed while it asks). Course
material's covers reorder (the request, a drop in place, the lock, the rollback, real pointer
drags on the handle and the title, the arrow keys, an add during a save), the module and lesson
delete dialogs and a failed first load. Enrolment's covers a failed first load and Retry, each tag's `status`, the Pending number and its hiding, Next and Previous with their cursors, the debounced search returning to page one, approve, reject and removal re-reading page and count, an emptied page stepping back, reject's Undo (one update, never approve; twice, after a tag change, after an approve, failing, after the screen closed), two clicks sending one request, a row free while another is sent, Approve on a rejected row, an inactive row's buttons, the Remove dialog's sentence and the Member removed toast, the server's sentence on a refused approve or reject, and a stale answer dropped. The manage layout's also covers the badge's number from the course read, and Copy invite link (the address copied, the fallback to text when ClipboardItem is missing or throws, the server's sentence, the blocked-clipboard sentence, the button free again after a success and a failure).
The lesson detail's covers the delete dialog: the photos sentence shown with submissions or an unknown count and left out with none, and no question sentence for an Open answer exercise.
