# games/lightning-kart/engine

Owns: the race as plain state and rules (the kart on rails, laps, boxes, boosts and traps,
the streak), the tuning numbers in `constants.ts`, and the synthesized sound. The game's
rules that cross folders are in the `CLAUDE.md` one folder up; paths here are written from
that folder.

## Rules

- The kart is on rails (`engine/kart.ts`): `d` advances by its speed, `steer` slides `offset`
  at `C.kart.slideSpeed` and the road edge clamps it with no other effect; position and
  heading are derived from both every step by `placeKart`, whose heading is the chord across
  one `C.world.spacing`, not the polyline's segment tangent (`worldAt`).
- Laps count only through every checkpoint in order and then the line, each crossed going
  forward by less than `C.world.checkpointWindow` in one step.
- A box is hit in rail space (`engine/race.ts` `step`): in a step that passes its row's
  distance, shorter than `C.world.checkpointWindow`, when the kart's offset there (the slide
  taken as even over the step) is strictly under `C.world.boxRadius` from the box's. So a
  pass hits at most one box of a row, at any frame rate. `boxRadius` must not exceed half a
  lane; at exactly half, as now, a kart passing exactly on a lane line hits neither box beside
  it, and a hair to either side hits one.
- Racers start on the line at the first lane centre right of the middle (`createRace`): on
  the centreline a hands-off kart would pass every row on a lane line and hit nothing.
- Nothing is stored. A boost is one `boost` effect; its `mul` tells a Double Boost
  (`C.boost.doubleMul`) from a plain one. The Race scene reads `boostKind` at the verdict,
  after the press has landed any throw still in flight, and `applyBoost` gives that kind when
  Splash's bottle lands, replacing a running boost. A wrong answer's `applyTrap` lands with
  her bubble: it ends the boost, zeroes the speed and adds a `trap` effect of multiplier 0
  that also blocks the slide; a trap during a trap starts it again. A boost caught during a
  trap starts at once and its clock runs through the trap.
- `engine/streak.ts` alone decides the count, the tier (`C.streak.tiers`) and the break.
  Nothing protects a streak, and no tier has a mechanical payoff.
- Every sound is synthesized in `engine/audio.ts` on Phaser's audio context, so its gesture
  unlock covers them.

## Verify

Run as the `CLAUDE.md` one folder up says.

- `engine/race.spec.ts`: the kart on rails, laps and the finish time, boosts and traps, the
  box hit test.
- `engine/streak.spec.ts`: the streak's count, tiers and breaks.
