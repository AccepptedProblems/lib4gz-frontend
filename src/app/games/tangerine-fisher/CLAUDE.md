# games/tangerine-fisher

Owns: the Tangerine Fisher game at a course's `games/tangerine-fisher` address, a live class
quiz drawn by Phaser 3 inside one Angular host. It has Boot, Home, the Lobby, the rounds
(`Round`, its drawings in `RoundStage`) with its menu (`scenes/round-menu.ts`: the standings, Quit, and the host's
Pause, Resume and End game), the final ranking (`Ranking`),
the cover for a phone held upright (`Sideways`), the drawings in `look/` (the fish, the sea, the anglers, the
hooks with their tags, the octopus, the jellyfish, the net), the contact sheet, a scripted demo of the rounds,
and in `engine/` the live connection and the room's state, which the screens reach through a visit (`visit.ts`).

Kept in both repositories: `../contracts/tangerine-fisher.md`, a path from this repository's
root. Read it before changing a number, an id, a limit, a message or the slug here.

## Rules

**Boundaries**

- Phaser is imported only under `src/app/games/`. This folder is reached only through the
  lazy `import()` in the `loadComponent` of its entry in `app/games/games.ts`, so its code
  and Phaser stay out of the initial bundle. Nothing here imports from
  `games/lightning-kart/`; games share no code.
- `tangerine-fisher.component.ts` is the only Angular file. It alone talks to
  `FisherService`, the router and `AuthService`. It has no other template and no other DOM:
  every screen, error and button is drawn inside the canvas.
- One exception: the net round's typing bar, `answer-field.ts`, a real DOM form (label, text field, Send) that
  makes its own element inside the game's stage (`game.canvas.parentElement`, `position: relative`) and
  removes it, with every listener it added, on `remove()`. It never touches Angular. It follows
  `visualViewport` so it sits above a phone's keyboard, and puts the page's scroll back when it goes. While a
  keyboard lifts it over the question strip it shows the question itself (`question`, by `textContent`), whole,
  scrolling inside the bar when long. The
  round scene alone opens it and removes it: when the question is no longer open for an unanswered player
  (an answer taken, the reveal, a pause, a dropped connection, the phone held upright, the visit over), when the game
  stops on an error (`BROKEN`, `scenes/guard.ts`), and on the scene's `shutdown` and `destroy`, which
  Back and the game's destroy both reach. It focuses itself only under a fine pointer.
- `bridge.ts` is the one seam. The host sets data, listens for intents and answers the
  bridge's `calls` (`openRoom`, `closeRoom`, `ranking`, promises that reject with a text for people,
  bounded by `C.net`; and `liveToken`, which never rejects). Scenes read data, listen for
  `dataChanged`, fire intents and make calls. Scenes and `look/` never import Angular, a service, or anything under
  `app/components/`. Scenes get the bridge from the game registry with `bridgeOf(scene)`.
- Every Phaser Graphics call of the game lives under `look/`: scenes compose its widgets and
  never draw. A grep of the folder for `(add|make).graphics`, `.fillStyle(`, `.lineStyle(`,
  `.fillRect(` and `.fillCircle(` must hit only under `/look/`.
- `testing/` is imported only by specs.
- A scene empties itself with `clearScene` (`look/ui.ts`), never `scene.children.removeAll(true)`: on a scene's list
  the argument only skips a callback, so nothing is destroyed and a button taken off the list still takes presses.
- `Device` (`device.ts`, `DEVICE_KEY` in the registry) is everything the game asks of the device: whether a
  phone is held upright, whether its person asked for less motion, and a reload of the page. The host gives `browserDevice` (the
  screen's own orientation on a screen whose short side is under `C.ui.phoneMaxPx`, so a landscape keyboard
  never turns it; the orientation media query where that is unknown; `prefers-reduced-motion`); specs give
  `fakeDevice` (`testing/scene.ts`). Scenes read it every frame through `upright(scene)` and `motionOf(scene)`,
  so a turn or a changed setting takes effect with no reload. Nothing else reads the orientation or the motion setting.
- `engine/` is plain TypeScript: no Phaser, no Angular. Its own `CLAUDE.md` has its rules.
- `liveToken` is the live connection's token source. The host gives the stored access token
  while it has more than `NET.renewWithinMs` (5 minutes, the HTTP interceptor's rule) left, or
  any time left in a session with no refresh token; otherwise, and always when forced, it
  renews with `AuthService.refreshSession` and reads the token back from storage. A 401 from the
  renewal is `signed-out`; any other failure is `failed`.
- The address `?sheet=1` or `?sheet=2` starts the game in the `Sheet` scene alone, a screen of the
  contact sheet of every drawing: 1 the fish, 2 everything else. The host puts the number in the game
  registry (`SHEET_KEY`). In that mode the host makes no server call at all (no load, no poll) and the
  scene sets `document.documentElement.dataset['fisherSheet']` to `ready` once it has drawn a few
  frames (screen 2 waits for the jellyfish school's fade). `scripts/fisher-sheet.mjs <out.png> [1|2]` in
  the repository saves a screen as a picture. Screen 2 shows each group in a
  scaled Container (array order), except its last four panels, which put the objects straight on the scene at
  their `LAYER` depths and show each through a camera of its own.

- The address `?demo=rounds&moment=<name>` (the names are `DEMO_MOMENTS` in `demo.ts`) plays a scripted game:
  the host makes no server call, its visits' socket is the script, and Boot goes straight to the Lobby of
  `DEMO_ROOM` (`DEMO_KEY` in the registry). The script answers `auth` with a `joined` whose snapshot lands in
  the moment and sets `document.documentElement.dataset['fisherDemo']` to `ready` when it is worth a picture.
  `scripts/fisher-rounds.mjs <folder> [moment …]` saves each moment's stage, at a computer's size and a phone's.

**Numbers and the look**

- The stage is 1600 by 900 stage units. The canvas is that times the pixel ratio, capped by
  `C.ui.maxPixelRatio` (1.25) so it stays about 2000 px wide; each scene's `create` calls
  `setupStage` first, which zooms the camera to match. Never read `scene.scale.width` for layout.
- The host refits the canvas on every resize of its stage element (`watchFit`, `fit.ts`): Phaser 3.90's FIT, after a
  window resize or a turn of the phone, keeps the canvas one size behind its parent for good.
- The game's config is transparent and has no audio (`audio.noAudio`): Phaser's sound manager
  suspends a closed context on a timer and rejects unhandled. The host calls `dropOpaqueCanvases`
  before `new Phaser.Game` (see `look/CLAUDE.md`).
- `constants.ts` is the only home of ui numbers, colours and fonts. Oswald (`C.ui.font`) is
  the canvas face; text a person typed (quiz titles, names) uses Open Sans (`C.ui.read`),
  which has the Vietnamese letters. Both are registered from `public/fonts/` by the host
  before `new Phaser.Game`; a failed load still creates the game.

**Home and the open room**

- `bridge.data.room` is the course's unfinished room. While the first load is done and well,
  no room shows and the tab is visible, the host asks `rooms/open` every `C.net.pollMs`; the
  poll stops when a room appears, when the tab hides and when the host is destroyed, and
  starts again when `room` goes back to null.
- Home shows Close room only when `room.hostId` equals `data.user.id`, and no Open room while
  a room exists.
- The `refreshRoom` intent makes the host read `rooms/open` once and write the result, a room
  or null, to `data.room`; a failed ask is ignored, and so is the answer to an ask that a later ask or
  another write of the room overtook (a visit's room check must not read an answer from before it began). Home raises it each time it is created
  except the first (Boot's load just read the room); every `scene.start` of Home passes `{ fresh }`, since Phaser keeps the last start data when none is passed, and after a refused Close room.
- Home has two columns for a teacher, the quizzes and the finished games. No text on Home names a page number.
- The quizzes are `C.ui.home.pageSize` (6) rows a page. The host holds a `CursorPager` and asks `quizPage` of
  `FisherService` with that size; the scene keeps no page and calls no service. The bridge carries the rows (`quizzes`)
  and their state (`quizzesPage`: `page`, `hasNext`, `busy`, `failed`). Previous and Next are two icon buttons
  (`iconButton`, named `left` and `right`) on the heading line, none while the column is on page 1 with no next page; Previous
  is off on page 1, Next without a next page, both while `busy` or a call is out. They fire the `quizPage` intent with
  `previous` or `next`; a press changes nothing on screen: the page changes when the host writes it.
- A page press moves the pager, then reads that page again from the server (Previous too). While that read is out the
  host ignores a press. A failed press puts the pager back, leaves the page and rows shown and sets `failed` until the next
  press. The answer of a read that a later read overtook is dropped.
- The finished games are one list, not pages. The host holds every row read so far and the cursor of the next batch, and
  asks `C.ui.home.finishedBatch` (12) rows at a time. The bridge carries the rows (`finished`) and `finishedList`
  (`hasMore`, `busy`, `failed`, `epoch`). The first batch (the load and `refreshHome`) replaces the rows and raises `epoch`;
  the `finishedMore` intent reads the next batch with the held cursor and appends the games not held already. The host
  ignores `finishedMore` while any read for the list is out (a refresh's first batch too) and when it holds no cursor; a
  failed one keeps the rows and sets `failed` until the next ask; a refresh overtakes a `finishedMore` out and the late
  answer is dropped. A student's host asks for nothing and ignores both intents.
- The list's rows live in one Container clipped to the list's view (`C.ui.home.listTop`, `listH`), moved by the scene's
  `scroll` directly (no easing, whatever `motionOf` says), clamped at both ends. The scene's own `scroll` survives the
  bridge's redraws and goes to 0 when Home is created and when `epoch` changes. Phaser's mask does not stop input, so a
  Ranking button takes a press only when (a) the press was not a drag, (b) the pointer is inside the view (the button's
  own place when a press carries no pointer), and (c) its hit test is on, which `scrollTo` and each redraw switch off for
  a button wholly out of the view. A press that moves more than `C.ui.home.dragPx` (10) stage units is a drag: the
  list follows it and the button under it does not fire. Phaser's default `input.mouse.preventDefaultWheel` already keeps
  the page still under the wheel over the canvas, so the game adds no DOM listener. The wheel and the drag scroll
  only from inside the view. The scene's `pointerdown`, `pointermove`, `pointerup` and `wheel` listeners are taken off its
  input on `shutdown`.
- When a scroll down (wheel or drag) leaves the view within `C.ui.home.moreWithin` of the end of the rows and
  `finishedList.hasMore` holds with no read out, the scene raises `finishedMore` a tick later, once for the data on the
  bridge (a redraw allows it again, so after a failure a further scroll down at the end asks again, and a redraw alone asks
  nothing). While a read is out the list ends in "Loading…", after a failure in "Could not load more."; when that line
  appears or changes under a view already within `moreWithin` of the end, the scene sets the scroll to the new end so the
  line shows (a set in code, not a scroll down: it asks nothing), and a view higher up stays. The thumb
  (`look/scroll-thumb.ts`) shows only while the rows overflow the view. The view's top is `top + listTop`, and `top` is
  `columnTopWithRoom` when a room is open, so the clip follows it.
- A call Home started (Open room, Close room) does nothing when it settles after that visit
  to Home ended (shutdown or the game's destroy) or in a later visit. While one is out, Open
  room, Close room, Enter and Join are off.
- Each time Home is created except the first it also raises `refreshHome`: a teacher's host reads the first page of the
  quizzes and the first batch of finished games and starts the pager and the list over when the answers land (only the
  latest read's answer is written, so it overtakes a page press or a `finishedMore` out and is overtaken by a retry's
  load; a failed read is ignored and leaves what is shown), so Home after a game or a ranking lists the newest finished
  game at the top.
- The host leaves for `manage/fisher-quizzes` on the `editQuizzes` intent, and for `/login` on `signIn`.

**The visit and the lobby**

- A visit (`RoomVisit`) is one `LiveConnection`, from the lobby until the person leaves; the game's
  `Visits` (`visitsOf(scene)`) holds at most one. Only `Visits.begin` builds a connection, and it closes
  the visit in hand first. The Lobby begins one in `create`; the round scene takes over
  `visits.current` and opens none. A change of scene does not close it.
- It is closed by: Back on the Lobby, Quit in the round's menu or Back on a round's board (`visits.end()`, then
  Home); the game's
  `destroy` event (`attachVisits`, set in `preBoot`); the host's `ngOnDestroy`, before it destroys the
  game. A disposed `Visits` begins nothing.
- `VisitDeps` is everything a visit takes from the browser: the host builds it (`browserSocket`,
  `performance.now`, `setTimeout`, the tab's visibility); specs pass the engine's fakes
  (`testing/scene.ts`). The tab shown again calls `nudge()`. After a 4003 the visit raises
  `refreshRoom` and answers `roomOpen` with whether the next write of `data.room` is still its room; no
  write within `NET.roomCheckMs` is no answer.
- A refusal shows once a visit: `newRefusal()` marks it shown for every scene.
- A screen draws each fish's look and the host's Watch or Play from the roster and `hostPlays`, never
  from the last tap: the tapped fish shows as "choosing…" and the mode button as "Switching…" until the
  state agrees or `C.lobby.pendingMs` passes. A refusal clears only the mark it was for (`refusal.of`). A fish stands where its server `swim`
  puts it (`positionAt` at `serverNow()`), else at its slot; `myTap` moves nothing.
- The sea's size, speed and hooks come from `state.sea`, never from constants. A tap goes from the
  pointer through the camera (`stagePoint`: a headless game never updates the camera's matrix) to stage
  units, then to sea units by `sea.width` and `sea.height`. Only the sea's drawing uses `C.sea`.
- The Lobby redraws its widgets from `update` when what they show changes, never inside a press, and
  puts them at `C.lobby.depth`, above every `LAYER`. Every button the Lobby or the round scene draws again
  goes through `keepPress(scene, id, …)` (`scenes/press.ts`): a redraw while it is held (a player joins, the
  clock ticks every second) would otherwise lose the tap, the press on the old button and the release on the new.
  The name is the action (`pause` and `resume` differ), so a release never does what the finger did not press.
  Both scenes call `pressableNow(scene)` after drawing: Phaser hit-tests a new interactive object only from its next
  step, so without it every button is dead for the frame after each redraw. It calls Phaser's internal
  `InputPlugin.preUpdate`, checked on the exact pin `phaser: 3.90.0`: re-check it on any Phaser upgrade. It goes to the round scene once the phase leaves
  `lobby` or the visit ends as `ended`.
- The Lobby bakes the eight looks at fatness 0 and holds them until the visit closes, so the round
  scene's fish find their textures baked.
- A room closed while the Lobby shows (its host's Close room, a close from Home, the lobby's expiry: the visit
  ends as `room-closed`) ends the visit and starts Home with `{ notice: 'The room was closed.' }`.
- The lobby and the round scene word every status that is not "in the room" with `boardWords` (`scenes/over.ts`),
  an unknown one included, and run its one button with `runBoardAction`: Try again, Sign in, or Play here,
  which starts the Lobby again on the same room (a new visit; the one in hand closes). What was typed in the bar
  goes through it in the registry (`DRAFT_KEY`) and comes back in the next round of that room. In the round a final
  board with none of these (a closed room, a refusal) has Back on it.
- Close room in the Lobby and on Home asks once with `confirmBox` (`look/confirm.ts`): a dim that takes every tap,
  and the question over it. Home asks again after a redraw while the room is the same. The round's End game asks
  once inside its menu, in place of the buttons.

**The rounds**

- `Round` takes over the visit and redraws from `update` only: `live.phaseNow()` decides the phase (`phaseAt` at
  `serverNow()`, never back to a question's lead-in once its clock was seen running), so a lead-in becomes the
  question with no message; a person who joins or comes back mid-game lands from the
  snapshot alone. The drawings are `RoundStage.frame`; the widgets are two groups redrawn when their key
  changes (the question's panel or strip or the reveal's line; the bar, badge, clock, count, waits, toast).
- Countdowns read the server's deadline (`opensAt`, `opensAt + clockMs`, `clock.deadline`, `nextAt`, `until`)
  and reach 0 `C.round.marginMs` early. A countdown never goes up while it counts to the same moment: the
  estimate of the server's clock can step back just after `joined`. The net's progress is `(now - opensAt) / (deadline - opensAt)`: a later
  deadline slips it, an earlier one jumps it, and once `clock.safe` it stays where it was.
- In an open hook question a player's other fish are hidden by the scene itself (`object` and `label`), once the
  school has faded in (`SCHOOL_FADE_MS`), on top of the school and of the server sending none. A watching host
  never sees the school.
- A fish stands on its server swim, exactly, but in a reveal (where it was, a cluster under the hook it bit, the
  sack), in a net question's net (held `C.round.netInside` within the water the net was cast over, and lifted with
  it) and in an octopus: places the scene eases it toward. After a change of phase or of an octopus's hold it swims
  to an exact place at `C.round.catchUp.perMs` and keeps to it once there: the break and a hook question put every
  fish back on its slot, and nothing jumps. A tap sends a hook only while a hook question's clock runs, when it lands
  within `C.round.hookHit` sea units of a used hook's point (the nearest) or on its tag where it shows; anywhere else in the
  water, a resting angler's spot included, and in the lobby, a break, a lead-in (the hooks are not cast yet) or a net
  question, a point. The engine sends only what the server takes (`canTap`).
- A hook question uses all four hook spots, the first three or the middle two (`usedHooks` in `engine/wire.ts`); its
  `options` hold null at an unused spot, and `spotUsed` is the one test of a spot. At an unused spot the stage shows no
  hook and no tag and its angler stays `idle`, from the lead-in through the reveal and on a rejoin; the asker asks
  there all the same. The tags keep the room `hookRoom` gives with all four hooks.
- A break (`break` phase) is open sea: no hook, school, net or question strip; every fish and its swims seen,
  `break.rainbow` and `break.slimed`, and one quiet line, "Next question in N", counted to `break.until`. The server
  does not say a Pause is set: after a reveal with `nextAt` null before a question that is not the last, the break
  ends in that pause, so its line reads "Break" with no number (`breakCounts`). A fish in
  `break.slimed` that an octopus holds from the reveal is spat out over `C.round.spitMs` from the break's first frame;
  one with no octopus (a join mid-break) only shows its slime, which `question.slimed` keeps through the next question.
- The swim area the school covers is `C.round.swim` (x 20 to 1580, y 200 to 880 sea units), a copy of the
  backend's swim bounds in `FisherProperties`: the server does not send it, and clamps a tap outside it. The sea's
  size, speed and hooks are the server's and arrive in `joined`; `C.lobby.maxPlayers` copies `max-players`.
- The typing bar shows while `live.canAnswer()` and the game is not covered for being held upright. What became
  of my answer is the engine's alone (`live.myAnswer()`): the line says "sending…" until the server's word and
  "sent" only after it; the scene keeps no copy. When the bar is taken away with nothing of mine taken or on its
  way (a drop, the phone turned) what was typed comes back in it; else an answer the server did not take
  (refused, or lost with a drop) comes back in it.
- A new question puts each hook back at its place before it sets the hook's answer: a tag is fitted to the room above
  the hook where it is then, and a hook still reeled up from the last reveal has almost none.
- A hook's tag is fitted in `hookRoom` and then moved by `tagShift` (`round-stage.ts`), so an answer is never
  hidden under the corner's gear or the badge nor off the stage: inward within its room if that clears them, else down to
  `C.round.barBottom` over the water, scaled about its foot only when even that is too tall. A tap and the scene
  read the moved box (`tagOf`), not `Hook.tagBox`.
- In a net round the fish's names sit just over the net's mesh (`NET_LABEL_DEPTH`). The ranking keeps the server's
  order; a medal follows the place, so a tie for first shows two golds.
- The play screen has no Back, Pause or End: the corner's gear and Esc (not its auto-repeat) open and close the menu, only while the
  status is `in-room` and the game has not ended; a lost connection or the end closes it. The game runs on behind
  it: nothing pauses, the sea takes no tap, and the typing bar leaves while it is open and comes back on close with
  what was typed. Its scrim takes every press under it and closes on a press and release off the plate. A headless
  game hit-tests in making order, so the scrim is made after the plate's buttons and the plate itself takes no press.
  The menu is drawn again only when what it shows changes; its clock line is set every frame. Its standings are
  `standingRows`: at most `rowsThatFit()` rows, the reader's own pinned last when it falls below them. A snapshot
  taken in a break or a pause holds no question (nor, in a break, a reveal): the menu then reads "Break" or "Paused"
  over plain "Standings", and the badge shows no question's number until the next question.
- The menu's commands are for `state.host` Pause (Resume while paused), Quit and End game, for anyone else Quit.
  End game asks once in place; Esc first takes that question back. A command shows as pending, and takes no second
  press, until the state shows it done (`paused` with an end, the pause lifted), its own refusal comes, or the
  connection is lost (a drop discards queued commands); while the menu is closed its line shows at the top centre.
  A refusal's line shows over the menu. Pause takes effect when the question ends, or at the end of a break. A pause first seen with `C.round.restartWaitMs` or
  less to go is worded as the wait after a restart; `until` null is the wait for a player.
- While the status is not `in-room` and not over, the round dims under a board with Back: it takes no tap, the
  stage keeps its last state, and the clocks keep counting from the server's time.
- A watching host sees every fish, never the school, and in an open hook question each fish whose swim ends on a
  hook at full strength and the rest faint: the server sends no other per-player answer, so a net round shows
  only the count.
- Under reduced motion (`motionOf`) every drawing ticks with motion off: the rainbow stands still, the school and the
  octopus fade in where they are, the net neither sways nor slips nor jumps, the anglers and hooks do not wobble or
  pulse, gains do not rise, the lobby's sea and the ranking's portraits stand still; fish still swim. The net fades in
  place over `C.round.net.fadeMs` with motion or without.
- `Sideways` runs over every scene, last in `SCENES`, and covers the stage while `upright` (with a line on rotation lock,
  for a phone that never turns); the round and the
  lobby also refuse a sea tap while it shows. Its camera is transparent (`setupStage` gives every camera the sea's
  colour): otherwise it paints over the whole game in a real browser, which a headless spec cannot see.
- Fail-stop (`scenes/guard.ts`). The host and `headlessGame` call `catchSteps` right after `new Phaser.Game`. It
  replaces `game.step`, which `Game.start` binds into the frame loop once the textures are ready and which `SpecClock`
  calls; a stopped game's step still runs Phaser's private `pendingDestroy`, so its destroy finishes. Both are
  Phaser 3.90.0 internals: re-check them on any Phaser upgrade. The first throw anywhere in a step (a scene's `create`
  or `update`, a time event, a render) stops the game on that page for good. Boot's and Sideways' `create` run on the
  game's READY, outside the step, so they go through `guarded`, to the same stop. A stop: the error goes to the console
  once; the step does nothing more but that destroy, so no scene, timer or render runs and nothing draws on a canvas a
  throw mid-render may have left unbalanced; Phaser's pointer and keyboard input go off; `BROKEN` is raised on the
  game's events and the round removes the typing bar on it; a DOM notice covers the stage (over the bar's z-index, the
  rest of the stage made `inert`) with one line and a focused Reload button. Reload calls `Device.reload` only for a
  click whose `timeStamp` is `C.ui.reloadArmMs` or more after the notice showed: an Enter typed for the answer, or a
  finger lifted from a press begun before the stop, reloads nothing; a repeated keydown on it is prevented, so a key held
  from before the stop never clicks it. Nothing reloads by itself, and the connection is left as it is; a reload rejoins
  from the server's snapshot. The notice goes with the game's destroy. A destroy that throws (Phaser would throw again
  on every step and never raise DESTROY), stopped game or not, stops the frame loop, is logged once, raises no notice
  and takes away one already shown, `inert` with it. A scene that threw
  in its `create` stays part-made under it. Not covered: a throw in an input handler (it runs inside the DOM event and
  is only logged; Phaser's input is not wrapped), in a bridge, socket or promise callback, in the typing bar's own DOM
  handlers, and in a `Phaser.HEADLESS` game, whose loop calls `headlessStep`. No order of drawing is relied on for
  safety.
- `ended` sends the round to `Ranking`, which shows only what it was started with, so it stays through the
  server's close. Home's Ranking button reads a saved one through the bridge's `ranking` and starts the same
  scene with no visit; Back there ends a visit only if it came from one.

## Verify

Run from the repository root as its `CLAUDE.md` says. Specs:

- `tangerine-fisher.component.spec.ts`: the host's real wiring with only the creation of the
  Phaser game stubbed: the loads for a teacher (6 quizzes, 12 finished games) and a student (the room only), the bridge's calls and intents
  (retry, editQuizzes, refreshRoom, refreshHome, quizPage, finishedMore, signIn), a refused Open room, close, the open room poll
  driven by real `visibilitychange` events, `liveToken`'s rule, renewed before a live
  socket opens, the visits disposed and the canvas refit stopped when the page goes, and the visibility and timers a visit is given.
- `engine/*.spec.ts`: the connection and the room's state, see `engine/CLAUDE.md`.
- `sheet.spec.ts`: with `?sheet=1` and `?sheet=2` the host makes no HTTP call and the Sheet scene runs
  and marks the page ready (a real Phaser game on the Canvas renderer); and the real host starts so
  that its game canvas, its baked textures and its names are never opaque pooled canvases.
- `look/fish.spec.ts`, `look/fish-baked.spec.ts`, `look/scenery.spec.ts`, `look/scenery-baked.spec.ts`:
  the drawings, see `look/CLAUDE.md`.
- `scenes/flow.spec.ts`: Home and Boot on Phaser with a fake bridge, the quizzes' icon pager, the finished list's wheel, drag, presses, more and listeners, Home's redraw leaving nothing behind, (`testing/fakes.ts`,
  `testing/spec-clock.ts`, `testing/scene.ts`).
- `scenes/lobby.spec.ts`: from a teacher's and a student's Home to a started game on the same visit,
  the picker, a tap and its swim through a half-size camera, a refused Start, every final state, and
  that Back, a new visit and the game's destroy each leave no socket, timer or listener behind. The
  visit runs on the engine's `FakeTime` and `FakeNet`; no real socket and no real time.

- `scenes/round.spec.ts`: a hook round played by a player to its reveal and the ranking, the break after it (the
  swallowed one spat out slimed as it starts, every fish swimming back to its slot, a point for a tap, the rainbow)
  and the next question, a break rebuilt from a snapshot, fish swimming in a net question with the bar kept, a watching host, net rounds to a torn
  net and a pulled sack with the typing bar appearing, sending, coming back after a refusal and leaving, Quit and
  the game's destroy leaving nothing behind, a join mid-question, mid-reveal and in a pause, a reveal with no next
  moment, and a saved ranking from Home. Then the host and the edges: the menu by the gear and Esc over a game that
  runs on, closed by its close, the scrim and Esc, a player's Quit against the host's Pause, Resume, Quit and End
  game, the bar under it, a class of 30 and of 3; a watching host's screen; a question of two and of three answers (the
  resting anglers and their asker, a tap at a resting spot, a rejoin mid-question and mid-reveal, a watching host);
  Reconnecting with Back; another tab and every other final state; the phone held upright; an early end;
  reduced motion. And: a press on the gear, End game or Quit held through a redraw or made in the frame that drew it, an answer in flight across a reconnect, a refusal not matched to it, the phase latched
  through a clock stepped back, a room closed under the bar, a tap on a moved tag, the ranking's order and medals, a
  draft brought back only in its own room and question, and the fail-stop at a throw in the stage, the question's
  panel, the bar, the menu and the ranking (`scenes/lobby.spec.ts` the lobby's; `scenes/guard.spec.ts` a
  time event, Home's create and its `settle` redraw, a render, Sideways, Boot's and Sideways' create on READY, the
  notice, its armed Reload, a held key, its fit in Open Sans on a 290 by 163 stage, a destroy that throws; `sheet.spec.ts` the real host's own frame loop).
- The scene specs' game (`headlessGame` in `testing/scene.ts`) runs on the Canvas renderer, so every drawing is baked
  as in a browser; a `Phaser.HEADLESS` game bakes nothing and its Graphics have no bounds, so a stale texture cannot
  show there. After every step it scans each scene for an Image on a removed texture and a Container whose
  `getBounds` throws; a top-level `afterEach` (`scenes/guard.spec.ts`) fails any spec with such a find or with an
  error that stopped a game and was not taken by the spec (`takeDrawingErrors`, `takeStaleDrawings`). `fit.spec.ts`: the
  canvas refit, in a real stage element, and the observer let go when stopped.
- `scenes/round-tags.spec.ts`: the extreme answers at every hook in the scene's room and move, whole on the stage
  and clear of the top bar. `answer-field.spec.ts`: the question in the bar under a simulated keyboard.
- `sheet.spec.ts` also plays `?demo=rounds` moments to their ready mark with no HTTP call and no real socket.
- `SpecClock` steps frames and lets the browser through only every 20 ms of real time (`until` after each step), so
  a scene-flow spec costs little real time; a wait that outlives its game rejects naming itself, and `FakeTime`
  fails rather than spin on a timer that sets itself again at once.
- `scenes/flow.spec.ts` also covers Home's Close room question; `scenes/lobby.spec.ts` the lobby's, a room
  closed in the lobby landing on Home, and Start held through a redraw or pressed in the frame that drew it (`mouse` in `testing/scene.ts` drives Phaser's own
  input manager, so the hit test is real); `tangerine-fisher.component.spec.ts` also `browserDevice`.

The look of the screens is checked by playing and on `scripts/fisher-rounds.mjs`'s pictures. The look of the drawings is checked on the contact sheet picture.
