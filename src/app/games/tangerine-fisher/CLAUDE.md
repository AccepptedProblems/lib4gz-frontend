# games/tangerine-fisher

Owns: the Tangerine Fisher game at a course's `games/tangerine-fisher` address, a live class
quiz drawn by Phaser 3 inside one Angular host. It has Boot, Home, the Lobby, the rounds
(`Round`, its drawings in `RoundStage`) with its menu (`scenes/round-menu.ts`: the standings, Quit, and the host's
Pause, Resume and End game) and the break's ranking board (`scenes/break-board.ts`), the final ranking (`Ranking`),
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
  Back and the game's destroy both reach. It focuses itself only under a fine pointer. It fades in and out by a CSS
  opacity transition over `C.ui.fadeMs`. `remove(true)` takes its listeners off and makes it disabled and `inert` at
  once, and leaves the element in the page; the round takes that element out `fadeMs` of the scene's time later, and
  every one still fading at once on `BROKEN`, `shutdown` and `destroy`.
- `bridge.ts` is the one seam. The host sets data, listens for intents and answers the
  bridge's `calls` (`openRoom`, `closeRoom`, `ranking`, promises that reject with a text for people,
  bounded by `C.net`; and `liveToken`, which never rejects). Scenes read data, listen for
  `dataChanged`, fire intents and make calls. Scenes and `look/` never import Angular, a service, or anything under
  `app/components/`. Scenes get the bridge from the game registry with `bridgeOf(scene)`.
- Every Phaser Graphics call of the game lives under `look/`: scenes compose its widgets and
  never draw. A grep of the folder for `(add|make).graphics`, `.fillStyle(`, `.lineStyle(`,
  `.fillRect(` and `.fillCircle(` must hit only under `/look/`.
- `testing/` is imported only by specs.
- A scene never empties itself with `scene.children.removeAll(true)`: on a scene's list the argument only skips a
  callback, so nothing is destroyed and a button taken off the list still takes presses. Boot empties itself with
  `clearScene` (`look/ui.ts`); Home's redraw destroys each object on its list but those its `Fades` owns.
- What comes or goes inside a screen fades (`scenes/fade.ts`, `Fades`): each redraw hands the scene's one `Fades` its
  objects by name. The `Fades` then owns them: it alone destroys them, on the name's next redraw, after their fade out
  and at `clear()`, which each scene calls in its end. A scene never destroys what it handed over, and Home's redraw
  skips what its `Fades` owns. A fade multiplies the object's own alpha and never blocks or delays a press: a fade in
  starts at 0.001, not 0 (Phaser hit-tests nothing at alpha 0), so a button takes a press in its first frame, and a
  name drawn again stands at once at the alpha it had reached. A leaving object loses its input (its container's
  children's too) the moment it leaves. Until it is destroyed, every `draw` and `tick` of the helper moves the leaving
  objects that sit directly on the scene's list to its end, in their own order, so each is drawn last among the objects
  of its own depth, also over what the scene drew after it left. No depth changes, and the rest keep their order. A fade moves at most
  34 ms in one frame. Not faded, on the owner's word: a fish that joins or leaves, a change of scene, and the hooks,
  tags, net, octopus, school, ripples and aimed mark, which keep their own motion. The fades stay under reduced motion.
- `Device` (`device.ts`, `DEVICE_KEY` in the registry) is everything the game asks of the device: whether a
  phone is held upright, whether its person asked for less motion, whether it has a precise pointer, and a reload of the page. The host gives `browserDevice` (the
  screen's own orientation on a screen whose short side is under `C.ui.phoneMaxPx`, so a landscape keyboard
  never turns it; the orientation media query where that is unknown; `prefers-reduced-motion`; `(pointer: fine)`); specs give
  `fakeDevice` (`testing/scene.ts`, a precise pointer off until a spec sets `fine`). Scenes read it every frame through `upright(scene)`, `motionOf(scene)` and
  `finePointer(scene)`, so a turn or a changed setting takes effect with no reload. Nothing else reads the orientation, the motion setting or the pointer media query.
- `Sound` (`sound.ts`, `SOUND_KEY` in the registry) is the music and the one switch for all sound. It is plain TypeScript on the Web
  Audio API: Phaser's own audio stays off. The host makes `browserSound()` and disposes it in `ngOnDestroy`, and gives a
  `silentSound()` (no request, no audio, the switch held in memory) in the `?sheet` and `?demo` modes; specs give `fakeSound`
  (`testing/scene.ts`). Scenes reach it with `soundOf(scene)`. The Lobby's `create` calls `play()` and Home's `create`
  calls `stop()`; the round and the ranking leave it alone. The choice is in `localStorage` under `lib4gz.fisher.sound`
  (`off`; absent when on). The tune is `public/audio/fisher-loop.ogg`, else `.m4a`, fetched with `fetch` (never the
  Angular HttpClient) at most once. Before the browser allows audio the context stays suspended: the tune starts at the
  next `play()`, the next tap or key (`pointerup`, `keydown` or `click` on the document, in capture), or when the tab shows again. `fx(name)` is one short sound (`choose`, `tap`, `press`, `send`, `pick`; numbers in `C.ui.sound.fx`) made from one oscillator
  and one gain on the tune's own context, nodes let go when it ends. It is called from a person's action, so when sound is on
  it makes the context if none exists; a sound asked for while the context is not `running` is dropped (it asks the context to resume and schedules nothing: a suspended clock stands still, so queued sounds would all start together at the wake), and the first sound on a fresh page may be lost. A tap or key (`pointerup`, `keydown`, `click`) and a tab shown again also resume a suspended context while sound is on and the sound is not disposed, also after the tune failed (the tune's failure latch is unchanged: no retry, no second log), and make no context; the menu's scrim, Esc, the Sideways cover and Reload sound nothing. It does nothing while sound is off, the tab is hidden or after `dispose()`, and its failures are
  silent and never set the tune's failure latch. One action makes one sound: `button` and `iconButton` (`look/ui.ts`) call `press` themselves right after
  the action, on the `Sound` taken before it (so the speaker is heard when it switches on and not when it switches off). What is not a drawn button plays its own
  name and no `press`: `choose` in `Round.chooseHook` (tap or key, only when sent), `tap` for a water tap the engine took (round and lobby),
  `send` in the typing bar's `send` when the engine took the answer, `pick` for a fish card on the picker or the fish screen when the pick changes.
  The speaker button (`iconButton` `sound-on` or `sound-off`, `keepPress` name `sound`, `C.lobby.touch` square) stands at `C.lobby.sound.x` on every
  state of the Lobby, the fish screen included, and beside the close in the round's menu (`MenuModel.sound`, `MenuActions.sound`).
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
  the moment (`late-pick` answers `auth` with `choose`, and its `enter` with that `joined`) and sets
  `document.documentElement.dataset['fisherDemo']` to `ready` when it is worth a picture, `C.ui.fadeMs` later than
  that so the fades have ended.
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
  a room exists. When the host's `closeRoom` call succeeds for the room on the bridge, the host calls
  `Visits.check` with that room's `liveUrl` and `liveToken` (`checkRoom` in `engine/`): one socket outside any visit,
  which the server uses to stop a game still running there at once.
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
  `visits.current` and opens none. A change of scene does not close it. In the room with phase `lobby` (a join or
  rejoin that landed in the course's next room, which `joined` does not name) the round scene raises `refreshRoom`
  once and dims under "Connecting…" until the next write of `data.room`: a room starts the Lobby on it (a new visit),
  none goes Home with "The room was closed.", and no write within `NET.roomCheckMs` goes Home. It starts the Lobby
  only on the room read again, never on the visit's room unread.
- It is closed by: Back on the Lobby, Quit in the round's menu, Back on a round's board or on the ranking, and the
  end of the 10 s count on the notices that take a player Home by itself (`visits.end()`, then Home); the game's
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
  state agrees, or `C.lobby.pendingMs` passes. The mode button alone also waits until `C.lobby.modeHoldMs`
  have passed since the press (a double click must not switch twice). A refusal clears only the mark it was for (`refusal.of`). A fish stands where its server `swim`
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
- While the status is `choosing` (a newcomer of a running game) the Lobby draws the fish screen: the eight fish with
  `LobbyScene.picked` marked, else the look of `choose` when it is one of the eight, else none; a tap only sets `picked`
  (nothing is sent), and Join game (`keepPress` name `enter`, off while nothing is marked) calls `live.enter`, which takes only the first
  call (a second tap before the redraw calls it again and is refused). Back
  is the only other button: no roster, no count, no Start, no Close room, no Watch or Play. `picked` is cleared only
  in `create`, so it survives a drop and the server asking again within the visit.
- A room closed while the Lobby shows (its host's Close room, a close from Home, the lobby's expiry: the visit
  ends as `room-closed`) ends the visit and starts Home with `{ notice: 'The room was closed.' }`.
- The lobby and the round scene word every status that is not "in the room" with `boardWords` (`scenes/over.ts`),
  an unknown one included, except that the Lobby draws the fish screen for `choosing` (only a `choosing` reached in
  the round is worded, on the dim with Back) and that a player other than the host in the round, on `room-closed`, reads "The host
  closed the room." only when the status's `reason` is exactly `HOST_CLOSED` (`engine/wire.ts`) and `boardWords`' "The room was closed."
  otherwise, with no reason too (the host and the lobby always read `boardWords`), and run its one button with `runBoardAction`: Try again, Sign in, or Play here,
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
  snapshot alone. The drawings are `RoundStage.frame`; the widgets are three groups redrawn when their key
  changes (the question's strip or the reveal's line in it; the top bar with its buttons, badge, clock, count, waits, toast; the break's ranking board). The time
  bar, the seconds' colour and pulse and the board's rows' y are set every frame, outside the keys.
- One cream strip along the bottom holds the question from its lead-in through its reveal: the same rectangle in all
  three, for a hook and a net question and after a rejoin. Its height is worked out once per question from its text
  alone (`C.round.strip`: letters from `maxPx` down to `minPx`, content never under `cellH` or the result's two lines
  at their biggest letters); the result's lines shrink to fit it and the strip grows only when they cannot at `minPx`.
  A net question's strip stands `barRoom` higher in the lead-in, the question and the reveal alike. The left cell
  holds "Starts in" over the seconds in the lead-in, the seconds over the count while the clock runs (red and pulsing in
  the last quarter, not pulsing under reduced motion), and "Next in N" in the reveal.
- The time bar (`look/time-bar.ts`) lies along the strip's top edge from the lead-in through the question, none in the
  reveal. Its fraction is 1 in the lead-in and then the time left over `clockMs`, a net question's end being its
  current `clock.deadline`. It counts as the seconds do: it reaches 0 `C.round.marginMs` early and never rises toward the same end. Green above half, amber down to a quarter, red below (`C.round.timeBar`).
- Countdowns read the server's deadline (`opensAt`, `opensAt + clockMs`, `clock.deadline`, `nextAt`, `until`)
  and reach 0 `C.round.marginMs` early. A countdown never goes up while it counts to the same moment: the
  estimate of the server's clock can step back just after `joined`. The net's progress is `(now - opensAt) / (deadline - opensAt)`: a later
  deadline slips it, an earlier one jumps it, and once `clock.safe` it stays where it was.
- In an open hook question a player's other fish are hidden by the scene itself (`object` and `label`), once the
  school has faded in (`SCHOOL_FADE_MS`), on top of the school and of the server sending none. A watching host
  never sees the school.
- A fish stands on its server swim, in every phase and kind of question: the scene keeps no place of its own and no swim
  across a `joined`. The server gives each fish that bit a hook its place under it with a swim sent right after the
  `reveal` (to everyone; a snapshot carries it), so in a hook result a fish that bit eases toward its swim, and until that
  swim comes toward the one held (its bite for the reader's own fish; where it stood at the open for another player's). A
  drawing that holds a fish wins over its swim: in a reveal a fish with no bite stays where it was (pushed apart from the
  others' octopi), the sack, a net question's net (held `C.round.netInside` within the water the net was cast over, and
  lifted with it) and an octopus. After a change of phase or of an octopus's hold it swims to an exact place at
  `C.round.catchUp.perMs` and keeps to it once there: the end of a reveal, an octopus's spit, a `joined` whose snapshot
  puts a fish elsewhere; a place the scene eases toward is never neared faster than that either; nothing jumps. No scene puts a fish back on its slot, a torn net's result included (each freed
  fish goes to its swim): the server never does either, and a fish with no swim stands on its slot (the grid is only where
  a fish stands before its first swim). What a hook result draws beside its fish reads `reveal.players[].hook` and the
  hooks' points: names show only for the reader's own fish, the fastest and a fish alone on its hook; the points' column
  stands beside the right hook. Against a server older than the places, the fish of one hook stand on its point.
  A tap sends a hook only while a hook question's clock runs, when it lands
  within `C.round.hookHit` sea units of a used hook's point (the nearest) or on its tag where it shows; anywhere else in the
  water, a resting angler's spot included, and in the lobby, a break, a lead-in (the hooks are not cast yet) or a net
  question, a point. The engine sends only what the server takes (`canTap`).
- A player who is not a member of the open question (`state.notMember`, from the snapshot's `member: false`) sends
  no hook and no answer (`canTap`, `canAnswer()`: no typing bar) and reads "You can answer the next question." on a
  plate just above the strip, left-aligned with it (`C.round.lateLine`), from the lead-in through that question's reveal, in the room only.
- A hook question uses all four hook spots, the first three or the middle two (`usedHooks` in `engine/wire.ts`); its
  `options` hold null at an unused spot, and `spotUsed` is the one test of a spot. At an unused spot the stage shows no
  hook and no tag and its angler stays `idle`, from the lead-in through the reveal and on a rejoin; the asker asks
  there all the same. The tags keep the room `hookRoom` gives with all four hooks.
- A break (`break` phase) is open sea: no hook, school, net or question strip; every fish and its swims seen (a break
  moves none), `break.rainbow` and `break.slimed`, and one quiet line, "Next question in N", counted to `break.until`. The server
  does not say a Pause is set: after a reveal with `nextAt` null before a question that is not the last, the break
  ends in that pause, so its line reads "Break" with no number (`breakCounts`). A fish in
  `break.slimed` that an octopus holds from the reveal is spat out over `C.round.spitMs` from the break's first frame;
  one with no octopus (a join mid-break) only shows its slime, which `question.slimed` keeps through the next question.
- The start countdown is the break with `first` (`break.first`, kept by the engine from the message and the snapshot): no
  ranking board and no line, and in the middle of the sea (`C.round.startCount`) the big word from the time left to
  `break.until` on the server's clock, without `marginMs`: "3" over 3000 ms, "2" over 2000, "1" over 1000, else "Let's go!".
  It never goes up while it counts to the same end (`startSeen`); each change pops (`pop`), not under reduced motion. The
  menu reads "The game is starting". A Pause ends it as any break: `paused` replaces it. A break with no `first` is the
  plain break.
- The break's ranking board (`scenes/break-board.ts`, numbers `C.round.breakBoard`) stands at the right of the sea under the
  badge and above the break's line, in the `break` phase only, not over a final board and not in the start countdown. Its rows are `standingRows` with a
  maximum of `max` (10): the top ten, or the top nine and the reader's own row under a gap. A row shows its place, an arrow
  (drawn in `look/ui.ts`) with the places moved or a dash for none or unknown, the fish, the name, the points and `+N` when
  points were won; the reader's is the white row with a tangerine tint over it and "YOU". It is the third widget group, at `R.depth`: above the fish, under
  the menu, with nothing interactive, so a tap on it reaches the sea. It is drawn again only when the break, the rows or
  `state.change` change; every frame only sets the rows' y and which rows are drawn. A row that was among the rows shown before the
  reveal (worked out from `change.place` as `standingRows` would have shown them, the pinned slot under its gap
  included) starts at its old y, holds `holdMs` and eases to its new y over `slideMs`, counted by the scene's time from when
  that break's board first showed. A row that was not (it came from below them, or has no old place, a player who joined
  mid-break among them) does not slide: it is not drawn during the hold and the slide and stands at its rest y from the
  slide's end, where it fades in, so no two rows hold or rest at the same y. With no `change` (a join or rejoin mid-break), when every `place` of it is null
  (the first question: nobody had points, so the places were only the order of joining; the gains and dashes show), or under reduced motion
  the rows stand in place at once. Once rows stand in place for a break they stay so, motion back or not. A redraw
  (a roster change) keeps the slide's clock.
- The swim area the school covers is `C.round.swim` (x 20 to 1580, y 200 to 880 sea units), a copy of the
  backend's swim bounds in `FisherProperties`: the server does not send it, and clamps a tap outside it. The sea's
  size, speed and hooks are the server's and arrive in `joined`; `C.lobby.maxPlayers` copies `max-players`.
- The typing bar shows while `live.canAnswer()` and the game is not covered for being held upright. What became
  of my answer is the engine's alone (`live.myAnswer()`): the line says "sending…" until the server's word and
  "sent" only after it; the scene keeps no copy. When the bar is taken away with nothing of mine taken or on its
  way (a drop, the phone turned) what was typed comes back in it; else an answer the server did not take
  (refused, or lost with a drop) comes back in it.
- On the page a question is the same question only when its `n` and its `opensAt` both are: a `joined` may land in the
  course's next game at the same number. `RoundStage` takes a question that differs in either as new, and the reveal plan
  of the last one goes with it; one that lands already in its reveal is drawn as on a fresh page, a fish with no bite
  held where its swim puts it at that frame's server time (where it stands, not where that swim began). The typing bar's draft
  (`DRAFT_KEY` too) holds both. A reconnect inside the same question or its reveal keeps the hooks and the reveal plan.
- A new question puts each hook back at its place before it sets the hook's answer: a tag is fitted to the room above
  the hook where it is then, and a hook still reeled up from the last reveal has almost none.
- A hook's tag is fitted in `hookRoom` and then moved by `tagShift` (`round-stage.ts`), so an answer is never
  hidden under the corner's gear or the badge nor off the stage: inward within its room if that clears them, else down to
  `C.round.barBottom` over the water, scaled about its foot only when even that is too tall. A tap and the scene
  read the moved box (`tagOf`), not `Hook.tagBox`.
- In a net round the fish's names sit just over the net's mesh (`NET_LABEL_DEPTH`). The ranking keeps the server's
  order; a medal follows the place, so a tie for first shows two golds.
- The keys ONE to FOUR and the number pad's choose a hook: `Round.digit` takes the key (not its auto-repeat, nor one pressed with Ctrl, Alt or Cmd) and
  calls `chooseHook(spot)` with `usedHooks(count)[key - 1]` (four answers: 1 to 4 left to right; three: spots 0 to 2; two: the middle pair); a key past the hooks in use
  does nothing. `chooseHook(spot)` is the one path by which a tap on a hook or a key chooses it: it sends `live.tap({ hook })` (so `canTap` decides)
  and returns whether that was sent; it sends nothing and returns false unless the status is `in-room`, the question is a hook question whose clock runs, the spot
  is in use, the menu is closed, the stage is not covered by Sideways and the reader is not a watching host (a non-member's tap `canTap` refuses). The listener is on
  `keyboard`'s `keydown`, set in `create` and taken off in the scene's end with Esc's; nothing captures or prevents a key, so a digit typed in the net round's bar types. Phaser hears the whole window, so `digit` ignores a key whose target is an `input`, a `textarea`, a `select` or an editable element anywhere on the page. Keys work
  with or without a precise pointer; only the numbers on the tags depend on it (`RoundStage.frame`'s `keys`: a tag shows its number only while a hook question's clock runs, not in a reveal, and not for a watching host or a non-member).
  The number is decoration: `Hook.tagBox` is the plate alone, with or without it, so it moves no tag (`tagShift`) and widens no tap box; the disc may hang past the plate and be cut by the stage's edge.
- Feedback. The stage draws the reader's own choice as hook mode `aimed` (`RoundStage.aimedHook`), and the mark must not outlast what the server agrees with. `Round.chooseHook` and the water branch of `tapSea` tell the stage each tap the engine sent (`RoundStage.chose`: question, hook or null for water, server time). The reader's last tap the engine sent decides for `C.round.aimWaitMs`: a hook tap marks that hook (so it shows the very next frame), a water tap marks none. Outside that wait, with no tap, or once the connection has been lost since the tap (the stored tap is dropped in any frame whose status is not `in-room`), the reader's own server swim of this question alone decides (`at` not before `opensAt`, ending on a used hook). The stored tap counts only for the question it was made in. It is `locked` once the answer is locked (`answered`); the clock's close (`opensAt + clockMs`)
  and every phase but the question (the reveal included) end it. None for a watching host or a non-member. A tap the engine took on open water (`live.tap` true, not one that chose a hook) adds a ring (`look/ripple.ts`, `Round.ripples`, `Lobby.ripples`) at that stage point; both scenes tick it from `update`
  with the scene's time and destroy it on `shutdown` and `destroy`. A held button is painted pressed (`look/ui.ts`); that look is paint only and never decides whether a button fires. It ends at a release on the button, on leaving it, at `Button.release()` or at the next release of any pointer that the button's own scene hears; a release taken by a scene above (the Sideways cover) is not heard, and the look then stays until the next one. Home's finished list ends it on a Ranking button when its press becomes a drag (`Button.release`).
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
  hook and was made in that question (`at` not before the question's `opensAt`) at full strength and the rest faint: the server sends no other per-player answer, so a net round shows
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
- A person other than the host (`state.me` differs from `state.host`) is taken Home by itself `C.round.hostEndMs`
  after the scene first showed one of two notices: an early `ended` (`RankingStart.leave`, set by the round: "The host ended the game." on a plate under the
  columns) and a final board for `room-closed` (in the round's board "The host closed the room." when the close's reason is exactly `HOST_CLOSED`,
  else `boardWords`' "The room was closed.", which serves the round's host board and a player's board for any other reason; the Lobby never draws `boardWords` for `room-closed`: it goes Home with its own notice). Each shows "Back to Home in N", whose text alone is set every frame
  from the scene's own time (`update`; no timer; the ranking's notice is never drawn again, the round's board may be drawn again
  by its own clock key and keeps a press on Back through `keepPress`; the count never goes up); at 0
  the scene does what its Back does. `leaving` in each scene lets Back and the count's end in one frame leave once.
  The host, a game played to its end and a saved ranking show neither.

## Verify

Run from the repository root as its `CLAUDE.md` says. Specs:

- `tangerine-fisher.component.spec.ts`: the host's real wiring with only the creation of the
  Phaser game stubbed: the loads for a teacher (6 quizzes, 12 finished games) and a student (the room only), the bridge's calls and intents
  (retry, editQuizzes, refreshRoom, refreshHome, quizPage, finishedMore, signIn), a refused Open room, close and the check after it, the open room poll
  driven by real `visibilitychange` events, `liveToken`'s rule, renewed before a live
  socket opens, the visits disposed and the canvas refit stopped when the page goes, and the visibility and timers a visit is given.
- `sound.spec.ts`: the music's rules on fake Web Audio, `fetch`, storage and tab (the default, the saved choice, play once, the AAC fallback, a hidden tab, a context that
  waits for a tap, a failure, a storage error, a fetch or decode landing after dispose or `set(false)`, also on the fallback file, a `close()` that throws or rejects, dispose, and the short sounds: each name's nodes and numbers, nothing while off, hidden or disposed, the context made or resumed by `fx`, a sound dropped on a context that stays suspended, the wake by a gesture or a tab shown again also after a failed tune, a rejected resume, `play` after a sound that found no context, a failure that never throws and never silences the tune). `look/ui.spec.ts`: a `press` right after a button's or an icon button's action and none when the action throws or the button is disabled; `tangerine-fisher.component.spec.ts` also checks that the silent sound's `fx` makes no context. Also: `scenes/lobby.spec.ts` the lobby playing and its speaker (the fish screen's too) and its `pick`, `tap` and `press` sounds, `scenes/round.spec.ts` `choose`, `tap`, `send` and `press` ("the sounds of a player's actions", and the keys' choose),
  `scenes/flow.spec.ts` Home stopping the tune, `scenes/round.spec.ts` the menu's speaker, `tangerine-fisher.component.spec.ts` the real and the silent sound (no context made), its gesture listeners and its disposal.
- `engine/*.spec.ts`: the connection and the room's state, see `engine/CLAUDE.md`.
- `sheet.spec.ts`: with `?sheet=1` and `?sheet=2` the host makes no HTTP call and the Sheet scene runs
  and marks the page ready (a real Phaser game on the Canvas renderer); and the real host starts so
  that its game canvas, its baked textures and its names are never opaque pooled canvases.
- `look/fish.spec.ts`, `look/fish-baked.spec.ts`, `look/scenery.spec.ts`, `look/scenery-baked.spec.ts`, `look/ripple.spec.ts`:
  the drawings, see `look/CLAUDE.md`.
- `scenes/flow.spec.ts`: Home and Boot on Phaser with a fake bridge, the quizzes' icon pager, the finished list's wheel, drag, presses, more and listeners, Home's redraw leaving nothing behind, a held Join dipping and coming back on release, elsewhere or leaving it, a Join button held by one pointer while another releases elsewhere (the action fires on the holder's release, the look is not stuck), a Ranking button back at rest the moment its press becomes a drag, (`testing/fakes.ts`,
  `testing/spec-clock.ts`, `testing/scene.ts`).
- `scenes/lobby.spec.ts`: from a teacher's and a student's Home to a started game (the countdown, then question 1) on the same visit,
  the picker, a tap and its swim through a half-size camera, a refused Start, every final state, and
  that Back, a new visit and the game's destroy each leave no socket, timer or listener behind. The fish screen: its
  buttons, a mark kept on this device through a drop and forgotten by a new visit, Join game sent once (pressed twice, held through a redraw, in the
  frame that drew it, under the Sideways cover), a full room after it, the game ending, a room closed, another tab, an
  unknown or unreadable look, and Back and the game's destroy leaving nothing. The
  visit runs on the engine's `FakeTime` and `FakeNet`; no real socket and no real time.

- `scenes/round.spec.ts`: a hook round played by a player to its reveal and the ranking, the break after it (the
  swallowed one spat out slimed as it starts, each fish where the server says and the ones that bit at their places under their hooks, a point for a tap, the rainbow)
  and the next question, fish keeping their places (through a hook question's lead-in and clock, each fish that bit at its server swim's place at the result with no two on one point and the names and points beside them, the frames between the reveal and its swims, through the break, the next lead-in and clock with a swim said again moving nothing, a tap swimming a fish from its place, a net question, a torn net and a sack, a result it took no bite in, a watching host, a rejoin in the reveal, the break, the lead-in and the clock with the snapshot's swims, a fish that swam while the reader was away, a reconnect into the course's next game showing nothing of the last, also at the same question number in its clock and in its reveal, a reconnect that lands in a lobby leaving the round for the Lobby of the room read again (its title, roster and Start; a student's and a watching host's), or for Home when that read finds no room or never answers, a fish with no bite held where it stands when the page meets a reveal with its question (a fresh page, a reconnect, a tab hidden from the break), a fresh landing, a restart, no jump at each change of phase, a torn net's fish going to their swims, who has answered on a watching host's screen), the start countdown (each second's word, the hand-over, a rejoin, reduced motion, a Pause, a tap, a clock stepped back), the break's ranking board (the places moved, the points won, the slide's start, hold and end, reduced motion, a rejoin mid-break, a watching host, a class of 30, a tap on it swimming the fish), a break rebuilt from a snapshot, fish swimming in a net question with the bar kept, a watching host, net rounds to a torn
  net and a pulled sack with the typing bar appearing, sending, coming back after a refusal and leaving, Quit and
  the game's destroy leaving nothing behind, a join mid-question, mid-reveal and in a pause, a reveal with no next
  moment, and a saved ranking from Home. A player not a member of the open question: the line and no hook, tag, point
  or answer in a hook clock, a point in its lead-in and in a net question, the line through a reconnect inside that
  question and not after, a join during a reveal with no line of theirs, none for a watching host; and a `choose` after a
  reconnect in the round, under the dim with Back. Then the host and the edges: the menu by the gear and Esc over a game that
  runs on, closed by its close, the scrim and Esc, a player's Quit against the host's Pause, Resume, Quit and End
  game, the bar under it, a class of 30 and of 3; a watching host's screen; a question of two and of three answers (the
  resting anglers and their asker, a tap at a resting spot, a rejoin mid-question and mid-reveal, a watching host);
  Reconnecting with Back; another tab and every other final state; the phone held upright; an early end;
  reduced motion. The question's box (the same rectangle in the lead-in, the question and the reveal, lifted for a net
  question, grown for a long one, the same after a fresh landing mid-question) and the time bar (full, draining, its
  colours, a moved deadline, a clock stepped back, empty at 0 seconds, the seconds' red and pulse). And: the aimed mark (shown at once, kept while the swim arrives, gone after `aimWaitMs` with no swim, moved and restarted by a second choice, ended by a water tap, brought back by a late swim, from a swim alone after a rejoin), the ring of a water tap (`scenes/lobby.spec.ts` "puts a ring where a tap on the water was taken" for the lobby's), a water tap hiding the mark for the wait only, a late swim for an earlier choice leaving a newer one marked, the mark ending at the clock's close, the mark after a reconnect from the snapshot's swim alone (a tap lost with the socket, in four cases), a held button painted pressed through a redraw ("paints a held button pressed, through a redraw"), two pointers on a held gear firing it once on the first release and nothing on the second, as before the look existed ("fires the gear once when the first of two pointers"), marks nothing for a watching host or a non-member ("marks nothing for a watching host or a person who is not a member of the question"), a held button pressed by a finger and the mouse and redrawn still opening the menu ("still opens the menu when a finger presses the gear"), the scene input's release listeners back to their count after a held button is redrawn through `keepPress`, released elsewhere or destroyed while held ("leaves no pointer listener on the scene from a held button: redrawn through keepPress, released elsewhere and destroyed while held (a stopped scene is Phaser cleanup, not asserted)"), a tap on a numbered tag and its box and tap box unchanged by the number (`scenes/round-tags.spec.ts`; `look/scenery.spec.ts` for the key disc), the keys' pause, countdown, reconnecting, locked, keyCode 229 and Shift cases and digits typed into fields; a press on the gear, End game or Quit held through a redraw or made in the frame that drew it, an answer in flight across a reconnect, a refusal not matched to it, the phase latched
  through a clock stepped back, a room closed under the bar, a tap on a moved tag, the ranking's order and medals, a
  draft brought back only in its own room and question, nothing typed or sent and no skipped lead-in carried into the next game's question of the same number, and the fail-stop at a throw in the stage, the question's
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
- `scenes/fade.spec.ts`: `Fades` on a real Phaser game (in, a redraw mid-fade, a long frame, out with its input off,
  presses through Phaser's own input in the first frame and on a leaving object, a leaving object kept last among
  the objects of its depth, a leaving container's children with their input off, a name back mid-fade-out, an object
  handed again under another name, the own alpha kept, an object destroyed by someone else, an idle tick, the scene's
  end, a hundred redraws leaking nothing).
  `scenes/round.spec.ts` "fades": the question's box in and out, the clock's tick restarting no fade, a press in the
  first frame and none on a leaving button or scrim, a held button through a redraw mid-fade, a hundred redraws, the
  scene's end and a throw taking away what fades, the typing bar disabled at once and out after its fade.
- `SpecClock` steps frames and lets the browser through only every 20 ms of real time (`until` after each step), so
  a scene-flow spec costs little real time; a wait that outlives its game rejects naming itself, and `FakeTime`
  fails rather than spin on a timer that sets itself again at once. `play` does not move the server's time, so a
  place swim said after a reveal needs an `at` before it (the question's end) for the fish to have swum.
- `scenes/flow.spec.ts` also covers Home's Close room question and the notice fading out over Home drawn again
  within its fade; `scenes/lobby.spec.ts` the lobby's, a room
  closed in the lobby landing on Home, and Start held through a redraw or pressed in the frame that drew it (`mouse` in `testing/scene.ts` drives Phaser's own
  input manager, so the hit test is real); `tangerine-fisher.component.spec.ts` also `browserDevice`.

The look of the screens is checked by playing and on `scripts/fisher-rounds.mjs`'s pictures. The look of the drawings is checked on the contact sheet picture.
