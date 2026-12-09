# games/lightning-kart

Owns: the Lightning Kart game at a course's `games/lightning-kart` address, a Phaser 3 game
inside one Angular host.

Kept in both repositories: `../contracts/lightning-kart.md`, a path from this repository's
root. Read it before changing a number, an id, a limit or a price here.

## Map

This file holds the rules that cross the game's folders. Each folder below has its own
`CLAUDE.md`, which loads when a file there opens. Paths in all of them are written from
this folder.

| Folder | Owns |
| --- | --- |
| `track/` | The tracks as data, their layout, the box rows, the props' places |
| `engine/` | The kart on rails, laps, the box hit test, boosts and traps, the streak, the sound synth |
| `render/` | The mode 7 view: the track texture, the shader, the skyline, the road overlay, the roadside props |
| `scenes/` | Every screen, the input, the Race scene's kart, answers, Splash, badge, HUD, question panel, Result, Garage, the picker and Lucky Draw, reduced motion |
| `look/` | What a racer looks like, and Splash's drawing |

## Rules

**Boundaries**

- Phaser is imported only under this folder, and this folder is reached only through the
  `loadComponent` of its entry in `app/games/games.ts`, so Phaser stays out of the initial
  bundle. `angular.json` lists it under `allowedCommonJsDependencies`.
- `lightning-kart.component.ts` is the only Angular file. It owns the theater band, the
  services and the bridge. It has no other template and no other DOM: every screen, error
  and button of the game is drawn inside the canvas. The navbar is hidden inside every game
  by the `games/<slug>` pattern of `hiddenRoutePatterns` in `app.component.ts`; the course
  sidebar stays.
- `bridge.ts` is the one seam. The host sets data (`teaches`, the course layout's `isTeacher()`,
  at start and on every load), listens for intents and answers the
  bridge's `calls` (the deal, one answer attempt, the look's save and the Lucky Draw,
  promises the host bounds with `C.net`). The host answers the `addQuestions(scope)` intent by
  leaving the game for `manage/game-questions`, with `?module=<id>` for a module scope and none
  for the whole course;
  scenes read data, listen for `dataChanged`, fire intents and make calls. Scenes, `look/` and `engine/` never
  import Angular, a service, or anything under `app/components/`. Scenes get the bridge from
  the game registry with `bridgeOf(scene)`.
- `engine/race.ts`, `kart.ts`, `effects.ts`, `items.ts`, `seed.ts`, `streak.ts` and everything
  in `track/` are pure functions on plain objects, no Phaser, no DOM. `render/` is Phaser.

**Numbers and the look**

- `engine/constants.ts` is the only home of tuning numbers and of the ui colours, fonts,
  sizes and durations. Scenes take those from `C.ui`; a position on the stage may be a
  literal.
- A look change touches `C.ui` only: colours, fonts, sizes and shapes. It never changes a
  duration or a power under `C.ui.fx`, and nothing in the kart, world, boost, trap, answer,
  net, camera or engine blocks.
- Everything is drawn by code; no image file is loaded. The only assets are two typefaces in
  `public/fonts/` (SIL OFL, licences beside them): Oswald (`oswald-variable.woff2`) and Open
  Sans as three subset files (`open-sans-*.woff2`, each registered with its `unicodeRange`).
  The host registers both with the FontFace API, under `C.ui.font.family` and
  `C.ui.read.family`, before `new Phaser.Game`, because a text object measures with the font
  registered when it is created; a failed load still creates the game on the fallback stack.
  Every canvas text uses `C.ui.font.stack` except the question panel's question and option
  text, which use `C.ui.read`. The Angular shell keeps its own font.

**The server's race**

- The deck is the server's deal (`DealtRace`), in its order, each question's options as dealt
  (at most `C.ui.cards.fill` of them); a choice is the index in those options and `seq` is the
  deck position. A box row opens the next position, each once; when the deal is shorter than
  the race, the boxes left open nothing. The deal's seed is not carried: nothing reads it.
- The server mirrors `C.laps`, `C.kart.topSpeed`, `C.boost.seconds`, `C.boost.doubleMul` and
  the lap's length in the `application.race` block of the backend's application.yaml and refuses
  a finish faster than they allow; a refused finish fails again on every Retry. Raising one of
  those numbers or shortening the lap needs the same change there. `track/geometry.spec.ts`
  holds the lap to at least the server's 2641 units. The server's `application.race.gold`
  block copies `C.questionCountdownS` (in ms) and holds the most one race pays, 10 gold
  times `C.laps` times `C.world.rowsPerLap`; changing one of the three needs the same change
  there. The test track (`?track=test`, 1274
  units) always finishes under the server's floor, so its times are refused and never reach
  the board.
- `finished` carries the scope, the race id and the engine's integer finish time, once per
  finish. The host sends the finish once every answer call still out has settled, within
  `C.net.finishMs` (a time-out is a failed save), reports it as `GameData.save` for that race
  id (a reply for an older race is dropped), and after a save reloads that scope's leaderboard
  only while it is still the scope chosen; a 409 on a finish is a save already made, saved with
  no result. A failed save's `retry` is false after a refusal (any other 4xx), and Result then
  shows no Retry. A finish still held for an answer when the host is destroyed is sent at once,
  its reply unread. The Result scene's Retry fires `finished` again only after a failed save; the race
  is not replayed. Every START deals a new race.
- An answer by a press carries `elapsedMs`, the countdown's used time at the press in whole
  ms (`QuestionPanel.usedMs`, on race time, no clock of its own); a timeout carries none, and
  the resend carries the first attempt's value. The server turns it into gold. The game
  never works gold out: Result shows the save's `gold`, or the daily limit line on
  `goldLimitReached`; the Garage shows the wallet's balance; nothing about gold shows while
  racing.
- The look and the gold balance come from the server's wallet, per course; the frontend's
  user model carries neither; the server's account replies still hold an old look, which
  nothing here reads. The wallet also carries the ids the person owns in the course, the
  starters included, and the draws left until each guarantee per tab. The first load waits
  for the question counts and the wallet together, and a failure of either shows Boot's error with
  Retry. The host reloads the wallet after every saved finish, with or without a result,
  after a failed look save, since a time-out may have saved it, and after a failed draw. A
  wallet reply that began before the last saved look leaves the look alone and takes the
  balance. One that began before the last draw that got a reply leaves the balance, the owned
  ids and the draws left alone, since it would put the old ones back. When a wallet read began
  while a draw was out, the host reads the wallet once more after the draw's reply, since that
  read may have been served before the draw and landed first.
- A draw is sent once and never again by itself: the server draws and charges every call it
  gets. The host bounds it by `C.net.drawMs`, which equals `C.net.dealMs`. A failed draw rejects only
  after the wallet reload that follows it has settled, so the scene stays locked until that
  reload has landed, failed or timed out. A reply puts the balance, the newly owned ids and that
  tab's draws left on the bridge before the call resolves.
- `C.draw` copies the server's `application.race.draw`: the two prices, the two chances and
  the two guarantees, for display and for the game's own not-enough-gold check before a draw
  is sent. The server alone decides a draw and its price. A stale price can refuse, on the
  device, a draw the server would allow. A change to one needs the same change to the other. The refunds are not in `C.draw`: a result carries its own.
- The bridge carries question counts only (`counts`: the course total and one per module, a module
  with none may be absent, read as 0), from `questionCounts`; Scope is its only reader. The race's
  questions come from its own start call. No answer key is in the browser during a race. The
  finish reply's `answerKey` is null except at the first questions the server judged wrong, for
  Result's missed list alone.

**Dev switches**

- The race track is `track/lap.ts`; `?track=test` on the game's address picks the short
  `track/test-track.ts` for tuning. `?debug=top` or `?debug=mode7` opens `scenes/debug.ts`
  instead of Home.

## Gotchas

- The pixel ratio is read once when the game is created. Moving the window to a screen with
  another ratio keeps the old canvas size until the page reloads.
- The dev server's incremental build can wedge after files under this folder are deleted:
  the served bundle stops changing. Restart it.

## Verify

Run from the repository root as its `CLAUDE.md` says; `--browsers=ChromeHeadlessGL` runs the WebGL
specs, plain `ChromeHeadless` skips them. One spec file per area. Each folder's `CLAUDE.md`
lists its own; this folder has one:

- `lightning-kart.component.spec.ts`: the host's calls without the game: the deal's errors and
  time limit, the answer's refusals, the finish held for an answer, its time limit, its save
  states and the board reload; the first load joined with the wallet, the wallet reload
  after a finish and after a failed look save, the look save with its errors and time limit,
  and the draw: sent once, its reply on the bridge before it resolves, its time limit, the
  reload a failed draw waits for, and the extra read after a draw that a wallet read overlapped,
  `teaches` on load and the `addQuestions` navigation.

The look of every screen, of Splash, of the arcs and of the streak, the feedback and the
round trip with a real backend (deal, answers, finish, leaderboard) are checked by playing.

Every spec that makes a `Phaser.Game` runs it on `testing/spec-clock.ts`: the game's loop
sleeps and each wait steps it by game time, with `Date.now` faked because Phaser's tweens read
it. A wait or timeout in those specs is never wall-clock time, but Jasmine's own spec timeout
is: a wait rejects once its game is destroyed or another taken, so a spec abandoned on that
timeout stops when its `afterEach` destroys its game. Phaser handles a key event as it is
dispatched and empties its queue only at the end of a frame, so a spec steps a frame between
key events, or the first replays. The clock's `take` steps the game once, so Boot's queued
start of Home has run before a spec starts a scene by hand; without that step, a first frame
the real loop missed starts Home beside the spec's scene. Nothing outside a spec file may
import from `testing/`.
