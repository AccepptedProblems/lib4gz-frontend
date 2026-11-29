# Games hub: a course lists its games

Status: IN PROGRESS

## Why

Today a course has one game and the web app is wired for exactly one: a "Lightning Kart" row
in the course sidebar and a "Lightning Kart" button on the course's front page, both opening
the race. A second game is being planned. With the current wiring it would need its own
sidebar row and its own button, and so would every game after it.

This task gives a course one "Games" page that lists its games as cards. A new game then
means one new entry in a list. Decided in the grilling rounds of 2026-11-17: the owner chose
the hub page over one sidebar row per game, said every game stands alone, and said all games
share the course's race question bank. This plan ships before the gold work in
`../../plans/lightning-kart-phase-2.md`.

## Behaviour

| Where | Today | After |
| --- | --- | --- |
| Course sidebar, bottom row | "Lightning Kart", opens the race | "Games", opens the Games page |
| Course front page button | "Lightning Kart" | "Games" |
| Games page | does not exist | A normal course page with the navbar and sidebar: a heading, one line of text, and one card per game |
| A game card | does not exist | The game's icon, name, one line about it, and a Play button |
| Play on the Lightning Kart card | does not exist | Opens the game in the same wide dark band as today, navbar hidden |
| Inside a game | The sidebar row is highlighted | The "Games" row is highlighted; pressing it returns to the Games page |
| An old link or bookmark to the race | Opens the race | Still opens the race |

The page shows one card, Lightning Kart, until a second game exists. The row and the button
show to the same people as today: enrolled, with the course content unlocked.

## Decisions

| Question | Decision |
| --- | --- |
| A hub page, or one sidebar row per game? | A hub page (owner, 2026-11-17). The sidebar does not grow with every game. |
| Do games share anything? | Every game stands alone: its own screens, results and rewards. All of them read the course's one race question bank (owner, 2026-11-17). |
| Ship the hub with a single game? | Yes, with one real card and no "coming soon" cards (owner, 2026-11-17). It costs one extra click until the second game ships. |
| What does a card show? | Icon, name, one line, Play. No best time or other per-game numbers: each game would need its own server call, and games stand alone. |
| Does the teacher's "Race Questions" page change name? | No. It keeps its name until a second game exists. |
| Does that answer still hold? (owner, 2026-11-26) | No. The owner made the bank a general one for every game: the page is "Game Questions" from steps 12b to 12d of the project's `plans/lightning-kart-phase-2.md`. The row above is history. |
| Where does the list of games live? | One plain list in the frontend: address word, name, icon, one line, and how to load the game. Agent's choice. No shared game code, base class or common bridge: wait for the second game to show the shape. |
| What are the addresses? | The Games page at `course/:id/games`, a game at `course/:id/games/<its word>`, Lightning Kart's word `lightning-kart`. The old `course/:id/race` redirects there and keeps its query string, so `?track=test` still works. Agent's choice. |
| Does the server change? | No. Nothing on the backend is touched or renamed. |
| What must every later game follow? | Three rules (owner, 2026-11-17). In the web app: one entry in the games list and one folder under `games/`. On the server: every call under `/v1/games/<its word>/courses/{courseId}/...`, the same word as in the web address. In the database: its state in rows keyed by person, course and game. The server's side is built first by `../../plans/lightning-kart-phase-2.md`, which moves the rule into the root `CLAUDE.md`. |
| Which comes first in the server address, the course or the game? (reversal, owner, 2026-11-18) | The course: `/v1/courses/{courseId}/games/<its word>/...`, the same order as the web address. This replaces the server address in the row above. The other two rules stand. |
| What exactly does a game keep in the database? (owner, 2026-11-18) | Its gold in the shared `game_wallets` table, one row per person, course and game. Anything else it keeps goes in tables of its own, keyed by person and course. Nothing game-specific is added to `game_wallets`. This sharpens the database rule two rows above. |
| Does this plan ship before gold? (reversal, owner, 2026-11-18) | No, with it: one frontend release carries the Games page and gold, after release 1's server is deployed. The frontend's working tree holds both, and gold's frontend calls addresses only the new server answers. Step 2's play check happens against the deployed server, before that frontend release. This replaces "ships before the gold work" in Why. |

## Steps

1. Add the list of games (`src/app/games/games.ts`: slug, name, icon, blurb, `loadComponent`)
   and the Games page (`src/app/components/course/course-games/`, selector
   `app-course-games`) that renders one card per entry with a Play button navigating to
   `games/<slug>`. In `src/app/app.routes.ts`, under the course layout: `games` loads the
   page, one `games/<slug>` route per list entry loads the game, and `race` redirects to
   `games/lightning-kart`. Phaser must still load only on the game's own route. Add a spec
   for the page: one card per list entry, Play navigates — verify: the new spec passes;
   `npm run build` passes and lists the chunk holding Phaser under "Lazy chunk files"; and
   `grep -l Phaser dist/lib4gz-fe/browser/main-*.js` prints nothing.
2. Rewire the entry points. Sidebar row in `course-layout`: label "Games", a games icon,
   highlighted on the Games page and inside any game, click goes to the Games page. Replace
   `raceActive` with two facts: on a games address (highlight), and inside a game (the
   layout's no-navbar class). Course front page button: "Games", navigates to `games`. In
   `src/app/app.component.ts`, the navbar-hiding pattern matches `course/:id/games/<slug>`
   and no longer `race`; the Games page itself keeps the navbar. Extend the app shell spec:
   the navbar shows on `/course/c1/games`, hides on `/course/c1/games/lightning-kart` with
   and without a query string, and shows on `/course/c1/race`, which no longer matches. The
   course layout and the course front page have no spec, so the row and the button are not
   covered by a test — verify: the app shell spec and the game host spec pass, and
   `grep -rnE "navigateToRace|goToRace|raceActive|navigate\(\['race'\]" src/app` prints
   nothing (sharpened on 2026-11-18: the bare `\['race'\]` also matched a type lookup,
   `RaceScene['race']`, in `scenes/race-webgl.spec.ts`, which is no address). Then
   the owner plays, since the agent does not open the game in a browser: the row and the
   button open the Games page with the navbar, Play opens the race without it, the row
   returns to the page, and `course/<id>/race?track=test` lands in the game on the test
   track. The step is ticked after the owner confirms.
3. Bring the words up to date: `docs/features/lightning-kart.md` (how a person reaches the
   game), `docs/roadmap.md`, the frontend `CLAUDE.md` map and its full-screen rule's
   example, the `CLAUDE.md` of `games/lightning-kart/` and of `components/course/` where they
   say "race route", and a `CLAUDE.md` rule for the games list (a new game is one entry plus
   its folder under `games/`) — verify: `scripts/check-docs.sh` is clean and
   `grep -rn "race route" src ../docs` prints nothing.

## Out of scope

- Any shared code between games: no base class, no common bridge, no shared result screen.
  One game cannot show what two games have in common.
- Numbers on a card, such as a best time or a gold balance. Games stand alone.
- "Coming soon" cards and any work on the second game itself.
- Renaming the `race` package or the race endpoints. The page's own rename came later, in
  the phase 2 plan.
- A Games entry outside a course, on the dashboard for example.

## Progress

- [x] Step 1
- [ ] Step 2
- [x] Step 3

Last session 2026-11-18: the owner accepted the plan ("implement ... game hub"). All three steps are coded and an independent reviewer's run of every verify clause passed (250 of 250 specs on the WebGL launcher; a run of Angular's router outside the app showed `race?track=test` lands in the game with its query string). Step 2 stays open for its last clause alone: the owner plays the row, the button, Play and the old `race?track=test` address. Nothing committed. The same working tree now also holds gold's frontend, which calls addresses only the new server answers: the owner chose to ship both together after the server (Decisions, last row), so the play check waits for release 1's server.
