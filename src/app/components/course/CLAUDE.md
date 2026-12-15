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
  saved.
- A tab switch, Cancel and Submit decide after every earlier save has answered. The tab
  switch saves the exercise it leaves if the page was dirty at the switch or is dirty when
  its turn comes. Cancel, if dirty, saves the current
  exercise and then shows its dialog, and otherwise leaves. Submit, if dirty, saves every
  exercise one after another, then shows its dialog.
- Submit saves drafts first, then submits only the exercises that have a submission.
- A lesson tab skips its request when the lesson payload says there is nothing to load
  (`hasSummary` false, `exerciseCount` 0).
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
- The attempt screen reads `question.meta.options` as strings. The exercise editor saves
  them as `{ text, isCorrect }` objects. The two disagree today.
- Load errors on the lesson, the exercises tab and the submissions tab are swallowed and
  show a blank or "No exercises". Only the summary tab shows an error line.
- The layout height is the viewport minus a literal 64px navbar. `course-lesson` centres its
  column with a literal 312px (280 sidebar plus 32 padding).
- A locked course blocks lesson clicks in the sidebar. Nothing in the client blocks a direct
  lesson URL; the server refuses the data.
- Only MULTIPLE_CHOICE and TEXT_ANSWER exercises render an answer input.

## Verify

`course-games/course-games.component.spec.ts`: one card per games-list entry, one named Tangerine Fisher, Play
navigates. `exercise-attempt/exercise-attempt.component.spec.ts`: the save queue only (one
save at a time, answers typed during a save, the dirty flag, Submit and Cancel waiting,
failed saves, saves after the page is left). No other screen here has a spec: the sidebar row, the front page button and
the old `race` address's redirect are checked by using them.
