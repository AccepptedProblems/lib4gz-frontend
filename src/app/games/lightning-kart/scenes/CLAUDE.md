# games/lightning-kart/scenes

Owns: every screen of the game, the Race scene and its parts (the input, the HUD, the
question panel, Splash, the badge, the crackle, the fx), and the widget kit. The game's
rules that cross folders are in the `CLAUDE.md` one folder up; paths here are written from
that folder.

## Rules

**The stage and the menus**

- Scenes work in stage units, 960 by 540. The canvas is that times the pixel ratio (capped
  by `C.ui.maxPixelRatio`) and each scene's `create` calls `setupStage` first, which zooms
  the camera to match. Never read `scene.scale.width` for layout.
- The widget kit is `scenes/widgets.ts`. A `button` caption keeps the case it is given:
  scope rows stay as written, menu commands are given in upper case;
  `cornerButton` upper-cases its own. Every menu scene (Home, How to Play, Scope, Garage, Pick, Lucky Draw, Ready, Result)
  calls `backdrop` right after `setupStage`; the Race scene does not, its shader covers the
  stage. The skew is one fixed px value, `C.ui.button.skew`, on every height. Accent colours
  are palette roles in `C.ui.accent`.
- On Scope, a row under `C.minQuestions` is, for a teacher (`bridge.data.teaches`), a live button
  reading `Name · N   ADD QUESTIONS`, the name cut with an ellipsis to fit the row, and a tap fires
  the `addQuestions(scope)` intent. For a student the row stays greyed and reads "needs" and
  the value of `C.minQuestions`. `Scope.addQuestions` does nothing for a student or for a row
  that can race.
- Scenes change with a plain `scene.start`; there is no transition between menus.
- START on Ready runs what the race needs behind a GET READY panel (`scenes/loading.ts`): an
  ordered list of steps, each a line for the player and slices run one per frame after the
  panel is drawn, a slice sync or a promise the panel waits on, which must settle; the bar is
  slices done over all; after a slice's promise settles one frame is skipped, so the bar's move
  is drawn. A running slice may change its step's line through the `say` it is given: the deal
  says the server is waking after `C.net.wakeMs` (the deployed server scales to zero). Its three buttons are off meanwhile, and a slice that throws or rejects
  removes the panel, gives them back and notes it beside START (a rejection's string as it
  is, fitted by `C.ui.ready.note`, anything else a fixed line). The load stops on the scene's
  shutdown and on the game's destroy, which does not shut scenes down, and a stop runs each
  step's `cancel`. A deal cancelled by Back or Scope, or timed out, may already have created
  its race on the server. The steps are the road (in the Race scene's key, WebGL only, none once
  painted), the server's deal, then the start, so the panel shows on every race. Back and
  Scope are live during the deal alone, raised over the panel; leaving shuts Ready down, and
  the deal step's `cancel` aborts the call. The dealt race lives only in its `startRace` call
  and reaches the Race scene in its start data (`RaceStart`). Which renderer the game has is
  `renderMode` in `render/mode7.ts`, beside the one message `NO_WEBGL`: on `canvas` (a browser
  without WebGL) START shows that message and deals nothing; on `headless`, which only the specs
  make, the game draws nothing but deals and races. The bolt's pulse is dropped under reduced motion, the bar and the line stay.
  Result's Race again starts Ready with `again`, which presses START as it opens.

**Input**

- Menus take pointer input only (`widgets.ts` `button`, and Home's tap zone on its racer,
  which fires on a press and release over it like a button); no menu reads the keyboard. The
  Race scene alone reads the keyboard: Left/Right or A/D slide the kart across the road, 1 to
  4 answer (one key per `C.ui.cards.fill` colour), Escape twice within two seconds quits. The
  answer and Escape keys act on a fresh keydown only, never on the OS's auto-repeat
  (`event.repeat`): Phaser drops the repeat only for keys registered with it, and only the
  steer keys are. Holding the left or right half of the stage steers too, except over a
  button or a question card, locked ones included; with two thumbs down, the later one steers
  until it lifts.

**The kart on the road**

- The kart on the road is `look/draw.ts` in a container at its projected ground point.
  While the heading is within `C.ui.kart.topViewDeg` of the camera's it is `drawRacer`,
  the behind view with the driver seen from behind too (the back of the head, no face; the
  face is only where the driver poses: portraits, boards, the picker's cards, Home, the Garage, the Pick scene and Lucky Draw's result cards), drawn in stage pixels (`C.kart.width` times the projected scale times
  `C.ui.kart.behindScale`, container scale 1) with its own shadow blob and flame; the
  driver's lean is that angle over the threshold and the graphics tilts by it times
  `C.ui.kart.leanTilt`, positive (clockwise) in a right bend. Past the threshold it is
  `drawKartTop` under the scene's shadow ellipse: the drawing's nose is along +x, so the
  graphics turns by the heading relative to the camera minus a quarter turn, and the
  container scales by depth and squashes by the pitch, never flatter than
  `C.ui.kart.minSquash`.
- Splash's throws fly to the racer's head (`look/splash.ts` `racerHead`, from the character's
  headgear, the lean and the tilt), where the bubble bursts in water (`drawBurst`) in the landing frame.
  While a trap holds the kart, two Graphics of its own in the kart's container, one under the
  racer and one over it, draw the stun (`drawStun`): stars and drops on a flat ring round the
  head, turning on race time, read from its effects every frame after her tick, so the landing
  frame shows them; when the trap ends they fade over `C.ui.splash.stun.fadeMs`. From behind
  only: on rails the heading leads the camera by at most about 6 degrees, so the local kart
  never reaches `C.ui.kart.topViewDeg`.
- The render depths the Race scene's parts share are in `scenes/depth.ts`, bottom to top:
  the ground, the world (the kart at `world + 1` plus its row over the stage height, the
  badge, its shards and the crackle just over it), the speed lines and vignettes, Splash and her throw, the
  HUD, the flash, the question panel, the shout. The boost's edge vignette is one canvas
  texture `fx-vignette`, the Lightning tier's blue edge another, `fx-vignette-lightning`, each
  drawn once per game behind a `textures.exists` guard, at `DEPTH.lines` under the speed
  lines; `setBoosting` and `setLightning` are called every racing frame, the first fades over
  `fx.speedLineMs`, the second pulses on race time, and neither adds a timer.

**Answers**

- Every answer goes through the `AnswerChecker` (`scenes/answer-checker.ts`) in the race's
  `ScopeChoice`, required; Scope gives every choice `serverChecker`, the bridge's answer call.
  The press, or the countdown running out (index `null`), locks the panel and stops the
  countdown; a press reads `QuestionPanel.usedMs` before the lock and keeps it with the
  answer awaiting its verdict, so the resend sends the same `elapsedMs`; the outcome (counts, streak, chime, flash, Splash) waits for the verdict. With
  none, `update` while racing shows a "Checking…" tag on the board from `C.answer.checkingMs`
  (`QuestionPanel.checking`), asks again once at `resendMs` and voids the question at
  `voidMs`, all on race time from the press; `void` only closes the question. A checker
  that throws or rejects gives nothing; the deadline decides. The scene takes a verdict only
  for the showing of the question it asked about (`QuestionPanel.showing`, new per `show`)
  while the scene runs: closing the panel (a verdict, the void, the finish, a restart) makes
  a later reply for it do nothing, so the first reply wins.
- Item events are dropped while a question is open, locked ones included. The countdown runs
  on race time, the server counts a timeout as wrong, and a question still open or awaiting
  its verdict at the finish counts neither way in the game.

**Splash**

- Every answer sends Splash (`scenes/splash.ts`, drawn by `look/splash.ts`), one run at a
  time: `start` at the press (or the timeout), she slides in and waits empty-handed;
  `decide` at a right or wrong verdict, `leave` at a void one, which sends her out with
  nothing thrown. Wrong: she fires a bubble at the racer's head; it bursts there, the kart
  stops and the racer is stunned for the trap. Right:
  she says "Nhớ uống nước nha" in a speech bubble (`C.ui.splash.say`; Oswald has every
  glyph of it) and throws a bottle the kart catches, which starts the boost. The chime and
  the green flash come with the verdict; a wrong one has no flash.
- She throws once she has arrived, from `max(verdict, press + slide-in)`: the landing comes
  aim plus flight (bubble) or wind-up plus throw (bottle) after that, on race time.
  `Splash.tick`, called from the Race scene's `update` after `placeWorld`, places her and the
  throw from that clock and fires the landing. Her run has no tween or timer and destroys its
  objects when it ends, so a shutdown mid-run leaves nothing behind.
- A new press while a throw is short of its landing lands that one at once and starts a new
  run. A landing (the bubble's burst, the bottle's splash) plays out over `C.ui.splash.popMs`
  in a Graphics of its own at the point the scene gives, whatever run comes next. A finish stops her run, since `update` stops with the race; `landed` also ignores a
  landing in the finishing frame.
- The shot brings the squirt, the burst the pop, the throw a swish, the catch a clink.

**The streak and the badge**

- The Race scene keeps one `Streak` (count and best) from `engine/streak.ts` and only
  reacts. It counts at the verdict, not when Splash's throw lands.
- A right verdict chimes one step further up `C.ui.streak.chime`; a new tier shouts its name
  if its look's `shout` says so.
- A break from `C.streak.loudBreakAt` on plays the STREAK LOST sting, shouts
  STREAK LOST in the danger colour and shatters the badge, below that the badge and the idle
  flame just go. Sound is off by default, so every streak moment must read without it.
- Every frame the tier sets the badge, the idle flame (the tier's colours,
  `C.ui.streak.idleFlame` of the boost flame's length, only while no boost runs; shorter
  than 0.75, the exhaust mouths hide it from behind), the hum's semitones, and at Lightning
  the gold lit boxes (`C.ui.streak.boxScale` times their size, rimmed), the blue edge pulse
  (`RaceFx.setLightning`) and arcs of electricity crackling over the racer (`scenes/crackle.ts`,
  `C.ui.streak.crackle`), each slot snapping on and off on its own rhythm from race time and a
  repeatable noise, so the same race time draws the same arcs. Nothing in the HUD.
- The badge (`scenes/badge.ts`) and the crackle (`scenes/crackle.ts`) are each their own
  Graphics over the kart, never inside `drawRacer` or `drawKartTop` and outside their budgets,
  drawn in both views from the behind view's kart width at the kart's depth, so phase 3 can
  hang them over any racer. The badge is drawn from the count and the tier: from behind over the top of its headgear (`racerTop`), following
  the lean and the tilt; from above over the kart. The Result's best-streak line draws one
  too, its `objects` in the sheet.

**HUD and question panel**

- The HUD (`scenes/hud.ts`): the lap and, beside it, an empty slanted slot top left (phase 3
  puts the position there; draw nothing in it before), the time and the best top right
  under the corner buttons. No speedometer and no effect label: a boost shows on the kart
  (the flame, `C.ui.fx.doubleFlame` times as large for a Double Boost) and the stage (the
  vignette), a trap by the stars round the racer's head.
- The question panel (`scenes/question-panel.ts`) is drawn from `C.ui.cards`, not the
  widget kit, as one block standing on the stage's bottom pad: one card per option, two to a
  row in reading order, a row of one centred, and on them, its shadow `C.ui.cards.gap` above
  the first row, a board with the question, the bar and the seconds. It covers the kart and
  the road while open; the verdict closes it before Splash's throw lands. Card i always takes
  colour, shape and key i + 1; taps and keys 1 to 4 answer by that index. While the verdict is
  awaited the panel is locked (`QuestionPanel.lock`): the countdown stands still, the chosen
  card stays lit and the others drop to `C.ui.cards.lockedAlpha` (all of them after a
  timeout), none lifting under the pointer or showing the hand. The cards stay interactive,
  so a tap on a locked one is not a hold that steers.
- A long option wraps inside its card to at most two lines and the question to at most
  three, a size smaller first and then cut with an ellipsis; both cards of a row take the
  taller height; the rows and the board grow upward; a caption starts at the card's top, level with its
  shape and key.
- One right answer short of a streak tier (`nextTier`, read when the question opens), a ring
  round the board pulses in the tier's colour on race time and an ink tag standing on its
  top edge names it.
- A shout (`RaceFx.shout`) always draws at the same place over the road, above the panel's
  depth; the tallest block's top, its tag and ring included, must stay under a shout's grown
  box (`race-webgl.spec.ts`).

**Result, Garage, looks**

- The Result scene is kept plain: phase 3 rebuilds it for a full room. Its motion is the
  slide-in from below and, after a perfect race, the PERFECT banner's pop and its fireworks
  (`C.ui.result.perfect`), which take the missed list's place and stay under the streak
  line: a fixed number of bursts, each one Graphics redrawn by its own tween and destroyed
  when it ends, so nothing runs on a Result left open. A perfect race is `perfectRace` in
  `scenes/data.ts`: at least one right answer, none wrong, no timeout.
- The best streak reaches Result in the `RaceOutcome` the Race scene passes, never through
  the bridge: the server's result payload has no field for it. Its line shows the race's
  badge (`scenes/badge.ts`) from the first tier on and nothing below. The missed list is the
  questions judged wrong, timeouts included, voids not, each with its right option where the
  save's `answerKey` has an entry; it cuts each question and answer to the panel's line counts and
  stops so that the board, its "and N more" line included, ends above the buttons.
  `C.ui.question.missedShown` and the backend's `MAX_SHOWN_KEYS` are the same number: raising
  one alone lists missed questions without a right answer.
- Result's counts are the server's, from the save of its race id; until it replies they read
  saving, and after a failed save or a 409 they are the game's own tally. PERFECT shows by the
  game's tally and goes, fireworks too, when the save's counts are not perfect; the fanfare
  has played by then. When the server counted more wrong answers than the list holds (a
  voided answer or one closed at the line that it got), a muted line under the list says so.
- Result's gold line, under the counts at `C.ui.result.goldY`, is empty until a save comes
  with a result: then it reads what the race paid, or the daily limit line when the result
  says `goldLimitReached`. While saving, after a failed save and after a 409 (saved, no
  result) it stays empty.
- A look is chosen only on the Pick scene, one scene for both kinds, started from the
  Garage with `{ kind }`, through `look/` (its own `CLAUDE.md`); Home's racer opens the
  Garage and the Garage opens Pick. Home (`C.ui.home`) and the Garage (`C.ui.garage`) show the chosen look
  large from behind with the driver turned round to face the camera (`drawRacer` facing
  'front'), drawn at full size in its own Graphics, never a scaled container. Only the
  Garage's is bobbed, by one endless tween on that Graphics' y, which the scene's shutdown
  stops. The Garage shows the gold balance, from the bridge's data, and the Character, Kart
  and Back buttons and the Lucky Draw button; it has no tabs, no cards and saves nothing.
- Pick shows every driver, or every kart, as cards (`look/picker.ts`). A tap previews the
  card in the racer above and saves nothing. A card of an item not owned is greyed under a
  padlock and still taps. While one is previewed Save is off, and a line under the cards
  says its tier and that it is won in Lucky Draw. A failed save's text takes that line's
  place. `owned` is read from the bridge once, when Pick opens, so a draw never changes a
  Pick that is open. Every card ends in a strip (`C.ui.chip.base`) that names its tier in
  words, in the tier's colour from `C.ui.tier`, since colour alone does not say it. 16
  drivers or 15 karts make two rows of `C.ui.chip.cols`, never more. Save calls `saveLook` and waits: Save and Back
  are locked while it is out, success returns to the Garage and a failure writes the
  rejection's text in a note (the server's for a 4xx or 503, otherwise a fixed line) and
  unlocks both. The cards stay live while a save is out: a tap then changes the preview and
  not the save in flight. Back writes nothing. A save that settles after
  the scene is left does nothing: the guard is set on both `SHUTDOWN` and `DESTROY`, since
  the game's destroy does not shut scenes down.
- Lucky Draw (`scenes/lucky-draw.ts`) has a Character tab and a Kart tab, the gold balance,
  Draw 1 and Draw 10 with their prices, the chances, the draws left until each guarantee of
  the open tab and "Owned N of 12" for it. The prices and chances are `C.draw`; the draws
  left, the owned ids and the balance are the bridge's. A draw asks the host once and waits.
  Meanwhile the tabs, both draw buttons and Back are locked, and the pressed button reads DRAWING. Too
  little gold by the balance on the bridge says so in a line and sends nothing. The reply's
  results appear as one card each, in the order drawn, each marking the item new or the gold
  it turned into, with its tier named in a band in the tier's colour. The cards stay until
  the next draw or a change of tab. A draw's start, and a change of tab, destroy them and
  kill their tweens first, so no tween moves a destroyed card. A tab whose 12 items are all
  owned shows "Collection complete: every draw here turns into gold" and keeps both draw
  buttons live. A failed draw's text, or the not-enough-gold line, takes the note line in place of that one. A draw
  that settles after the scene is left does nothing: the guard is set on both `SHUTDOWN` and
  `DESTROY`, as in Pick.

**Sound and motion**

- Sound is off until the Sound button. The hum must be stopped when sound is turned off or
  the scene shuts down. The Result scene has no sound of its own: the Race scene plays the
  finish fanfare, longer after a perfect race.
- `prefers-reduced-motion` (`scenes/motion.ts`) drops the kart's lurch, the shout tween, the
  lap pop, the cards' pop-in, Lucky Draw's reveal (its cards stand at once, with no rise or
  fade), Splash's slides (she appears and leaves in place, at the same times), the result slide-in, the PERFECT banner's pop and the
  fireworks (the banner stands still), and the Garage preview's bob. Flashes, the flames, the
  speed lines, the vignettes and the Lightning edge's pulse, the arcs (one always shown, each
  held for `C.ui.streak.crackle.calmMs`, the slots changing one at a time), the throw's flight and landing, her gun's raise, the bottle's tip, her speech bubble, the burst, the stun's stars and drops (standing still, not turning),
  the badge's falling shards and the board's next-tier pulse stay: none of them moves the
  camera or the kart.

## Gotchas

- A scene that subscribes to the bridge must unsubscribe on `SHUTDOWN`, or a restarted
  scene renders twice.
- A `SHUTDOWN` handler must not touch a game object: the display list is destroyed before
  it runs, a `setText` there throws inside Phaser's frame step, and the whole game freezes
  on its last frame. The Race scene's handler only stops audio nodes.
- A `scene.start` of a key that is not registered stops the current scene and shows a blank
  stage; `scenes/index.ts` is the one list.

## Verify

Run as the `CLAUDE.md` one folder up says.

- `scenes/flow.spec.ts` (headless): the walk through the menus, the deal at START, Result and
  its save states, Home, How to Play, the Garage, the picker and its locked cards, and Lucky
  Draw (its tabs, both draws, the locks while a draw is out, what each failure says, no
  listener left behind) and Scope's teacher row, with a fake bridge (`testing/fake-calls.ts`).
- `scenes/ready-webgl.spec.ts`: START's loading panel, the road built a slice a frame, the
  deal step after it, a load cut short or failed.
- `scenes/race-webgl.spec.ts`, a game per spec: the Race scene drawn for real, the dealt deck,
  the answer path with a hand-driven checker, its resend and void, Splash, the trap, the
  streak, the question block's layout, the input, the road texture, and the Garage, both
  pickers and Lucky Draw (idle, and a ten-draw revealed in both tabs) drawn for real.
