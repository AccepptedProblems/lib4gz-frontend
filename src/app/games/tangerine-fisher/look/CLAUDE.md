# games/tangerine-fisher/look

Owns: everything that decides how anything looks, as drawings a scene composes and never draws. A
scene imports one door per drawing: `fish.ts`, `sea.ts`, `angler.ts`, `hook.ts`, `octopus.ts`,
`jelly.ts`, `net.ts`, `ui.ts` for the widgets (its `arrow`, a filled triangle up or down, is the break board's: Oswald has no arrow letters), `scroll-thumb.ts` for the thumb of a scrolling list, `time-bar.ts` for the bar on the question strip's top edge, `ripple.ts` for the rings of water taps and `confirm.ts` for the question asked before Close room. The `-draw` and `-catalogue` files behind a door
are not imported by scenes. `bake.ts`, `ink.ts`, `layers.ts` and `canvas-pool.ts` are the shared
kit. `spec-recording.ts` is imported only by specs.

## Rules

- The only Phaser Graphics calls of the game live in this folder. Scenes never draw.
- `fish.ts` is the only file of the fish drawings a scene may import: `createFish`, the `Fish`
  and `FishState` types, `fishPortrait`, `FISH_IDS`, `fishName`, `fatnessOf`, `titleOf`, `depthOf`,
  `sizeOf` (the growth, 1 to 3), `LABEL_DEPTH`. An image file can replace the drawings by keeping that
  interface.
- The eight ids `tangerine`, `clown`, `puffer`, `angel`, `tang`, `betta`, `koi`, `guppy` are
  stored on the server and never renamed. The shown names may change. An unknown id draws the
  tangerine.
- A fish is data in `fish-catalogue.ts` and one drawing in `fish-draw.ts`. Every part is
  anchored to the body by `[u, v, dx, dy]`, so a fatter body carries its fins. Fatness is
  `min(streak, C.fish.maxFatness)`, 6; there are no separate drawings per size.
- Size law: a fish of fatness f is `1 + C.fish.grow * f` times as long and tall as the plain one
  (1 : 2 : 3 at 0, 3, 6), `growth(f)` in `fish-draw.ts`. The factor lives only in `C.fish.grow`.
  Body length, fins, tails, spikes, eyes and goo all scale by it; line widths do not. The reshape
  (a rounder body, the belly dropping) adds only to the height. `look.len` is the plain body
  length and does not change with fatness. Every fish is shown at `C.fish.scale` (0.8) of its
  drawing, the growth and a scene's `setScale` on top; its name keeps its size. A box in stage
  units (the slot, the name's air, `below()`) is the drawing's times that scale.
- Only the plain fish with its name fits the 150 by 110 slot (`C.fish.box`). Bigger fish overlap
  their neighbours by design: a scene gives a fish `depthOf(streak)` as its depth, higher for
  a smaller fish, so the smaller is drawn on top.
- A fish is two objects, `fish.object` (without its name) and `fish.label` (the name and title, at
  `LABEL_DEPTH`, above every fish). A scene adds both directly to its display list: a Phaser
  Container ignores its children's depth, so neither may sit inside a Container that must sort them.
  `setPosition`, `setScale` (the label keeps its size), `setState`, `tick` and `destroy` keep both in step.
- A fish is three layers (tail, body, slime) and a label. Each layer is baked once with
  `generateTexture`, at the game's pixel ratio, under the key `fish:<id>:<fatness>`,
  `fish-tail:<id>:<fatness>:<own|rainbow step>[:slime]` or `fish-slime:<id>:<fatness>`, and every
  fish with that key shares the texture and shows it as an Image; no Graphics stays on the display
  list. A bake draws with round line joins into a canvas the bake
  creates itself and adds with `textures.addCanvas`, never one from Phaser's CanvasPool.
  `canvas-pool.ts` drops free opaque canvases from the pool before the host starts the game (a
  `Text`, such as a name, takes a pool canvas too), and the game's config is transparent. A bake is made at
  no more than `C.fish.bakePx` pixels per stage unit (a drawing may ask for fewer), shown at the
  matching scale. The game's pixel ratio is capped at 1.25. A headless game has no renderer to bake with, so there each layer is a Graphics redrawn
  only when its fatness, rainbow or slime changes (the specs record those). Textures are counted by the layers (`Art`, `bake.ts`) that show them and removed, with their
  canvas, when the last lets go: a fish that changes fatness, rainbow or slime frees what it no longer
  shows, a destroyed fish frees its own. A rainbow fish's tail is the one exception: while it has the rainbow
  its eight turns are held (`Art.show(..., hold)`), each baked once, on first use, and a change of fatness or
  slime, the end of the rainbow or the fish's destroy frees all eight. The tail is drawn about the tail joint, where its Image sits and turns.
  A layer hidden with `Art.hide` (the slime when it goes, a hook's tag, the net's parts) lets go of its texture and
  shows Phaser's `__DEFAULT`: no Image ever keeps a texture that was removed, since `Container.getBounds` measures
  hidden children too and a removed texture's frame throws there. `Fish.below()` gives how far a fish reaches under
  its position from its drawings' boxes (the tail's box turned by its flap either way, the slime while slimed, the
  bob); a scene measures a fish by it, never by `getBounds` on its Images. A baked Image's bounds pass its ink by
  `BAKE_MARGIN` and less than a pixel of rounding.
- `tick` only turns the tail and bobs the body, except that a rainbow fish swaps its tail to the
  next of `PHASES` (8) baked turns and its name to the next of eight Texts every `C.fish.rainbowMs`.
- The rainbow tail is `STRIPS` bands. The
  rainbow name is a Text per turn, each filled with a canvas gradient as wide as the text itself,
  made when its turn first comes and only shown and hidden after: no Text is repainted by time.
- The tang's `halo` in `fish-catalogue.ts` is a thin light rim round its body; the other seven have none.
- A name is cut between grapheme clusters (code points without `Intl.Segmenter`) with an ellipsis,
  so name and title fit `C.fish.box` wide. `setState`, `tick`, `setPosition` and `destroy` do
  nothing after `destroy`.
- Slime is a bright goo over the body and its front fins, with the eye drawn again on top; the
  tail keeps its colour and gets a drip or two.
- The fish stands `C.fish.lift` below its position and the label sits above everything drawn
  over the body, at the extremes of the bob and of the tail's flap. The plain fish with its name (slime drips apart) fits `C.fish.box` with 2 units to spare above
  and below, over the whole bob and flap, and at every fatness the name sits 1 to 2 stage units above
  its own fish; `fish.spec.ts` checks both. The name rises over the tail's real
  outline, not its box.
- The streak titles are display text in `C.fish.titles`.
- Nothing here imports Angular, a service, or anything under `app/components/`.

## Every drawing

- The look is the fish's: chunky cartoon, bold ink outlines, flat bright colours, friendly faces.
  Each drawing is `create...(scene, ...)` returning an object with its Phaser object(s), a `set...` for
  state, `tick(timeMs, motion)` and `destroy()`. With `motion` false nothing moves, shakes or pulses.
  Every drawing takes the numbers the server sends as arguments: the sea its `waterline` and
  `seabedY`, the school the swim area and the waterline, the net the area and the waterline. `C.sea` is
  today's copy of those two, for the sheet and the specs. The stage itself is fixed at 1600 by 900.
  Each drawing's objects are made off the display list: the scene adds them.
- Static art is baked once into textures through `Art` (`bake.ts`), drawn with `Ink` (`ink.ts`), which
  uses only the Graphics calls the spec recorder handles. What runs every frame is a transform
  (position, scale, rotation, alpha, a swapped texture). Text is made with `safeText`, which drops
  opaque pooled canvases first.
- Depths are `LAYER` in `layers.ts`, back to front: sea, angler, fish (`depthOf`, 0 to 6), octopus,
  label, net, school, line, hook, mark, own fish (`LAYER.own + depthOf`), own octopus, own label, ripple, tag. The
  school hides every fish and name under it, and never a hook, its tag, an angler's line or the player's
  own fish and name. A scene puts every object directly on its display list at the depth the drawing
  sets, and gives the player's own fish and name `LAYER.own + depthOf(streak)` and `LAYER.ownLabel`. An
  octopus that holds another player's fish stays at `LAYER.octopus`; one that holds the player's own
  fish gets `octopus.object.setDepth(LAYER.ownOctopus)`, above that fish and below its name and every tag.

## Sea (`sea.ts`)

`createSea(scene, { waterline, seabedY })`: `object` is 1600 by 900 from its origin at `LAYER.sea`: sky, shore,
the waterline, water, seabed, rays and bubbles. The shore, its trees and the anglers' footing move with
the `waterline` it is given; the sheet and the specs pass `C.sea`. The baked back texture is the stage's
size and its 3-unit margin, no wider. It is for game screens; menus keep `backdrop` in `ui.ts`. Scale
`object` to show it as a tile.

## Anglers (`angler.ts`)

`createAngler(scene, index, feet, hook)`: index 0 grandfather, 1 grandmother, 2 grandson, 3
granddaughter, the order of the server's `asker`. `feet` is the figure's origin, `hook` the hook's
point. Stand an angler `anglerOffset(index)` left of its hook's x so the rod tip hangs over the hook (it
assumes `look` 0). Two objects: `object` (`LAYER.angler`) and `line` (`LAYER.line`, a separate object
because it must sit above the school). Pose `idle`, `asking` (raised hand and a "?" bubble), `cast`
(wind-up and flick over `CAST_MS` from the first tick after the pose is set, then the line stays out to
the hook's eye, `HOOK_EYE` above the hook point; the settled frame leans toward the water with the rod
raised), `net` (the granddaughter: no rod, no line, both arms thrown forward and up with a coil of rope,
the body leaning; `hand` is where the net's rope ends). `look` 0 faces the viewer; -1 or 1 turns the figure
to that side, in profile on both legs, and the rod and its arm turn with it, in front of the body, so the
rod points the way it faces and the line still runs from its tip to its hook. `setHook(point)` moves the
line's end, for a fish reeled up; the scene moves the hook's own object with `Hook.setPosition`.
`setState({ avoid })` takes the box the speech bubble keeps clear of: the asker's `Hook.tagBox`, a tall tag
that grows over the shore in front of it. The bubble then moves out along the asker's free side until it is
past the box, or above the box where the stage has no room at the side.

## Hooks and tags (`hook.ts`)

`createHook(scene, at, maxWidth = 330, room = {})`: `object` (`LAYER.hook`) and `tag` (`LAYER.tag`), both
origin at the hook's point; the tag stands `C.tag.lift` above it, toward the shore. The hook is a J about
60 tall: an eye `HOOK_EYE` above the origin, a shank straight down through the origin, a round bend
curling to its right and a point with a thin barb rising to half the shank's height. `setPosition(x, y)` moves
hook, tag and `tagBox`. Mode `carrying`, `aimed` (the player's own choice, made and not yet bitten: a cream tag in a heavy tangerine outline with no padlock, a bare tangerine ring on the hook with no halo, and a pop of the tag by `C.round.aimPop` over `C.round.aimPopMs` from its first tick in the mode, none with `motion` false), `locked` (the player's own choice once bitten: padlock, halo), `right` (lit) or `dimmed`;
an empty answer is an empty hook with no tag. `key` (1 to 4, or null) puts a small number on the tag: a disc
(`C.tag.key`) centred on the plate's top-left corner, drawn with the plate (`drawTag`'s `keyed`), with the digit
in a Text of its own that follows it in the tag (the answer's Text is always first in `tag.list`). The disc stays clear of the
answer's text box at every size and hangs over the plate's top and left by its radius plus half the edge line. `tagBox` is the plate alone, with or without a number: the disc is
decoration and moves nothing. A mode's drawing keeps the plate's box and fit. A change of `key` alone remakes no answer Text and does not change the fit.

An answer is never cut, with no ellipsis, and its tag stays on the stage. `fitTag` wraps it (a binary
search for each line's break; a word wider than a line breaks between graphemes) and shrinks the font by 2
from `C.tag.startPx` (30) toward `C.tag.floorPx` (24) while it needs more than `C.tag.maxLines` lines; at
24 the tag adds lines as it needs. If the tag would still reach above `room.top` (the stage y its top must
stay under; default `C.tag.edge`, 8), the font keeps shrinking by 2, only as far as it takes, down to
`C.tag.minPx` (16). If even that does not fit, the tag widens to `room.wide` (default `maxWidth`: no
widening; `tagWideAt(x, hookXs)` gives the room beside a hook: the stage's edge and a neighbour's tag as
wide) and tries the sizes from 24 down again. Only then may it overflow the top, which 200 emoji do. The
room is measured from the hook's place when the answer is set: a hook moved later keeps its tag. The
tag's height is `tagHeight(lines, px)`, lines times `C.tag.lineGap` times the font, an upper bound of
the real tag. A tag is `maxWidth` wide (330) and grows upward from its foot, over the shore. `fitTag` measures
with Open Sans: load it first. A new Text is made only when the answer changes; a change of mode restyles it.
The tag layer is above every fish and name, so a fish three times normal size at the hook never covers it.

## Octopus (`octopus.ts`)

`createOctopus(scene)`: `object` at `LAYER.octopus`, origin the mantle's middle, scaled by the growth
given to `setGrowth` (`sizeOf(streak)` of `fish.ts`, 1 to 3). A tall see-through mantle with the eyes low,
eight thick arms with suckers starting under them, in a violet no jellyfish wears. The held fish goes at
`belly`, on a depth below the octopus, and shows through the mantle. Pose `arriving`, `holding`,
`spitting`. To spit, the scene puts the fish at `leaving()` (44 units times the growth from `spit.at`, the
mouth, along `spit.dir`), its object turned by `spit.angle`, and gives it a depth just above the octopus's (not
under it, as a held one is): the pose draws a wide open mouth, an oval across that way, and a plain
fish put there has its tail inside it and its head out, with the motion marks beside its way.
Set `LAYER.ownOctopus` on the object when it holds the player's own fish.

## Jellyfish (`jelly.ts`)

`createJelly(scene, colourway 0 to 2, size)` is one. `createSchool(scene, area, waterline)` lays out a
school over `area` (the swim area, which the server sends) wholly under `waterline`: no bell, at the top
of its sway, reaches above it, so the top rows hang a little below the area's top. `layoutSchool` gives
the placement. Each row is one baked strip, and behind them is one baked curtain, a small texture stretched from just
under the waterline to the bottom of the area plus the sway, `SCHOOL.bleed` wider each side: opaque deep
water with faint jellyfish shapes. With the area and waterline of the sheet the school is 8 Images (7
strips and the curtain) in 1 Container, at `LAYER.school`, hidden until `show()`. Together they leave no
pixel of the area under alpha 0.99 once the fade is done. With motion on each strip also breathes: its
height varies by `SCHOOL.breath` about its rim line, out of phase with the others. It fades in over `SCHOOL_FADE_MS` and,
with motion on, also drifts in from the left and each strip sways on its own; with motion off it fades
in place. `bounds` is what the school covers now.

## Net (`net.ts`)

`createNet(scene, area, waterline)`: `area` is where it lies over the fish at progress 0; it must
cover every fish, a fish of three times normal size in the bottom row included. `object` stays at the
origin and its children are in scene coordinates, at `LAYER.net`. `setProgress(0..1)` raises it until
its bottom edge is at the waterline; `lift` is how far it has risen: a scene moves the fish by it.
`slip()` and `jump()` are small moves, shown with motion on only. `setSafe` loosens it. `setOutcome`
`torn` hides the mesh and drops two halves (with motion off they rest where motion on ends);
`pulled` shows a sack, `BAG` (480 by 300), hanging from the granddaughter's rope: its neck knot is 5
units under the waterline, its right edge 40 units in from the area's right edge, its body in the water,
and with motion on it swings up to 0.05 radians about the neck. `setAnchor(hand)` ends the rope at her
`hand`, taut to the knot. `box` is the sack's outline now, swing included.

A scene shows the class in a pulled sack like this: it packs the fish with
`packFish(items, net.pack)` (an item is `{ size: sizeOf(streak), mine }`), which gives each fish a
position and `PACK_SCALE` (a half) in the coordinates of the sack at rest, big fish in the top rows, the
biggest of the others in the top middle and the player's own in the bottom middle. Each tick it sets the fish's position to `net.carry(position)`,
turns its `object` by `net.swing`, scales it with `fish.setScale(scale)` and gives it `depthOf(streak)`,
so the mesh (`LAYER.net`) lies over every fish but the player's own. It hides every name
(`fish.label.setVisible(false)`) except the player's own. The player's own fish goes at
`LAYER.own + depthOf(streak)`, above the mesh, with its ring: `createMark(scene)` gives `object`, which the
scene adds at `LAYER.mark`, and `place(x, y, size, scale)` at that fish's carried position. A scene calls `mark.tick` and `mark.place` every
frame, in either order (`tick` keeps the pulse, `place` the size and position), and destroys the mark with
the net.

## Time bar (`time-bar.ts`)

`timeBar(scene, x, y, w)`: `x, y, w` are the question strip's top left and width. It makes one Graphics through
`scene.add.graphics()`, as `scroll-thumb.ts` does, so it is on the display list at once; `object` is that Graphics and
the scene sets its depth (the strip's plus 0.25). The bar lies along the strip's top edge, inset by the panel's corner
radius. `set(fraction, color)` fills that share from the left end and redraws only when the width in whole stage units
or the colour changes; `fraction` and `color` hold what was set. `timeColor(fraction)` gives the colour (`C.round.timeBar`).

## Ripple (`ripple.ts`)

`createRipples(scene)` gives `add(x, y)` (stage units), `tick(timeMs, motion)`, `rings` (each ring's `x`, `y`, `radius`, `alpha` as last drawn) and `destroy()`. Each ring is one Graphics through `scene.add.graphics()` at `LAYER.ripple` (over every fish and name,
under every tag and widget). It is born at the next `tick`, widens from `C.round.ripple.from` to `to` and fades over `C.round.rippleMs` of the time passed to `tick`, with `motion` false it keeps `still` and only fades, and is destroyed when done. It owns no timer and no tween; the scene ticks it from `update` and calls `destroy()` on its end.

## Buttons (`ui.ts`)

`button` and `iconButton` paint a pressed look while held: the face and caption dip `C.ui.button.press.dip` and the colour goes `shade` of itself; the container's size and hit box never change. The look is paint only and never decides whether the button fires: the action's own state (`pressed`) is separate and works as it did before the look existed. The look starts at a `pointerdown` on the button and ends at the first of a `pointerup` on it, a `pointerout` from it, the next release of any pointer that the button's own scene hears (the scene input's `pointerup` and its release outside the canvas; the watcher is armed at a press and stays armed until that release) or `Button.release()` (Home's list, when a press becomes a drag; it ends the look only). A release taken by a scene above, the Sideways cover, is not heard: the look then stays until the next release. A button
drawn again while held through `keepPress` looks pressed again from its emitted `pointerdown`.

`iconButton`'s icons are `gear`, `close`, `left`, `right`, `sound-on` and `sound-off`; the button is named by its icon, and the sound pair is two names for one switch (`sound-on` while sound is on). The speaker is drawn in the button's own ink, so a disabled one greys it.

## Verify

- `fish.spec.ts` and `scenery.spec.ts` run on headless Phaser with a recording stand-in for Graphics
  (`spec-recording.ts`: real Graphics whose draw calls keep their boxes; a draw method it does not
  handle throws). Headless Phaser draws no pixels and has no renderer to bake with.
- `fish-baked.spec.ts` and `scenery-baked.spec.ts` run on the Canvas renderer and read pixels: baked
  textures, their sharing and release, no drawn pixel on a texture's outermost ring, the school's
  coverage of the swim area.
- How anything looks is checked by `scripts/fisher-sheet.mjs` and its two pictures. Screen 2 has four
  panels built the way a scene builds (every object straight on the display list at its `LAYER` depth,
  each shown by a camera of its own): the layers, a hook row at real proportions, the whole sea under
  the school, the pulled sack. The rest of the sheet puts each group in a scaled Container, which shows
  array order, not depth.
