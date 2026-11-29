# games/lightning-kart/render

Owns: the mode 7 view of the road and what stands on and beside it: the track texture, the
shader, the skyline, the road overlay and the roadside props. The game's rules that cross
folders are in the `CLAUDE.md` one folder up; paths here are written from that folder.

## Rules

- The view is mode 7: `render/track-texture.ts` rasterises each track once per game into a
  canvas texture keyed by the track, which every later race and the Debug scene reuse; it is
  padded right and down to a power of two so Phaser makes mipmaps on its one upload, and
  nothing draws on it afterwards (`update()` on it reads every pixel back and is never
  called). It is drawn in passes on a pooled canvas taken in the first pass, which joins the
  texture manager only in the last pass, the upload, so a build cut short leaves nothing
  under the key and its step's `release` gives the canvas back; the Ready scene runs them a
  frame each, `createTrackTexture` (the Race scene when the key is missing, the Debug scene)
  in one go. `render/mode7.ts` samples it through a full-stage shader and sets the mipmap
  filter and `C.ui.road.anisotropy` anisotropic samples (`EXT_texture_filter_anisotropic`)
  on its GL texture each time a view is made. The host's `render.mipmapFilter` creates every
  power-of-two texture, the props' and the vignettes' too, with that filter. The shader asks
  for `highp` floats where the GPU has them, `mediump` elsewhere. The same shader draws the sky, a sun
  at a fixed world direction and the ground fog. The view needs WebGL; the Race scene shows
  one line of text without it and still handles engine events, which the headless flow
  spec relies on.
- The skyline is `render/skyline.ts`: a silhouette drawn once from `C.ui.road.skyline.seed`
  into a strip `2 * PI * focal` px wide (`focal = SH / 2 / tan(fov / 2)`, so it slides at the
  sun's rate at the screen centre), shown as two images end to end on the horizon row at
  `DEPTH.ground + 1`, slid by whole px by `setYaw(cam.yaw)` from `followKart`. Not a tile
  sprite: one would resample the strip into a power-of-two canvas.
- There is no kerb: a glowing stripe runs just inside both road edges all the way round. A
  faint hex lattice (`C.ui.road.paving`) lies on the asphalt, and over it
  `C.world.lanes - 1` dashed lane lines (`C.ui.road.lane`), both under the stripe.
- The wall with the stripe's core and even glow inside it, the start line and the checkpoint
  marks are painted in the texture and drawn again over it near the eye by
  `render/road-overlay.ts` (`C.ui.road.overlay`): one Graphics of triangles at depth 0.5 in
  both scenes, over the ground's shader and under the skyline, projected with a copy of
  `projectToScreen`'s maths and clipped at `C.camera.near`, fading out with depth and where a
  feature's thinnest part gets thin on screen, so far away only the texture draws them. It
  takes its shapes from the texture's own (`edgeNormal`, `EDGE_BANDS`, `startChecker` in
  `render/track-texture.ts`, the mark width `C.ui.road.markW`) and its colours from
  `C.ui.road`. It never draws a spot twice: the glow is two strips beside the core, each
  checker cell is its own, and the stripe stops where a band crosses it.
  `update(cam)` runs every frame after the camera moves, from the Race scene's `placeWorld`
  and the Debug scene's `update`. `overlay.wallH` above 0 stands the wall up (an option, off).
- The roadside props are `render/props.ts`: one canvas texture per kind, drawn once at a
  power-of-two size behind a `textures.exists` guard; `update` projects only the props
  within `C.camera.fogFar + C.ui.props.reach` ahead of the eye along its heading, not along
  the lap, fades them with the ground fog and hides the rest. A sign right of the road is
  flipped so its chevron points into the road.

## Verify

Run as the `CLAUDE.md` one folder up says.

- `render/mode7.spec.ts`: the shader against the projection.
- `render/track-texture.spec.ts` (headless): the paving read from the texture's pixels, ink on
  every hexagon edge up to the road's edge and none past the wall, both tracks.
- `render/road-overlay.spec.ts` (at 1920 by 1080): the wall's, the stripe core's, the start
  line's and a checkpoint mark's edges where the projection puts them and sharp, the wall on
  the arc in the tightest bend, the Debug scene drawing it, mid-fade each part one layer over
  the texture (no colour drift), the hand-over to the texture, nothing above the horizon or
  behind the eye, the triangle count on both tracks.
