# games/lightning-kart/track

Owns: the tracks as data and their geometry: the `TrackDef`s, the walk that lays one out,
the box rows and the props' world points. The game's rules that cross folders are in the
`CLAUDE.md` one folder up; paths here are written from that folder.

## Rules

- A track is a `TrackDef` in `track/`: pieces walked by `track/geometry.ts` `layout`, which
  must end heading +x west of the origin and closes the loop itself with two arcs and a
  straight (the finish). The arcs bring the walk's end level with the origin, so they are
  gentle only when the walk already ends nearly level. The world is y down, like the
  texture; a positive heading change is a right turn. Checkpoints are fractions of the lap.
- Both tracks bend right only and never tighter than radius 120, the closing arcs included.
  The texture adds `C.world.texMargin` plus a road width on every side of the centreline's
  bounds, so at `C.world.texScale` 4 those bounds must stay within 892 units a side for the
  4096 px cap (`track/geometry.spec.ts`).
- `buildTrack` spreads `C.world.rowsPerLap` box rows evenly round the lap, bends included,
  the first half a row gap past the line, and lays one box per lane at each lane centre;
  the engine sees only that flat box list, and a hit darkens that one box for its cooldown.
- A `TrackDef`'s `props` are scenery: a distance along the lap and a signed offset across it
  of at least the road half width plus the wall (`C.ui.road.wallW`) plus 1, so a prop
  stands outside the wall; `buildTrack`
  resolves them to world points and the engine never sees them.

## Verify

Run as the `CLAUDE.md` one folder up says.

- `track/geometry.spec.ts`: the layouts, the queries, the lap's length (at least the server's)
  and bends, the texture size, the box rows and the props.
