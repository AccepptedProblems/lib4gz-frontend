/**
 * Every number, colour and font of Tangerine Fisher's screens, in one object. Colours that
 * Phaser Graphics fills are numbers; colours of text are CSS strings.
 */
export const C = {
  /** Host calls the scenes wait on, in ms. */
  net: {
    /** How often the host asks for the open room while a screen waits for one. */
    pollMs: 5000,
    /** Opening a room can wait for the live server to wake. */
    openMs: 30000,
    closeMs: 15000,
    rankingMs: 15000,
  },
  /**
   * The lobby and the screens of a room, in stage units unless named otherwise. Every touch target is at least
   * `touch` tall and every text at least `small`, so both hold on a phone held sideways (about 800 by 450 CSS px,
   * half a stage unit a pixel). Nothing here is the sea's: its size, speed and hooks come from the room's state.
   */
  lobby: {
    /** The room's places, the server's `max-players`: "12 of 30 in". */
    maxPlayers: 30,
    /** Above every `LAYER` of the sea, its fish and their names. */
    depth: 100,
    touch: 88,
    text: 28,
    small: 24,
    /** The top bar, on the sky over the shore: Back, the quiz and who is in, the host's buttons. */
    barY: 62,
    back: { x: 130, w: 180 },
    title: { x: 250, y: 40, w: 520 },
    countY: 88,
    /** The dark plate under text on the sky. */
    plate: 0x0e2a47,
    mode: { x: 900, w: 220 },
    close: { x: 1140, w: 220 },
    start: { x: 1390, w: 220 },
    /** The speaker button in the top bar's right corner, `touch` square, centred on `x`, clear of Start (which ends at 1500) and of the stage's edge; on the lobby and on the fish screen. */
    sound: { x: 1550 },
    /** What the person is waiting for, under the shore. */
    messageY: 232,
    /** The eight fish in a row above the slots, which start at y 505 (the first row's fish and names). */
    picker: { y: 330, card: 104, gap: 14, portrait: 80, captionY: 410 },
    /** The fish screen's Join game, under the picker's caption. */
    join: { y: 510, w: 320 },
    /** One line of names, cut with an ellipsis, between the picker and the slots. */
    names: { y: 458, w: 1440, chars: 160 },
    toast: { y: 150, w: 1000, h: 72, ms: 4000 },
    /** The board of a state before or after the room: its top and size. */
    board: { y: 290, w: 1040, h: 320 },
    /** A tapped fish or Watch or Play shows as pending at most this long (ms of game time) while the roster disagrees. */
    pendingMs: 5000,
    /** The mode button reads Switching… and stays disabled at least this long (ms of game time) after a press, even if the server answers sooner: a double click must not switch twice. */
    modeHoldMs: 400,
    /** A person who is not connected is drawn at this alpha. */
    awayAlpha: 0.4,
  },
  /** The fish: what look/fish.ts draws. */
  fish: {
    /** Fatness is the streak, up to this. */
    maxFatness: 6,
    /** The titles a streak earns, longest streak last. Display text only: the server sends the streak. */
    titles: [{ from: 3, text: 'Vuyp' }, { from: 6, text: 'Pro' }] as { from: number; text: string }[],
    /** A fish of fatness f is drawn `1 + grow * f` times as long and tall as the plain one: 1 : 2 : 3 at fatness 0, 3, 6 (owner, 2026-12-09). The one home of the growth. */
    grow: 1 / 3,
    /** The most pixels per stage unit any texture is baked at. The game's pixel ratio is capped at `ui.maxPixelRatio` (1.25), so this never binds today: it only bounds memory if that cap is raised. */
    bakePx: 2,
    /** The box the plain fish with its name fits, centred on its position: a sea slot is 150 across and 110 down. Bigger fish overlap their neighbours by design. */
    box: { w: 150, h: 110 },
    /** The body sits this far below the fish's position, so the name above it stays inside the box. */
    lift: 13,
    nameSize: 19,
    /** Every fish is drawn this many times its drawings' own size, the growth on top: owner's round 8 (20% smaller). Its name keeps its size. */
    scale: 0.8,
    /** Ink of every outline and of the name's edge. */
    ink: 0x1a2233,
    nameInk: '#1a2233',
    titleColor: '#ffd23f',
    /** The rainbow moves (and its tail and name are redrawn) at most this often, in ms. */
    rainbowMs: 250,
    /** The slime's green. */
    slime: 0x3be04a,
  },
  /** The sea of a game screen, in stage units; the server's own numbers for the swim area are separate. */
  sea: {
    /** Where the water begins: the shore strip is above it. */
    waterline: 190,
    /** The anglers' feet on the shore. */
    shoreY: 172,
    /** The seabed's top edge. */
    seabedY: 842,
  },
  /** A hook's answer tag, in stage units. */
  tag: {
    /** The text starts at 30 and shrinks by 2 to `floorPx` while it needs more than `maxLines`; at the floor the tag grows taller and never cuts. 24 stage units is about 11 px on a phone held sideways. */
    startPx: 30,
    floorPx: 24,
    /** A tag that would still reach above the stage at `floorPx` shrinks its text further, by 2, only as far as it takes, down to this. */
    minPx: 16,
    maxLines: 3,
    pad: 12,
    minW: 84,
    /** Hooks are 360 apart: a tag is at most this wide, unless the caller gives it more room (`HookRoom.wide`). */
    maxW: 330,
    /** A line's height in stage units is this times the font size: Open Sans's ascent and descent in Phaser's `Text` (about 1.18), a little over. */
    lineGap: 1.2,
    /** A tag stays this far below the stage's top edge, and a widened one this far from a neighbour. */
    edge: 8,
    /** The tag's pointer tip stands this far above its hook's point. */
    lift: 38,
    pointer: 10,
    /**
     * The key's number (1 to 4) on a tag: a disc centred on the plate's top-left corner, so it stays clear of the answer (the
     * answer keeps `pad` from the plate's sides and half of it from its top: the corner's distance from the answer's box,
     * about 13.4, is more than the radius plus half the edge line, 1.5). It hangs past the plate and is no part of the tag's box.
     */
    key: { radius: 11, px: 15, fill: 0x0e2a47, text: '#ffffff' },
  },
  /**
   * The round screens: the lead-in, the hook and net rounds, their reveal, the waits and the ranking. Stage units
   * unless named otherwise. A time that decides what the server takes is the server's (`serverNow()`); how long a
   * drawing takes to move is the scene's own time.
   */
  round: {
    /** The scene's widgets sit above every `LAYER`, as the lobby's do. */
    depth: 100,
    /** The badge's and the bars' navy, and the gold of a place and of points gained. */
    dark: 0x0e2a47,
    gold: '#ffd23f',
    touch: 88,
    text: 28,
    small: 24,
    /** A countdown reaches 0 this long before the server's own deadline: the server judges by its clock, not ours. */
    marginMs: 300,
    /** A pause first seen with this long or less to go is the wait after a restart (the server's 20 s), not a host's (5 min). */
    restartWaitMs: 30000,
    /** A player whose host ended the game, or closed the room under it, goes Home by itself this long after the notice first shows. */
    hostEndMs: 10000,
    /** The swim area in the sea's units, the plan's Fixed numbers: the server does not send it. The school covers it. */
    swim: { left: 20, right: 1580, top: 200, bottom: 880 },
    /** A tap this close to a hook's point, in the sea's units, is a tap on that hook (the plan's Hooks row); a tap on a hook's tag is one too. */
    hookHit: 70,
    /** The top bar: the settings button on the left (Back on the ranking); the place badge on the right. */
    barY: 52,
    /** The corner's square button, a touch target wide, in the sky's corner, clear of the grandfather's hat. */
    back: { x: 52, w: 88 },
    badge: { x: 1480, y: 62, w: 220, h: 104 },
    /** A tag that would reach under the corner's button or the badge stays below this stage y. */
    barBottom: 136,
    /**
     * The question, from the lead-in through its result, whole, in one box along the bottom: clear of the anglers on the
     * shore. A net question's box stands `barRoom` higher the whole time, over the water under the net, so the typing bar
     * (about 200 stage units on a phone) does not cover it. The question's letters go from `maxPx` down to `minPx`; the
     * box is never lower than `cellH` of content, which holds the left cell, and the result's two lines. `secondsPx` is
     * the size of the seconds in the left cell.
     */
    strip: { w: 1560, cell: 190, maxPx: 40, minPx: 24, pad: 14, maxH: 420, edge: 8, barRoom: 210, cellH: 96, secondsPx: 52 },
    /**
     * The time bar along the strip's top edge: `top` under the edge, `h` thick, inset by the strip's corner radius, on a
     * `track`. Green above `half`, amber down to `quarter`, red below. The seconds pulse in the last quarter, `amp` of
     * their size over `ms`.
     */
    timeBar: {
      top: 4, h: 8, track: 0x0e2a47, trackAlpha: 0.12,
      green: 0x2fb36a, amber: 0xf2a900, red: 0xc62f2f, half: 0.5, quarter: 0.25,
      pulse: { amp: 0.08, ms: 700 },
    },
    /** The reveal's own line, in the strip's place: what happened to the player, or to the class. */
    result: { px: 34, minor: 26 },
    /** A board for a wait or a final state. */
    board: { y: 300, w: 1040, h: 300 },
    /** A host's command on its way, while the menu is closed: one line on a dark plate at the top centre. */
    pendingNote: { y: 14, w: 560, h: 56 },
    /** While the connection is gone: the stage dims under a board with Back. */
    away: { dimAlpha: 0.45 },
    toast: { y: 160, w: 1000, h: 72, ms: 4000 },
    /** The reveal, in the scene's own ms from when it is first shown: fish move to their hooks, then each outcome plays. */
    reveal: {
      outcomeMs: 900,
      /** A wrong hook is reeled up over this long, to `reelY` (stage units, under the rod's tip), its fish hanging under it out of the water. */
      reelMs: 1100,
      reelY: 80,
      /** The octopus swims up from this far under the fish it swallows, over `arriveMs`. */
      arriveFrom: 320,
      arriveMs: 800,
      /** Half an octopus's width at growth 1: octopi of fish that stood close are pushed this far apart, times their growth. */
      octopusHalf: 70,
      /** The points a right answer gained float up this far over the reveal. */
      gainRise: 40,
      gainPx: 30,
      /** A hook round's points, a column beside the right hook: past `flipX` of the stage it goes on the left. */
      gains: { dx: 190, top: 20, rowH: 36, px: 24, flipX: 0.7, max: 10, edge: 24, tornTop: 230 },
    },
    /** An aimed tag pops (grows by `aimPop`, then back) over `aimPopMs`; with motion off it only changes look. */
    aimPopMs: 220,
    /** A choice shows `aimed` at once; without the server's swim to that hook (a dropped tap) the mark goes after this long (server ms). */
    aimWaitMs: 1500,
    aimPop: 0.08,
    /** A tap the engine took on open water leaves a ring that widens from `from` to `to` stage units of radius and fades over `rippleMs`; with motion off it stays `still` wide and only fades. */
    rippleMs: 600,
    ripple: { from: 12, to: 60, still: 36, width: 5, color: 0xffffff, alpha: 0.85 },
    /** A fish an octopus holds from a reveal is spat out over this long from the break's first frame (the scene's ms). */
    spitMs: 700,
    /**
     * After a change of phase or of an octopus's hold, or a `joined` whose snapshot puts it elsewhere, a fish swims to its
     * swim (after a reveal, after a spit) at this many stage units a ms rather than jump; once within `near` it keeps to it
     * exactly. A place the scene eases toward is never neared faster.
     */
    catchUp: { perMs: 2.5, near: 2 },
    /** The break's "Next question in N": a quiet plate at the bottom of the open sea. */
    breakLine: { w: 360, h: 56 },
    /** "You can answer the next question.": a quiet line on the strip's top edge, at its left end, `gap` above it. */
    lateLine: { w: 460, h: 56, gap: 10 },
    /**
     * The start countdown, big letters in the middle of the sea: "3", "2", "1" while more than 3000, 2000 and 1000 ms are left to
     * the break's end, then "Let's go!". A change pops: the letters start at `pop.from` times their size and ease to 1 over `pop.ms`.
     */
    startCount: { y: 400, px: 260, goPx: 190, ink: 8, color: '#ffd23f', pop: { from: 1.5, ms: 280 } },
    /**
     * The menu the corner's gear (or Esc) opens over the running game (`scenes/round-menu.ts`): a scrim of `R.dark` at
     * `scrim`, then one centred cream plate `w` wide and at most `maxH` tall, at least `edge` from the stage's top. Its
     * header is `headH` tall (the quiz, then the question and its clock), the standings' caption `captionH`, each row
     * `rowH` (its plate `rowH - rowGap`), the buttons' footer `footH`, `noteH` more for a pending command's line, and
     * End game's question in place of the footer `confirmH`. The gear's plate is at `gearAlpha`.
     */
    menu: {
      depth: 140, gearAlpha: 0.7, scrim: 0.55, w: 1040, maxH: 852, edge: 24, pad: 30,
      headH: 100, titlePx: 36, linePx: 26, close: 88, closeIn: 8, soundGap: 12,
      captionH: 46, captionPx: 22, rowH: 56, rowGap: 6, rowPx: 26, pointsPx: 28, pointsW: 130, placeW: 60, medalR: 20, fishPx: 46,
      youW: 70, pinGap: 30, footH: 103, noteH: 40, confirmH: 200, buttonW: 270, gap: 24, buttonPx: 28, askPx: 32,
    },
    /**
     * The ranking board of the break (`scenes/break-board.ts`): at the right of the sea, `right` the stage's edge less
     * its margin, `w` wide, from `top` under the corner badge, `max` rows of `rowH` (a plate `rowH - rowGap` tall) and,
     * when the reader stands below them, `pinGap` more above their row. Inside a row: the place at `placeX`, the arrow
     * (`arrowPx` wide, green up and red down) at `arrowX` with the places moved right of it, the fish at `fishX`, the
     * name from `nameX`; the points won end `edge` from the row's right edge, the points `gainW` from it and are
     * `pointsW` wide; `medalR` is a medal's disc; `youW` is kept for the reader's "YOU". Names the person typed use `px`, the rest `smallPx`.
     * The rows stand in the old order for `holdMs`, then slide to the new one over `slideMs`.
     */
    breakBoard: {
      right: 1584, w: 520, top: 140, max: 10, rowH: 52, rowGap: 6, pinGap: 22, holdMs: 1200, slideMs: 900,
      px: 24, smallPx: 20, arrowPx: 18, medalR: 17, placeX: 28, arrowX: 70, fishX: 138, fishPx: 40, nameX: 166, edge: 10, gainW: 86, pointsW: 84, youW: 56,
      up: 0x2fb36a, down: 0xc62f2f,
    },
    /** The "YOU" beside the reader's own name in the menu's standings: a deep tangerine that reads on the light row. */
    youInk: '#c2560a',
    /** In a net question a fish swims inside the net: this far within its top and its bottom, carried up as it climbs. */
    netInside: 50,
    /** A fish the scene places (not the server's swim) eases toward its place with this time constant, ms. */
    easeMs: 130,
    /** The net round's net lies over every slot in use: from this far above the top row to `bottom`, the stage's width less `side`. */
    /** `fadeMs`: the net fades in where it hangs, with motion or without; it never travels in. */
    net: { above: 120, bottom: 892, side: 20, fadeMs: 600 },
    /** The cover over every scene while a small screen is held upright: big, since the stage is then a thin band. */
    sideways: { color: 0x0e2a47, textY: 340, textPx: 110, minorY: 490, minorPx: 52, lockY: 600, lockPx: 44 },
    /** The ranking: the top three on a podium, the rest in columns. */
    /**
     * The final ranking on the light sky: dark text. The podium's cards stand from `podiumTop` (the first raised by
     * `rise`); fourth place on fills columns of `perColumn`, as many as it needs (30 players need 4), centred.
     */
    ranking: {
      titleY: 44, factsY: 90, mineY: 128, podiumTop: 190, rise: 30, card: { w: 300, h: 170 }, portrait: 92,
      rowsY: 392, rowH: 46, rowGap: 6, columnW: 380, columnGap: 16, perColumn: 7, bob: 6,
      /** The notice "The host ended the game." with its count, on a dark plate under the columns (30 players end at y 750). */
      leave: { y: 792, w: 640, h: 92, noticeDy: 28, countDy: 64, alpha: 0.85 },
    },
  },
  ui: {
    /** Stage units. The canvas is this times the pixel ratio, which `maxPixelRatio` caps so the canvas stays about 2000 px wide. */
    stage: { w: 1600, h: 900 },
    maxPixelRatio: 1.25,
    /**
     * The music's gain and the short sounds' gain, 0 to 1 (`sound.ts`). Each short sound is one oscillator: its wave, its
     * pitch in Hz (gliding to `toHz` when given) and its length in ms.
     */
    sound: {
      musicVolume: 0.175,
      fxVolume: 0.11,
      fx: {
        /** A hook chosen: a bright pop that rises. */
        choose: { wave: 'triangle', hz: 520, toHz: 780, ms: 90 },
        /** A tap on the water: a soft drop that falls. */
        tap: { wave: 'sine', hz: 320, toHz: 170, ms: 80 },
        /** Any button: a short, low tick. */
        press: { wave: 'triangle', hz: 400, ms: 45 },
        /** A typed answer sent: a longer rising note. */
        send: { wave: 'sine', hz: 600, toHz: 900, ms: 140 },
        /** A fish picked: a high chirp. */
        pick: { wave: 'square', hz: 880, toHz: 1100, ms: 60 },
      },
    },
    /** A screen whose short side is under this many CSS px is a phone's: held upright, the game asks to be turned. */
    phoneMaxPx: 600,
    /**
     * A stopped game's Reload takes no click this soon after its notice shows (`scenes/guard.ts`): an Enter typed for the
     * answer, or a finger lifted from a press begun before the stop, would reload the page unasked.
     */
    reloadArmMs: 1000,
    /** How long a widget that comes or goes inside a screen takes to fade in or out, in ms of the scene's time (`scenes/fade.ts`), and the typing bar's opacity. */
    fadeMs: 200,
    // A bright cartoon sea: tangerine accent, clear blues and teals, cream panels, navy text.
    colors: {
      seaTop: 0x8fe3f7,
      seaBottom: 0x0b6fa8,
      foam: 0xffffff,
      tangerine: 0xff8a1f,
      tangerineHover: 0xffa64d,
      teal: 0x14a89a,
      cream: 0xfff4dc,
      creamEdge: 0xf0cf91,
      row: 0xffffff,
      disabled: 0xc4d0db,
      text: '#0e2a47',
      muted: '#4d6b88',
      onAccent: '#ffffff',
      danger: '#c62f2f',
      good: '#0c7c70',
      /** A button that cannot be undone (End game), and its hover. */
      dangerFill: 0xc62f2f,
      dangerHover: 0xdd4b4b,
      /** The navy of the icon buttons' plates. */
      navy: 0x0e2a47,
      /** The ink of a disabled icon button's chevron. */
      disabledInk: 0x7d93a8,
    },
    // `family` is the name the FontFace is registered under (public/fonts/); `stack` is what the canvas uses.
    font: { family: 'Oswald', stack: 'Oswald, "Arial Narrow", sans-serif', title: 64, heading: 36, body: 28, small: 22, button: 28 },
    // Open Sans, for text a person typed (quiz titles, names): it has the Vietnamese letters.
    read: { family: 'Open Sans', stack: '"Open Sans", Arial, sans-serif', weight: '600' },
    pad: 60,
    sea: { bands: 48, surfaceY: 90 },
    /** A button held down dips `dip` stage units and its colour goes `shade` of itself (the hit box does not move). */
    button: { w: 240, h: 64, radius: 16, press: { dip: 3, shade: 0.8 } },
    /** The question asked once before End or Close room (`look/confirm.ts`), over the stage dimmed. */
    confirm: { w: 900, h: 340, textY: 100, minorY: 175, minorPx: 26, buttonW: 300, buttonH: 88, gap: 40, pad: 34, dim: 0x0e2a47, dimAlpha: 0.6 },
    panel: { radius: 24, edge: 4 },
    row: { h: 72, gap: 8, radius: 14 },
    home: {
      titleY: 64,
      /** Rows a page of the quizzes holds, and what the host asks the server for. */
      pageSize: 6,
      /** Finished games the host asks for at a time: the first batch and each further one. Six fit the panel. */
      finishedBatch: 12,
      /** The finished list's view under the heading: its top below the column's top, and its height (six rows fit). */
      listTop: 70,
      listH: 480,
      /** The list asks for more when the view is within this many stage units of its end (one row and its gap). */
      moreWithin: 80,
      /** A press that moves more than this many stage units is a drag, not a tap. */
      dragPx: 10,
      /** The scroll thumb: its width, and its distance from the panel's right edge. */
      thumbW: 6,
      thumbInset: 9,
      /** The thumb's least height and its opacity. */
      thumbMinH: 36,
      thumbAlpha: 0.6,
      /** The "Loading…" or "Could not load more." line ending the finished list: its height, and its centre's drop below the last row. */
      footerH: 48,
      footerGap: 12,
      /** A wheel in lines (deltaMode 1) moves this many stage units a line. */
      wheelLine: 40,
      /** The quizzes' Previous and Next icon buttons on the heading line: side, and the distance from the column's right edge to the Next one's centre and between the two. */
      chevron: 52,
      chevronRight: 46,
      chevronGap: 60,
      /** The pager's "Could not load that page": the gap between its right end and the left chevron's edge. */
      pagerFailGap: 14,
      /** Two cream columns side by side: x of each panel and its width; the rows sit `rowInset` inside. */
      leftX: 40,
      rightX: 820,
      columnW: 740,
      rowInset: 20,
      /** The open room's board at the top, when there is one. */
      roomY: 130,
      roomH: 96,
      /** A column's top with a room above it, and without. */
      columnTopWithRoom: 250,
      columnTop: 140,
      columnH: 560,
      /** The row of Edit quizzes and the server's refusals under the columns. */
      commandY: 850,
      messageX: 340,
      messageW: 1200,
      /** The student's board. */
      studentY: 280,
      studentW: 900,
      studentH: 320,
    },
  },
};
