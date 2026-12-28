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
    /** How many times the plain fish each of the three drawn sizes is; the titles' streaks start the second and third (owner, 2026-12-27). */
    sizes: [1, 1.35, 1.75],
    /** The player's own fish is this many times bigger than another of its size, except in a pulled net's bag. */
    own: 1.15,
    /** More fish than this on one hook at the reveal: all but the player's own lose their scale lines. */
    crowd: 6,
    /**
     * The wave down a swimming fish: its strength in still water as a share of a fast swim's, the speed that counts as
     * fast (stage units a second; the server's swim is 600), its beats a second at rest and fast, and how soon it follows.
     */
    swim: { rest: 0.4, fast: 420, beats: [0.9, 2.6], easeMs: 180 },
    /** A drawn pose lasts one part of this many of a second: a turn's poses, and the puppets that move in steps. */
    posesPerSecond: 12,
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
    ink: 0x1b1512,
    nameInk: '#1b1512',
    titleColor: '#ffd23f',
    /** The rainbow moves (and its tail and name change) at most this often, in ms. */
    rainbowMs: 250,
  },
  /**
   * The Đông Hồ print: five flat mineral colours on shell-dusted paper and a black key line. `pink`, `leaf` and the three
   * sea plates are the same colours thinned.
   */
  print: {
    ink: 0x1b1512, paper: 0xf3e6c6, white: 0xfbf3dc, red: 0xc4371f, yellow: 0xe6a82c, green: 0x4b7f52, indigo: 0x2d4d68,
    pink: 0xdf9478, leaf: 0x6d9a4e, rightPlate: 0xb9d3a0, dimPlate: 0xd8cfb4, foam: 0x6f9b8c, water: [0xc9d3ae, 0xa3c0a2, 0x749f90],
  },
  /** The print's colours for text. */
  printText: { ink: '#1b1512', muted: '#5a4f3e', red: '#c4371f', paper: '#f3e6c6' },
  /** The jellyfish under the answers (`look/lurker.ts`), in stage units. */
  lurker: {
    /** The bell's middle at rest, and how far under it the jellyfish starts, out of sight. */
    y: 590,
    under: 460,
    riseMs: 1200,
    sinkMs: 900,
    /** Its tentacles, three at most, hold their catches at its left, under it and at its right. */
    holds: [{ x: -118, y: 62 }, { x: 0, y: 112 }, { x: 118, y: 62 }],
    /** While a hook question is open the other players' fish are as pale as this, after `paleMs`. */
    pale: 0.3,
    paleMs: 400,
  },
  /** The sea of a game screen, in stage units; the server's own numbers for the swim area are separate. */
  sea: {
    /** Where the water begins: the pier is above it. */
    waterline: 190,
    /** The anglers' feet on the pier. */
    shoreY: 172,
    /** The top of the rainbow waves that stand for the seabed. */
    seabedY: 790,
  },
  /** A hook's answer tag, in stage units. The tags of one question share one width, one height and one letter size. */
  tag: {
    /** The text starts at 30 and shrinks by 2 to `floorPx` while it needs more than `maxLines`; at the floor the tag grows taller and never cuts. 24 stage units is about 11 px on a phone held sideways. */
    startPx: 30,
    floorPx: 24,
    /** A tag that would still reach above the stage at `floorPx` shrinks its text further, by 2, only as far as it takes, down to this. */
    minPx: 16,
    maxLines: 3,
    pad: 12,
    /** Hooks are 360 apart: a tag is this wide, unless its question needs more room (`TagRoom.wide`). */
    maxW: 330,
    /** A line's height in stage units is this times the font size: Be Vietnam Pro's ascent and descent in Phaser's `Text` (1.209), a little over. */
    lineGap: 1.21,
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
    key: { radius: 11, px: 15 },
  },
  /**
   * The round screens: the lead-in, the hook and net rounds, their reveal, the waits and the ranking. Stage units
   * unless named otherwise. A time that decides what the server takes is the server's (`serverNow()`); how long a
   * drawing takes to move is the scene's own time.
   */
  round: {
    /** The scene's widgets sit above every `LAYER`, as the lobby's do. */
    depth: 100,
    /** What the stage is dimmed with, and the gold of points gained. */
    dark: 0x1b1512,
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
    /** A tap this close to a hook's point, in the sea's units, is a tap on that hook (the plan's Hooks row); a tap on a hook's tag is one too. */
    hookHit: 70,
    /** The top bar: the settings button on the left (Back on the ranking); the place badge on the right. */
    barY: 52,
    /** The corner's square button, a touch target wide, in the sky's corner, clear of the grandfather's hat. */
    back: { x: 52, w: 88 },
    badge: { x: 1468, y: 62, w: 244, h: 104 },
    /** A tag that would reach under the corner's button or the badge stays below this stage y. */
    barBottom: 136,
    /**
     * The question, from the lead-in through its result, whole, in one box along the bottom: clear of the anglers on the
     * shore. A net question's box stands `barRoom` higher the whole time, over the water under the net, so the typing bar
     * (about 200 stage units on a phone) does not cover it. The question's letters go from `maxPx` down to `minPx`; the
     * box is never lower than `cellH` of content, which holds the left cell, and the result's two lines. `secondsPx` is
     * the size of the seconds in the left cell. `barGap` more than `pad` keeps the first line's marks off the time bar.
     */
    strip: { w: 1560, cell: 190, maxPx: 40, minPx: 24, pad: 14, barGap: 12, maxH: 420, edge: 8, barRoom: 210, cellH: 96, secondsPx: 52 },
    /**
     * The time bar along the strip's top edge: `top` under the edge, `h` thick, inset by the strip's corner radius, on a
     * `track`. Green above `half`, amber down to `quarter`, red below. The seconds pulse in the last quarter, `amp` of
     * their size over `ms`.
     */
    timeBar: {
      top: 6, h: 10, track: 0x1b1512, trackAlpha: 0.14,
      green: 0x4b7f52, amber: 0xe6a82c, red: 0xc4371f, half: 0.5, quarter: 0.25,
      pulse: { amp: 0.08, ms: 700 },
    },
    /** The reveal's own line, in the strip's place: what happened to the player, or to the class. */
    result: { px: 34, minor: 26 },
    /** A board for a wait or a final state. */
    board: { y: 300, w: 1040, h: 300 },
    /** A host's command on its way, while the menu is closed: one line on a slip at the top centre. */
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
      /** A jellyfish's tentacle reaches a fish that did not answer over `reachMs`, then drags it to its side over `dragMs`. */
      reachMs: 500,
      dragMs: 900,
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
    ripple: { from: 12, to: 60, still: 36, width: 5, color: 0x1b1512, alpha: 0.85 },
    /** Where a jellyfish lets a fish go, its ink spreads and fades over this long from the break's first frame (the scene's ms). */
    puffMs: 700,
    /**
     * After a change of phase or of a jellyfish's hold, or a `joined` whose snapshot puts it elsewhere, a fish swims to its
     * swim (after a reveal, a hold among them) at this many stage units a ms rather than jump; once within `near` it keeps to it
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
    startCount: { y: 400, px: 260, goPx: 190, halo: 26, color: '#c4371f', pop: { from: 1.5, ms: 280 } },
    /**
     * The menu the corner's gear (or Esc) opens over the running game (`scenes/round-menu.ts`): a scrim of `R.dark` at
     * `scrim`, then one centred paper board `w` wide and at most `maxH` tall, at least `edge` from the stage's top. Its
     * header is `headH` tall (the quiz, then the question and its clock), the standings' caption `captionH`, each row
     * `rowH` (its plate `rowH - rowGap`), the buttons' footer `footH`, `noteH` more for a pending command's line, and
     * End game's question in place of the footer `confirmH`.
     */
    menu: {
      depth: 140, scrim: 0.55, w: 1040, maxH: 852, edge: 24, pad: 30,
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
      up: 0x4b7f52, down: 0xc4371f,
    },
    /** The "YOU" beside the reader's own name in the menu's standings: a deep red that reads on their row. */
    youInk: '#8f2411',
    /** In a net question a fish swims inside the net: this far within its top and its bottom, carried up as it climbs. */
    netInside: 50,
    /** A fish the scene places (not the server's swim) eases toward its place with this time constant, ms. */
    easeMs: 130,
    /** The net round's net lies over every slot in use: from this far above the top row to `bottom`, the stage's width less `side`. */
    /** `fadeMs`: the net fades in where it hangs, with motion or without; it never travels in. */
    net: { above: 120, bottom: 892, side: 20, fadeMs: 600 },
    /** The cover over every scene while a small screen is held upright: big, since the stage is then a thin band. */
    sideways: { color: 0xf3e6c6, textY: 340, textPx: 110, minorY: 490, minorPx: 52, lockY: 600, lockPx: 44 },
    /** The ranking: the top three on a podium, the rest in columns. */
    /**
     * The final ranking over the sea: its heading on a board `head`. The podium's cards stand from `podiumTop` (the first raised by
     * `rise`); fourth place on fills columns of `perColumn`, as many as it needs (30 players need 4), centred.
     */
    ranking: {
      head: { y: 14, w: 760, h: 138 }, titleY: 44, factsY: 88, mineY: 124, podiumTop: 190, rise: 30, card: { w: 300, h: 170 }, portrait: 80,
      rowsY: 392, rowH: 46, rowGap: 6, columnW: 380, nameX: 114, columnGap: 16, perColumn: 7, bob: 6,
      /** The notice "The host ended the game." with its count, on a slip of paper under the columns (30 players end at y 750). */
      leave: { y: 792, w: 640, h: 92, noticeDy: 28, countDy: 64 },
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
    // The print's colours on shell paper. A line of text on any of them has at least 4.5 to 1 against it.
    colors: {
      /** Behind the stage, where the page is wider than it. */
      ground: 0x2d4d68,
      paper: 0xf3e6c6,
      /** A list row, a notice and an input, and the reader's own row. */
      row: 0xfbf3dc,
      own: 0xf2cf7c,
      ink: 0x1b1512,
      /** A command, a quiet one, and one that cannot be undone, each with its hover. */
      accent: 0xe6a82c,
      accentHover: 0xf3c255,
      quiet: 0x2d4d68,
      quietHover: 0x3b627f,
      dangerFill: 0xc4371f,
      dangerHover: 0xa82c18,
      disabled: 0xd8cfb4,
      text: '#1b1512',
      muted: '#5a4f3e',
      onDark: '#fbf3dc',
      danger: '#b03018',
      good: '#2f5f38',
    },
    // `family` is the name the FontFace is registered under (public/fonts/); `stack` is what the canvas uses.
    // Pattaya, for titles, buttons and big numbers: the game's own words from `display` stage units up.
    font: { family: 'Pattaya', files: 'pattaya', stack: 'Pattaya, "Arial Narrow", sans-serif', display: 28, title: 64, heading: 36, body: 28, small: 22, button: 28 },
    // Be Vietnam Pro, for text a person typed (quiz titles, names) and for every smaller line.
    read: { family: 'Be Vietnam Pro', files: 'be-vietnam-pro', stack: '"Be Vietnam Pro", Arial, sans-serif', weight: '600' },
    pad: 60,
    /** A button held down dips `dip` stage units and its colour goes `shade` of itself (the hit box does not move). */
    button: { w: 240, h: 64, notch: 9, shadow: 5, press: { dip: 3, shade: 0.8 } },
    /** The question asked once before End or Close room (`look/confirm.ts`), over the stage dimmed. */
    confirm: { w: 900, h: 340, textY: 100, minorY: 175, minorPx: 26, buttonW: 300, buttonH: 88, gap: 40, pad: 34, dim: 0x1b1512, dimAlpha: 0.6 },
    /** Every box of the interface is a printed label: its corners step in by `notch`, its black shadow falls `shadow`. `radius` is how far its content stays from the ends of its edges. */
    panel: { radius: 24, notch: 16, shadow: 7, line: 4 },
    slip: { notch: 8, shadow: 4, line: 3 },
    row: { h: 72, gap: 8, notch: 6, line: 2 },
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
      /** Two paper columns side by side: x of each panel and its width; the rows sit `rowInset` inside. */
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
