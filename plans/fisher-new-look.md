# Tangerine Fisher: the Đông Hồ look

Status: ACCEPTED by the owner on 2026-12-27. Written 2026-12-26, rewritten on 2026-12-27 when the owner
chose Đông Hồ over the painted, 3D and storybook versions.

Progress, 2026-12-27: steps 1 to 8 done, and step 9 on the owner's Mac; what is left is the owner's phone. After
the plan the owner asked for a wave down the swimming fish (see Decisions) and for the four people to be redrawn.
While a hook question is open the other fish show as pale prints behind the jellyfish. Not done as drawn in the
sample: the people on the pier turn only their heads.
Two independent reviews were done and their findings fixed, but for these: a caught fish's name can slip behind the
badge as it is reeled off the stage, as before this plan; a fish that changes size is drawn at that moment, slower
than before (up to about 60 ms for eight fish on the owner's Mac); and one very long answer makes the letters small on
all four boxes, since the boxes are equal.
`look/strip-webgl.spec.ts` needs a browser with WebGL: `--browsers=ChromeHeadlessGL`.

Sample to play: https://claude.ai/artifact/M7Rgot3YumizeK6TjRqkyr (private to the owner).
Its `kit.js`, `dongho.js` and `stage.js` are the reference for shapes, colours and timings.

## Why

The layout and the rules work. The drawing and the motion do not:

| Seen today | Cause in the code |
| --- | --- |
| Everything looks like clip art | One navy outline (`C.fish.ink`) and flat fills on every shape, near or far (`look/ink.ts`) |
| The player's own fish is lost in the question | About 60 jellyfish with faces, as bright and outlined as the fish (`look/jelly.ts`) |
| Fish look like cardboard | The body is one rigid picture; only the tail turns on a hinge (`look/fish.ts`, `tick`) |
| Fish flip like a card | Facing is `flipper.scaleX`, changed in one frame |
| The octopus jumps between poses | Three pictures swapped at once (`look/octopus.ts`) |
| Big fish cover each other and their names | A streak only scales the fish, up to 3 times |
| Answer boxes differ in size and in letters | Each tag is fitted alone (`fitTag` in `look/hook.ts`) |

## What changes

One numbering, used in the steps and in chat. 1 and 2 are the owner's request; 3 to 6 are the review.

1. **Đông Hồ woodblock look.** Five flat mineral colours (red, yellow, green, indigo, paper white) and
   a black key line of uneven width, printed slightly out of register on grainy shell paper. Curled
   clouds, ridged hills, a red sun, a red-lacquer pier, wave boards, and rainbow waves as the sea floor.
2. **Movement like water puppets (múa rối nước).** Poses change twelve times a second; positions
   stay smooth. Fish are jointed pieces on pegs. Wave boards slide past each other. People rock in
   small steps.
3. **Water you can see move.** Printed ripple rings spread from each tap, and the wave boards and wave
   lines drift. This replaces the water shader the review asked for; see Decisions.
4. **Equal answer boxes.** All boxes of a question have one width, one height and one letter size:
   the largest at which every answer fits.
5. **Four jellyfish with a job.** The wall goes. One black jellyfish with red folk-mask eyes waits
   under each answer in use. As the time runs out its eyes open wider and flames grow round them. It
   shoots a tentacle at each player who did not answer and drags them in; they come back inked.
6. **Each fish drawn three times, once per size** (the owner's rule, 2026-12-27:
   not only bigger). Never one picture scaled up. Lines keep the same thickness at every size, and
   body, fins, scales, eye and costume are cut again for each. All 24 are in the sample.

   In all fish: at the start a round eye, a few scale marks and plain fins. At 3 in a row a ringed
   eye, rows of scales and a coloured fin edge. At 6 a folk-mask eye and brow, patterned scales, a
   cheek curl and dotted fin edges.

| Fish | Start | 3 in a row (Vuyp) | 6 in a row (Pro) |
| --- | --- | --- | --- |
| Tangerine | Two leaves | A blossom | A crown of blossoms, a leaf cape and a small fruit |
| Clown | White bands | A jester's collar | The collar, a belled hat and a diamond-pattern coat |
| Puffer | Short bristles | White spikes | Red and yellow spikes, studs and a crown |
| Angel | Two stripes | A ring of light | A sun with rays, and feathered wings |
| Tang | A black patch | A lightning mark | A mane of lightning and two marks |
| Betta | Plain long fins | A small flame mane | A tall flame mane and patterned scales |
| Koi | Red patches, short whiskers | Rows of scales, long whiskers | A dragon's horns, mane, beard and whiskers (cá chép hóa rồng) |
| Guppy | A plain fan tail | Seven peacock feathers | A full peacock fan in two rows, and a crest |

## Decisions

All are the agent's choice, open to the owner's correction. The first five change earlier work or
the review.

| Question | Decision |
| --- | --- |
| Fish size | 1 : 1.35 : 1.75 instead of the owner's 1 : 2 : 3 (2026-12-09). The drawing now shows the streak, and at 3 times the fish hide each other. |
| The octopus | Retired. The jellyfish takes over its job, so one creature means one thing: you did not answer. |
| The green slime | Becomes black ink, to match. The server's `slimed` field keeps its name. |
| The review's water shader | Left out. Bending light and glow would turn a flat print into something else. |
| The review's vertex animation | On a mesh (owner, 2026-12-27; first done with two joints). One wave runs from the nose to the tail, wider and quicker the faster the fish swims, calm in still water. A turn goes head first through the same mesh. It works the same without WebGL. Less motion stops it. |
| Characters from films and games (Nemo, Dory, Pokémon, LoL) | Not used. They belong to other companies, and this game is meant for the public. Item 6 gives the same fun with characters of our own. |
| Hiding the other players while a question is open | They stay as pale prints. Nothing leaks: the server already sends no other player's swim until the question closes (`contracts/tangerine-fisher.md`). A watching host still sees every fish in full. |
| Many players without an answer | Each is taken by the nearest jellyfish. Over three on one jellyfish, one tentacle takes a group. |
| Two or three options | A jellyfish only under the spots in use. |
| A very long answer | It shows whole. Letters stop shrinking at today's floor of 24; past that, all boxes of the question grow taller together. Only boxes that would leave the stage shrink their letters further, as today. |
| Keeping 30 fish readable | Your own fish is drawn last, larger, with a yellow edge. When fish crowd, those behind lose their scale lines and keep colour and outline. |
| Colour alone | Never the only sign: right, wrong and chosen also differ by mark or place. |
| Fonts | Pattaya for titles and numbers, Be Vietnam Pro for reading, both under the open font licence. They replace Oswald and Open Sans in this game only. |
| How it is drawn | As today: `look/bake.ts` bakes Graphics into textures. Colour plates and key lines are filled polygons, which Graphics can draw. The paper grain is one texture. No image files, no new library. |
| Weak devices | No shader is needed, so the game also looks right without WebGL. Less motion stops the boards and the rocking. |
| Server, contract, sounds, rules | No change. Fish ids stay. |

## Steps

Each step leaves the game playable. The drawings keep their interfaces (`Fish`, `Angler`, `Hook`,
`Net`, `Sea`), so the scenes change little. Steps 2 to 8 would mix two looks on screen, so they ship
together after step 9; step 1 can ship alone. Spec runs take the lock `/tmp/lib4gz-karma.lock`.

1. **Equal answer boxes (4).** `look/hook.ts`, `scenes/round-stage.ts`. Fits today's look.
   Verify: specs with 2, 3 and 4 options, short, long and 200-character answers, show one width, one
   height and one letter size, no cut text, and no overlap with the corner button or the badge.
2. **Print kit, paper, sea, pier and fonts (1, 3).** `look/ink.ts` (plate and key line), `look/bake.ts`,
   `look/sea.ts`, `look/ripple.ts`, `constants.ts`, `public/fonts`.
   Verify: pictures against the sample; every Vietnamese accent renders in both fonts.
3. **Fish: three looks, joints and turn (1, 2, 6).** `look/fish-catalogue.ts`, `look/fish-draw.ts`,
   `look/fish.ts`, `scenes/sheet.ts`. Each size has its own drawing and its own texture. The sheet of 24 looks is shown to the owner before step 4.
   Verify: sheet of 8 fish by 3 looks, with ink and rainbow; specs show that a turn passes through
   four poses and that the fish is at the server's place at the end of its swim.
4. **Family, rods, lines and hooks (1, 2).** `look/angler*.ts`, `look/hook*.ts`.
   Verify: pictures of idle, asking, cast and reeled up; the line always ends on its hook.
5. **The four jellyfish (5).** New `look/lurker.ts`; `look/jelly.ts` and `look/octopus.ts` go.
   Verify: specs for no answer, late answer, 2 and 3 options, and 30 players with no answer; another
   player's choice cannot be seen before the reveal.
6. **The net (1, 2).** `look/net.ts`: hanging, climbing, torn, pulled, as knotted black cord.
   Verify: pictures of the four states; the fish stay inside while it climbs.
7. **Round screens (1).** Question box, badge, time bar, break board, menu, notices.
   Verify: `scripts/fisher-rounds.mjs` pictures, desktop and phone; text contrast at least 4.5 to 1.
8. **Screens around the round (1).** Home, lobby, fish picker, final ranking.
   Verify: `scripts/fisher-home.mjs` pictures, desktop and phone.
9. **Release check.** Full specs and build, then a real local game with 30 players.
   Verify: 50 frames a second or more on the owner's phone with 30 fish, no growth in memory over ten
   questions, and the owner can find their own fish at once in the crowded picture.

The specs that pin today's drawings (`fish`, `fish-baked`, `scenery`, `scenery-baked`) are rewritten in
the step that replaces each drawing.

## Not proven yet

- A real phone. Ten questions with 30 players on a local server held 60 frames a second in a phone-sized
  headless browser on the owner's Mac, with no growth in memory.
- A crowd: the owner's fish stands out by its yellow edge, but when half a class picks one answer the fish and
  their names still pile up under its hook. Over six on one hook lose their scale lines at the reveal, not while a
  host watches the question.

## Out of scope

Not asked for. The owner may pick any by number.

7. The time bar as a string of firecrackers that burns down. It is in the sample; without it, the bar
   is a plain printed one.
8. The break board tucked away once its rows have settled: today it covers the fish on the right.
9. The winner leaping out of the sea in the final ranking.

Also out: the painted, 3D and storybook versions, tried on 2026-12-27 and not chosen.
