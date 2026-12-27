// Every tuning number of the race. Change these after playing, not before. The server mirrors
// `laps`, `kart.topSpeed`, `boost.seconds`, `boost.doubleMul` and the lap's length (track/lap.ts)
// in the `application.race` block of the backend's application.yaml, and refuses a finish
// faster than they allow: raise one here, or shorten the lap, and change it there too, or
// honest finishes are refused. Its `application.race.gold` block copies `questionCountdownS`
// and caps a race's gold at 10 times `laps` times `world.rowsPerLap`: change those there too.
// Units: the world is in track units (a kart is about 2 wide); speeds are units per second.
export const C = {
  laps: 3, // mirrored by the server (application.race.laps)
  maxRacers: 15,
  minQuestions: 6,
  questionCountdownS: 10,
  // An answer the server has not replied to, on race time from the press or the timeout: asked
  // again once at `resendMs`, void at `voidMs` (no buff, no debuff, the streak untouched).
  // With no verdict by `checkingMs` the board shows that the answer is being checked.
  answer: { checkingMs: 600, resendMs: 1500, voidMs: 3000 },
  // The host's time limits on its calls, wall time: the deal at START, each answer attempt and
  // the finish, which waits first for every answer call still out (at most `answerMs`), and the
  // look's save, which the picker waits on, and the Lucky Draw's call (`drawMs`): never sent twice,
  // so a draw with no reply by then is reloaded from the wallet and may have gone through. `drawMs`
  // is `dealMs`: the first call after the server has been quiet takes as long as a deal does, and
  // giving up sooner would read the wallet before the server has committed the draw. `walletMs` bounds
  // that reload, which a failed draw waits for before the scene unlocks.
  // A deal still out after `wakeMs` says the server is waking (it scales to zero when quiet).
  net: { dealMs: 25000, wakeMs: 4000, answerMs: 3000, finishMs: 10000, lookMs: 10000, drawMs: 25000, walletMs: 10000 },
  // Lucky Draw: copies of the server's `application.race.draw`, for display and for the game's own
  // not-enough-gold check before a draw is sent. The server alone decides a draw and its price; a stale
  // price can refuse, on the device, a draw the server would allow. `chances` are percents, Common the
  // rest; `guarantee` is what a fresh tab's counts read before the server says.
  draw: { price: { one: 100, ten: 900 }, chances: { legendary: 0.6, rare: 5.1 }, guarantee: { rare: 10, legendary: 90 } },
  maxStepS: 0.1, // longest simulated step per frame

  // The world is in units; a kart is about 2 wide and the road is `lanes` lanes of six.
  world: {
    roadWidth: 36,
    lanes: 6, // dashed lines on the road; boxes stand one per lane and racers start at a lane centre
    rowsPerLap: 8, // box rows spread evenly round the lap, one box per lane in each
    spacing: 6, // distance between centreline samples when a track is laid out
    boxRadius: 3, // a box is hit when the kart is within this
    boxCooldownS: 4, // a hit box is dark and inert for this long
    checkpointWindow: 40, // a checkpoint or the line counts only when crossed by less than this per step
    texScale: 4, // texture pixels per world unit
    texMargin: 30, // world units of grass around the track on the texture
  },

  kart: {
    topSpeed: 44, // units per second; mirrored by the server (application.race.top-speed)
    accel: 14, // units per second squared, toward a higher target speed
    brake: 40, // toward a lower one
    slideSpeed: 14, // units per second across the road while left or right is held, the same at every speed
    length: 2.6,
    width: 1.8,
  },

  // A right answer's boost, started when the kart catches Splash's bottle: `mul` times the top
  // speed for `seconds`. A right answer whose verdict comes while a boost or a Double Boost runs
  // starts a Double Boost instead, `doubleMul` for `seconds`, replacing whatever runs then.
  boost: { mul: 1.5, doubleMul: 1.7, seconds: 5 }, // seconds and doubleMul mirrored by the server (application.race)
  // A wrong answer's or a timeout's trap, started when Splash's bubble bursts on the racer's head: it ends a
  // running boost, stops the kart dead and holds it, unable to slide, for `seconds`; then it
  // accelerates from zero.
  trap: { seconds: 0.69 },

  // Splash after every answer (scenes/splash.ts), on race time: at the press she slides in from
  // the right edge over `slideInMs` and waits for the verdict. Wrong, or a timeout: she raises
  // her gun for `aimMs` and fires; the bubble flies for `flightMs` and bursts on the racer's
  // head, which is when the trap starts. Right: she winds up for `windUpMs` and throws the bottle,
  // which flies for `throwMs`; the kart catches it, which is when the boost starts. She throws
  // once she has arrived, so with a verdict at the press both land about two thirds of a
  // second after it; then she slides out over `slideOutMs`, as she does at once on a void.
  // Under reduced motion she stands in place for the slides' time instead, so the landing
  // comes at the same moment.
  splash: { slideInMs: 220, aimMs: 160, flightMs: 290, windUpMs: 160, throwMs: 290, slideOutMs: 260 },

  // Right answers in a row (engine/streak.ts): the count that reaches each tier, lowest first. A
  // wrong answer or a timeout breaks the run; a break from `loudBreakAt` on stings, a
  // shorter one ends silently.
  streak: {
    tiers: [{ name: 'spark', at: 2 }, { name: 'charged', at: 3 }, { name: 'lightning', at: 5 }] as const,
    loudBreakAt: 3,
  },

  camera: {
    back: 9, // behind the kart, along the camera heading
    height: 5.8,
    pitchDeg: 6.7, // looking down from level; the horizon sits about two fifths down the stage, the kart under the question and between the answers
    fovDeg: 70, // vertical
    headingTau: 0.18, // seconds for the camera heading to follow the kart's
    near: 0.5,
    fogNear: 110, // world units from the eye where the haze starts
    fogFar: 240, // and where the ground is all sky colour
  },

  audio: { humHz: 90, gain: 0.04, glideS: 0.05, fxGain: 0.12 },

  // Menus and HUD. Every scene works in stage units; the canvas is bigger on HiDPI screens and
  // the camera zooms to match (scenes/stage.ts).
  ui: {
    stage: { w: 960, h: 540 },
    maxPixelRatio: 2,
    colors: {
      bg: 0x5fbcfb,
      line: 0x2a1a47, // every outline
      ink: 0x10264d, // text and dark fills
      white: 0xffffff,
      shade: 0xd3dffb, // the lip under a white card or button
      pale: 0xddf1fd, // what is locked or off, and the disc behind an answer's number
      track: 0xddebf6, // an empty bar or ring
      mine: 0xfff0b3, // the caller's own row
      yellow: 0xffd028,
      yellowDeep: 0xf29a12,
      gold: 0xf7b500, // a lit bolt or bar on white, where the yellow is too light
      red: 0xf23645,
      blue: 0x2f6fd6,
      water: 0x19b8e6,
      storm: 0x2b3296, // what the ground turns to under a storm
      text: '#10264d',
      muted: '#47618c',
      danger: '#c22647',
      good: '#0b7350',
      onDark: '#ffffff',
      shout: '#ffd028',
    },
    // `font` is for titles, buttons and numbers, `read` for everything a person reads: names,
    // questions, answers, notes. Both are registered by the host before the game boots.
    font: { family: 'Unbounded', stack: 'Unbounded, "Arial Black", sans-serif', title: 33, button: 18, body: 15, small: 13.5, weight: '700', heavy: '800' },
    read: { family: 'Be Vietnam Pro', stack: '"Be Vietnam Pro", Arial, sans-serif', weight: '600' },
    line: 3, // the outline of cards and buttons
    button: { h: 42, lip: 4 },
    card: { r: 24, lip: 5 },
    pad: 36,
    top: 51, // the middle of the row with Back, the title and the gold
    // The colour of a tier's word on white, and of the disc behind a face.
    tier: {
      starter: { text: '#47618c', disc: 0xcfe9ff }, common: { text: '#47618c', disc: 0xcfe9ff },
      rare: { text: '#6a3fd0', disc: 0xe2d8fb }, legendary: { text: '#8a5600', disc: 0xffe38a },
    },
    home: { kartW: 322, x: 668, y: 441 },
    // The race list (scenes/ready.ts): up to `full.max` rows at full size, else pages of `page.rows` smaller ones.
    scopes: { x: 36, y: 99, w: 345, full: { h: 69, gap: 15, max: 4 }, page: { h: 62, gap: 12, rows: 5 } },
    board: { x: 411, y: 99, w: 513, h: 354, rowH: 36.75, rowMin: 26 },
    ready: { loading: { w: 480, h: 190, veilAlpha: 0.55, boltH: 46, pulse: 1.15, pulseMs: 500, bar: { w: 400, h: 16 } }, note: { sizes: [15, 13], lines: 3 } },
    garage: { kartW: 276, x: 224, y: 386, cell: { x: 420, y: 93, w: 76.5, h: 112.5, dx: 85.5, dy: 127.5, cols: 6 }, bobPx: 4, bobMs: 1800 },
    lucky: {
      card: { x: 306, y: 102, w: 114, h: 153, dx: 126, dy: 169.5, perRow: 5 },
      reveal: { stepMs: 140, popMs: 240, rise: 16 },
    },
    // The race world: the road in the clouds.
    road: {
      kerb: [0xf23645, 0xffffff], // the kerb just outside each road edge, in blocks of `kerbL` world units along the lap
      kerbW: 1.6,
      kerbL: 4,
      wall: 0x2a1a47, // the ink line outside the kerb
      wallW: 2, // from the road edge to the outside of that line, world units; props stay clear of it
      startLine: [0xffffff, 0x2a1a47],
      startCell: 1.25, // the start line checker's cell in world units, rounded to span the road exactly
      // The kerb, its line, the lane dashes, the start line and the checkpoint marks redrawn
      // every frame as shapes over the texture near the eye (render/road-overlay.ts), where the
      // texture is magnified into a blur. Full up to `fade[0]` world units deep and gone by
      // `fade[1]`, before the fog; also gone where the thinnest part of one is under `thinPx[0]`
      // canvas px, full from `thinPx[1]`. Every edge onto the road or the clouds has a `feather`
      // world units wide of that neighbour's colour over the texture's soft edge. Bends are
      // sampled every `step` world units, every second sample from `lod[0]` world units deep and
      // every fourth from `lod[1]`.
      overlay: { fade: [60, 100] as [number, number], thinPx: [1.5, 3] as [number, number], feather: 0.9, step: 1.5, lod: [20, 40] as [number, number] },
      checkpoint: 0x7fb2ff,
      markW: 0.5, // a checkpoint mark's width in world units
      ground: 0xdce8ff, // the sea of cloud, flat beside the road
      puff: [0xc3d5fa, 0xf1f6ff], // its puffs, the shaded and the lit part, `clear` world units off the wall
      clear: 3,
      road: 0x3f7deb,
      // White dashes between the lanes, at the same distances in every lane, their period stretched a little to close evenly round the lap.
      lane: { line: 0xffffff, lineW: 0.6, dash: 4.5, gap: 6 },
      anisotropy: 8,
      skyline: { h: 150, seed: 1138, bolts: 7 },
      props: { post: 0x574a80, board: 0xffd028, edge: 0x2a1a47, chevron: 0x2a1a47 },
      balloon: { h: 4.6, storm: 1.2 }, // a question balloon's height in world units, and how much larger it is in the storm
    },
    // The weather by streak: the sky top to bottom, the tint on the clouds, how far everything on
    // the ground goes to `colors.storm`, and whether bolts stand in the sky. It changes over `weatherMs`.
    weather: {
      clear: { sky: [0x1b6fdd, 0x5fbcfb, 0xe4faff] as [number, number, number], cloud: 0xffffff, dim: 0, bolts: 0 },
      charged: { sky: [0x274aa6, 0x4f86de, 0xb9d6fa] as [number, number, number], cloud: 0xe3ecff, dim: 0.16, bolts: 0.5 },
      storm: { sky: [0x191b4a, 0x353f90, 0x7480ce] as [number, number, number], cloud: 0xa3afee, dim: 0.56, bolts: 1 },
    },
    weatherMs: 500,
    fx: {
      boostLurchPx: 14,
      boostMs: 250,
      speedLines: 46,
      speedLineAlpha: 0.75,
      speedFadeMs: 260,
      shoutMs: 1500,
      shoutSize: 50,
      shoutStroke: 9,
      shoutY: 62,
      wrongMs: 1900, // how long "Not this one" stays, on race time
      lapPopMs: 300,
      flame: { boost: 1, double: 1.35, flicker: 0.16 }, // the flame's length, and how much of it flickers
    },
    // The kart on the road, from behind: `behindScale` times its world width, tilted by `leanTilt` of the angle its heading leads the camera's.
    kart: { behindScale: 2.35, leanTilt: 0.32, shadowAlpha: 0.22 },
    // Splash (scenes/splash.ts): her width and place in stage px, the throws' arcs, how long a
    // landing plays, and the bubble that holds the kart while it is trapped, `r` times the kart's width.
    splash: {
      w: 116, x: 800, y: 214, bubbleR: 20, bottleH: 46, arc: 36, lob: 70, popMs: 260,
      hold: { r: 0.82, tilt: -0.12, tint: 0xb9d4ff, fadeMs: 200 },
      burst: { drops: 10, lines: 3, fan: 0.55, lineW: 0.09 },
      say: { size: 15, padX: 20, h: 38, y: 306 },
    },
    // The roadside props (render/props.ts): each kind's height in world units, the texture's
    // aspect gives the width; `reach` is how far past camera.fogFar ahead of the eye, along its
    // heading, a prop is still projected (it is all but faded there).
    props: { puff: { h: 7.5 }, cloud: { h: 17 }, sign: { h: 4 }, reach: 20 },
    // The question (scenes/question-panel.ts). Every answer box has the same size and the same
    // letter size, and no answer is ever cut: the panel takes the first step whose block fits. A
    // `side` step stands the boxes `w` wide in two columns at the stage's sides, up to `maxH`
    // tall, ending at `sideBottom`, under the question card; a `wide` one lays question and
    // answers over the whole stage under a slim HUD. `text` is the answers' letter size,
    // `question` the question's, `disc` the number's, `h` the least height of a box.
    // One box and one number key per `max`: the game-questions page's MAX_OPTIONS
    // (app/components/course-teacher/game-questions/) must match it.
    cards: {
      max: 4,
      side: [
        { w: 240, maxH: 98, text: 20, disc: 39, question: 21.5, h: 69, gap: 21, px: 12, py: 9 },
        { w: 300, maxH: 124, text: 18, disc: 34, question: 21.5, h: 69, gap: 15, px: 12, py: 9 },
        { w: 330, maxH: 400, text: 16.5, disc: 31, question: 20, h: 69, gap: 12, px: 12, py: 9 },
        { w: 330, maxH: 400, text: 15, disc: 28, question: 18, h: 69, gap: 12, px: 11, py: 8 },
        { w: 330, maxH: 400, text: 13.5, disc: 27, question: 16.5, h: 69, gap: 9, px: 11, py: 8 },
      ],
      wide: [
        { text: 16.5, disc: 31, question: 19.5, h: 63, gap: 10, px: 12, py: 9 },
        { text: 15, disc: 28, question: 16.5, h: 54, gap: 9, px: 11, py: 8 },
        { text: 13.5, disc: 26, question: 14.5, h: 48, gap: 8, px: 11, py: 6 },
        { text: 12.5, disc: 24, question: 13, h: 42, gap: 7, px: 10, py: 5 },
        { text: 11.5, disc: 22, question: 11.5, h: 36, gap: 6, px: 10, py: 4 },
        { text: 10.5, disc: 20, question: 10.5, h: 32, gap: 5, px: 9, py: 3 },
        { text: 9.5, disc: 18, question: 9.5, h: 28, gap: 4, px: 8, py: 3 },
      ],
      sideBottom: 465, minGap: 12, wideTop: 72, wideBottom: 528,
      popFrom: 0.7, popMs: 240, popStaggerMs: 40, lockedAlpha: 0.6, checkingHz: 1.2, hurryS: 3,
    },
    // Result (scenes/result.ts). `perfect` is the word in the list's place after a race with every
    // question right, popping from `popFrom` over `popMs`, and its `bursts` fireworks, `burstGapMs`
    // apart, each `sparks` streaks flung `burstR` px out and falling `fall` px while they fade
    // over `sparkMs`, a trail of `trail` of their flight behind them.
    result: {
      kartW: 204, x: 281, y: 456,
      list: { x: 510, y: 30, w: 414, bottom: 303, shown: 4 },
      board: { y: 321, h: 135, rowH: 37.5 },
      note: { sizes: [15, 13], lines: 3 },
      perfect: {
        size: 46, stroke: 10, popFrom: 0.6, popMs: 320,
        bursts: 5, burstGapMs: 280, sparks: 14, sparkW: 4, burstR: 70, fall: 34, sparkMs: 900, trail: 0.12,
        colours: [0xffd028, 0x19b8e6, 0xf23645, 0x6a3fd0] as const,
      },
      slideMs: 400,
    },
    // The streak (C.streak) as the player sees and hears it. Per tier: `flame` the idle exhaust
    // flame's length while no boost runs, `hum` semitones the engine hum is raised, `weather` the
    // sky over the road. The right-answer chime rises through `chime`, semitones over the first
    // answer's, one step per answer in the streak; the last is its ceiling. `gauge` is the bolts
    // under the kart, `h` tall and `dx` apart, one per answer up to Lightning.
    streak: {
      tiers: {
        spark: { name: 'Spark', flame: 0.4, hum: 0, weather: 'clear' as const },
        charged: { name: 'Charged', flame: 0.55, hum: 1, weather: 'charged' as const },
        lightning: { name: 'Lightning', flame: 0.7, hum: 1, weather: 'storm' as const },
      },
      gauge: { w: 300, h: 45, bolt: 23, dx: 19.5 },
      // At Lightning (scenes/crackle.ts): `arcs` slots of electricity over the racer. Each slot
      // repeats every `period` ms (its own, from the range) and in each period shows one arc for
      // `life` ms. An arc runs between two points on an ellipse round the racer's middle, `hug`
      // kart widths in half-width and half-height, scaled by `off` (just inside to just outside
      // it), starting in the slot's own sector of the ellipse, never in the `skip` radians round
      // its bottom: round it by `span` radians, up the body `rise` of the time, or, one time in
      // `1 / cross`, across the body. It has `segments` pieces, each inner point kicked off the
      // line by up to `kink` of a piece; one in `1 / fork` carries a fork of `forkSegments`
      // pieces, `forkLength` of the arc's chord long, turned `forkTurn` radians off it at a kink.
      // Each arc is stroked with every one of `strokes`, widest first: [width in kart widths,
      // colour, alpha]. Under reduced motion the first slot always shows an arc and the others
      // one time in `1 / calmOn`, each for a whole `calmMs`, the slots changing one at a time.
      crackle: {
        arcs: 4, segments: 7, forkSegments: 2, fork: 0.45, forkLength: 0.4,
        forkTurn: [0.5, 1] as [number, number], hug: [0.62, 0.8] as [number, number], off: [0.9, 1.1] as [number, number],
        span: [0.8, 1.7] as [number, number], cross: 0.1, rise: 0.75, kink: 0.9, skip: 1.4,
        period: [150, 290] as [number, number], life: [60, 140] as [number, number],
        strokes: [[0.034, 0x2a1a47, 0.6], [0.018, 0xffd028, 1], [0.007, 0xfff6c8, 1]] as [number, number, number][],
        calmMs: 500, calmOn: 0.6,
      },
      chime: [0, 2, 4, 5, 7, 9, 11, 12],
    },
    escapeTwiceMs: 2000,
  },
};

/** A palette number as the CSS hex string that canvas text and the 2D context take. */
export function cssHex(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
