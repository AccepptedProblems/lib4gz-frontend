# course (student screens)

Owns: the course shell with its sidebar, the lesson tabs (summary, exercises, submissions),
the exercise attempt screen, and the Games page `course-games/` with the sidebar row and
front page button that open it (a game itself lives under `app/games/`).

## Rules

- Child screens get their data by injecting the parent component (`CourseLayoutComponent`,
  `CourseLessonComponent`). They work only as its routed children and make no requests of
  their own for the course, the enrollment or the modules. The layout renders its outlet
  only after it has loaded.
- `exercise-attempt` is routed outside the layout so it has no sidebar. It cannot inject the
  layout and loads what it needs itself.
- The lesson number ("1.2") is positional and travels only as the `prefix` query param.
  Every navigation into a lesson or the attempt must pass it, and tab links keep
  `queryParamsHandling="preserve"`.
- `?exercise=<n>` is an index into the lesson's exercises sorted by `orderIndex`. The
  exercise list and the attempt screen must sort the same way.
- A person with a non-ACTIVE enrollment (PENDING, REJECTED, INACTIVE) is locked out of course home and of the sidebar's lessons and Games link: the layout's
  `isTeacher` is true only for an ACTIVE teacher row, and course home shows "Access Restricted" with the status word
  ("Enroll Now" only when there is no enrollment at all).
- "Teacher" means two things. In these screens it is the enrollment role in this course.
  Fast Fill uses the platform role of the signed-in user.
- Progress counts only lessons with `exerciseCount > 0`, the same denominator as the
  server. A lesson is complete when the server says so or the local store does. Progress is
  hidden for the course's teacher and for locked content, and a teacher's visits and
  completions are not recorded.
- Celebrations fire only when something becomes complete during the session, never on load.
- The attempt's autosave is one stream debounced by 2 seconds with one dirty flag for all
  exercises.
- Every save of the attempt runs through its one queue (`saveQueue`, `concatMap`): the
  autosave, a tab switch, Cancel and Submit. Never subscribe to `saveDraft` outside it. A
  save reads the answers when it starts, not when it was asked for, and sends every answer
  of its exercise.
- The queue is not stopped when the page is left: a save in flight or queued still goes
  out, and a queued Cancel does not navigate once the page is gone.
- A save of the active exercise clears the dirty flag when it starts, a failed save sets it
  again, and a save of any other exercise leaves it. An exercise with no answer is never
  saved, except by the one draft save a photo asks for when its exercise has no submission
  yet.
- A tab switch, Cancel, Submit and Retry decide after every earlier save has answered. The
  tab switch saves the exercise it leaves if the page was dirty at the switch or is dirty
  when its turn comes. Cancel, if a save is failing, saves every exercise one after another;
  else, if dirty, saves the current exercise; then shows its dialog. With nothing dirty and
  no save failing it leaves. Submit, if dirty or a save is failing, saves every exercise one
  after another; it then shows its dialog only when no save is failing, and otherwise shows
  an error toast and submits nothing. Retry saves every exercise one after another if a save
  is still failing, and otherwise does nothing.
- The attempt records failed saves in `failedSaves`, the ids of the exercises whose last
  save failed: a failed save adds its id, a successful one removes it. A failed save is
  never sent again by itself; only Retry, Cancel, Submit, a tab switch or a new edit's
  autosave sends it. The footer beside the answered count says "Saving…" while a save is in
  flight, "Not saved" with a Retry button while a save is failing, "Saved" when the last
  save that answered succeeded and nothing is dirty, and nothing otherwise. The Cancel
  dialog reads "Leave without saving?" while a save is failing.
- A mark on the attempt belongs to the text it was given for. Every place that writes an
  answer hides that answer's mark when the text differs, and only a save's answer shows it
  again, if the text is still the one that save sent. A photo sent or removed hides the
  exercise's marks until the page is loaded again, whatever a later save answers and even if
  the photo call fails. The teacher's comment stays through all of it.
- Submit saves drafts first, then submits only the exercises that have a submission and are
  not locked. The progress marks after a submit still count a locked exercise as done.
- The attempt keeps each exercise's submission state as it was when the page loaded
  (`loadedStatuses`) and never reads it again while the page is open. An exercise that was
  `APPROVED` then is locked: its inputs are disabled, Fast Fill is hidden on its tab,
  `updateAnswer` and `confirmFastFill` change nothing, and `saveDraft` sends nothing for it.
  When every exercise is locked, both Submit buttons are gone and Cancel reads Back.
- An `OPEN_ANSWER` exercise's text is the answer to its one built-in question and saves like
  any text. Its photo uploads never enter `saveQueue`: they run beside it, at most two at a
  time across the page, in the order picked. An upload starts only once the exercise has a
  submission id; with none, one ordinary draft save goes through the queue first (sending no
  answer if there is no text), shared by every photo waiting on that exercise, and its id
  goes into `submissionIds` so Submit hands in a photo-only exercise. That draft save is
  skipped if the page is gone when its turn comes, and its failure is shown on the photo
  tiles, not in `failedSaves`, unless it carried text.
- A photo's shrinking has 60 seconds, then reads as unreadable. A preparing or failed tile
  has Remove; an uploading one does not.
- The upload bar needs `HttpClient`'s default XHR backend: `withFetch()` in `app.config.ts`
  would drop the upload progress events with no error.
- An `OPEN_ANSWER` exercise counts as answered with text or at least one uploaded photo; a
  photo preparing, uploading or failed does not count. The limit of 5 counts uploaded photos
  and every tile, a failed one until it is removed.
- Submit, at the click and again on the dialog's confirm, refuses with "Photos are still
  uploading." while a photo is preparing or uploading, before anything is queued.
- Leaving the page aborts every upload and drops its tiles and files; nothing of an upload
  writes to the page after that. A tab switch cancels nothing.
- The exercise card's button reads Start with no submission, Continue for `DRAFT`, Edit
  answers for `SUBMITTED`, View answers for `APPROVED` and Revise for `NEEDS_REVISION`.
- A lesson with exercises and no summary opens on its Exercises tab: once per loaded lesson,
  when the active tab is `summary`, the lesson screen replaces the URL with `exercises`. A
  later click on Summary stays there. A teacher gets the same landing. It does nothing once
  the screen is gone or while another navigation is running.
- A lesson tab skips its request when the lesson payload says there is nothing to load
  (`hasSummary` false, `exerciseCount` 0).
- The Exercises tab reads its list through the cache only for the course's teacher. A student's
  read always goes to the network: each row carries the reader's own `mySubmissionStatus`, and the
  list is cached under EXERCISE, which a save or submit never moves (a draft save moves no token,
  a submit only SUBMISSION). A teacher's own status on that list can be stale.
- `app-review-answer` (`review-answer/`) is the one place a teacher marks or comments on an answer. Its host decides
  `canMark`: the hand-in is `SUBMITTED` or `APPROVED` and `hasAnswer` (`review-answer/has-answer.ts`) is true. On
  `answerChange` the host replaces its copy of that answer; on `stale` it reads the answer and its photos again,
  past the cache.
- Marks go out only through `AnswerMarksService`: one request at a time for each answer, then the last press made
  meanwhile. It outlives the card, so a press waiting when the card goes away is still sent. The outputs reach a host
  only while its card shows that answer. At sign-out (`SIGNED_OUT`) every waiting press and everything held is
  dropped, and the late reply to a request sent before it changes no state; a mark that failed still shows its toast.
- A press carries the `answeredAt` of the answer on screen when it was made, never a later one. When a comment's
  reply shows that the student changed the answer, the card keeps the comment only and emits `stale`: the new
  `answeredAt` comes with the host's read, together with the new text and photos.
- Two copies of an answer are ordered by `answeredAt`, then `updatedAt`, and the older one is ignored. This needs the
  server's mark and comment replies to carry the `updatedAt` of their own write.
- The Games page (`games`) and every game (`games/<slug>`) are children of the layout beside
  `course-home`, so a game injects the layout for the course id and the modules. The
  layout's `gamesActive` marks the sidebar row on both; its `inGame` is true only inside a
  game and switches the layout to the full viewport height, because the navbar is hidden
  there and not on the Games page. The row and the course-home button show only to an
  active enrollment on unlocked content.
- The Games page renders one card per entry of `app/games/games.ts` and nothing per game:
  no number, no server call.

## Gotchas

- The summary is bound with `[innerHTML]` through `LinkifyPipe`, which bypasses Angular's
  sanitizer. Whatever HTML the server returns is rendered.
- Load errors on the lesson, the exercises tab and the submissions tab are swallowed and
  show a blank or "No exercises". Only the summary tab shows an error line.
- The layout height is the viewport minus a literal 64px navbar.
- The lesson route carries `pageWidth: 'wide'` and `pageFill: true`. Its title and tab bar
  stay put through a chain of `height: 100%` from the layout's content area down (the page
  column, `course-lesson`'s `:host`, `.lesson-content`); `pageFill` is what keeps the column's
  link. Game routes carry `none`, so the column does not break a game's height.
- A locked course blocks lesson clicks in the sidebar. Nothing in the client blocks a direct
  lesson URL; the server refuses the data.
- On the submissions tab an `OPEN_ANSWER` card opens the drawer on its built-in question; it has no question list. The
  first photo that fails to load reads the lesson's submissions once more without the cache (`listByLesson` with no
  `courseId`), once per lesson loaded; the cache keeps the old links. The card's `stale` does the same read every time. A re-read that fails says so in a
  toast.
- Only MULTIPLE_CHOICE, TEXT_ANSWER and OPEN_ANSWER exercises render an answer input.
- Photo thumbnails use the attachment's view link, which works for 6 hours; a page left open
  longer shows broken thumbnails until it is reloaded.

## Verify

`course-lesson/course-lesson.component.spec.ts`: the landing (redirect, no redirect, a later visit to Summary).
`course-games/course-games.component.spec.ts`: one card per games-list entry, one named Tangerine Fisher, Play
navigates. `exercise-attempt/exercise-attempt.component.spec.ts`: the save queue (one
save at a time, answers typed during a save, the dirty flag, Submit and Cancel waiting,
failed saves, saves after the page is left), the failure record (Not saved and Retry, Submit refusing while a save fails, the Cancel dialog's text, the footer's Saving and Saved) and the lock (disabled inputs, no save, Submit
leaving an approved exercise out, the handed-in line, no Submit when all are approved) and the
Open answer tab (the one draft save before the first upload, uploads outside the queue and two
at a time, the limit, refusals and Retry, Remove and the time limit on a preparing photo,
Submit during an upload, leaving the page, the
locked and photos-off tabs, the answered count) and the options and teacher remarks (option shapes, Right and Wrong
badges, the comment as text with its line breaks, under an open answer's photos, on an approved exercise), and when a mark shows (`when a mark shows`: hidden by a change, a late or failed save answer,
two saves queued, across two exercises, changed back, Fast Fill, photos).
`lesson-submissions/lesson-submissions.component.spec.ts`: an Open answer card and its direct drawer (also opened again by one click after it was closed), which entries get mark buttons, a saved mark kept when the drawer is opened again, the one re-read after a failed photo, never a second, the reads after a changed answer (cache-free, the running one cancelled, a failed one said in a toast), and an answer for a lesson already left dropped.
`review-answer/review-answer.component.spec.ts`: the order of marks, a comment crossing a mark, sign-out, and the answer card (text, photos and viewer, mark buttons, comment editor, focus).
`review-answer/has-answer.spec.ts`: which answers can be marked.
`lesson-exercises/lesson-exercises.component.spec.ts`: the card button's label for each state, and against the real cache a student's list read again from the server after a submit, a first save and a failed submit, and a teacher's served from the cache, `myMarks` and the review asked for a student only, the marks and comments on
the meta line, and the review card (absent, failed, or answering after the lesson changed). No other screen here has a spec: the sidebar
row, the front page button and the old `race` address's redirect are checked by using them.
