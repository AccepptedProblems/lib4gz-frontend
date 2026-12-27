# By question: pick any question without losing your place

Status: DONE 2026-12-26, not committed

## Why

On the Submissions screen, By question, the list of questions and the answers scroll as one page.
In a long lesson the teacher scrolls down to reach a question, presses it, then scrolls back up
to read its answers. On a phone there is no list at all: only Previous and Next, so question 15
is fourteen presses away.

The goal: see and review any question's answers with as few actions as possible.

## Behaviour

| Where | Today | After |
| --- | --- | --- |
| Desktop, picking a question | Scroll down, press, scroll up | Press. The list stays on screen and scrolls on its own beside the answers. |
| Desktop, after picking | The page stays where it was, often far below the answers | The answers start at the top of the screen. |
| Desktop, long exercise title | Fills up to seven lines of the list | Two lines, then "...". The full title is in the question's card, as today. |
| Phone, picking a question | Previous or Next, one at a time | Press "Question 3 of 24" to open the list, press a question. Two presses for any question. |
| Phone, deep in the answers | Scroll up to reach Previous and Next | The bar stays at the top of the screen while the answers scroll. |
| Phone, the list | None | The desktop list, with "to mark" and comment counts, opened at the current question. |

Marks, comments, Load more, the address (`q`) and By student do not change.

## Decisions

All are the agent's choice, open to the owner's correction.

| Question | Decision |
| --- | --- |
| How the desktop list stays | It sticks to the top of the scrolling area, no taller than that area, with its own scroll. The answers keep the page's scroll, so there is one main scroll bar. |
| Found while working: the list's height (2026-12-26) | With one fixed height, the last rows sat under the screen's edge until the page was scrolled, so reaching them took a second scroll. The list now ends where the screen does at any scroll position. |
| How the phone list opens | In the existing side sheet (`lib-side-sheet`), as the student's hand-ins do. No new component. |
| When the page moves by itself | Only when the chosen question changes and the top of the answers is above the screen. A first load, a mark, a comment and Load more never move it. |
| Previous and Next on a phone | Stay, on both sides of the new button. |
| Breakpoint | 768 px, as today. |
| Server | No change. |

## Steps

Facts both steps rely on:

- The scrolling area is `main.content-area.page-scroll` in `manage-layout.component`, `100dvh - 64px`
  tall on desktop. On a phone the burger row sits above it, outside the scroll.
- No box between that area and the list sets `overflow`, so `position: sticky` works there.
- Spec runs take the lock `/tmp/lib4gz-karma.lock`; `CHROME_BIN` points at Brave.

1. **Desktop list.** Touches `submissions-questions.component.*` and its spec. The list becomes
   sticky with its own scroll, and headings clamp to two lines. When the chosen question changes, its row is
   brought into view in the list and the answers to the top, by the rule under Decisions.
   Verify: specs in a scrolling frame with 30 questions show that (a) the list is still on screen
   after the page scrolls down, (b) picking the last question from there puts its card at the top,
   (c) a mark and Load more leave the scroll position alone, (d) opening with `q` set to the last
   question shows its row in the list. With the sticky rule removed, (a) fails.

2. **Phone bar and list.** Same files. The list moves into one template used by both layouts. The
   bar sticks to the top; its middle is a button that opens the side sheet with the list. Picking a
   question closes the sheet; so do Escape, the backdrop and the X, which change nothing.
   Verify: specs at 390 px show that (a) open and pick lands on question 3 of 3 in two presses,
   with `q` in the address, (b) picking the current question closes the sheet and reads nothing again,
   (c) each way of closing keeps the question, (d) the bar is on screen after scrolling, (e) widening
   the window with the sheet open closes it.

3. **Check.** `scripts/screens.mjs` gains a long-lesson moment (24 questions), scrolled down, on
   desktop and phone, and one with the phone list open.
   Verify: `npm run build` passes, the full specs pass, and the pictures are looked at and shown to the owner.

## Out of scope

1. An "Only to mark" filter that hides finished questions from the list.
2. Opening the screen on the first question that still has answers to mark, not always question 1.
3. A "Next question" button under the last answer, and keyboard keys for next, right and wrong.
