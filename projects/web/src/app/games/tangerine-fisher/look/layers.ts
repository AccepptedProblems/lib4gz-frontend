/**
 * The depth of every layer of a game screen, back to front. A scene puts each drawing's objects
 * directly on its display list (never inside a Container: a Container ignores its children's
 * depth) with these depths. Fish take `depthOf(streak)`, 0 to `C.fish.maxFatness`.
 */
export const LAYER = {
  /** The sea and the shore. */
  sea: -100,
  /** The anglers' bodies and rods. */
  angler: -50,
  /** The other players' fish while they are pale prints: behind the jellyfish, so none covers its eyes. */
  pale: -40,
  /** The jellyfish that wait under the answers, behind every other fish. */
  lurker: -20,
  /** Every fish, by `depthOf`: 0 to `C.fish.maxFatness`. A fish's name sits at `label`. */
  fish: 0,
  /** A jellyfish's tentacle and its ink: over the fish it takes. The player's own fish is taken at `ownGrip`. */
  grip: 15,
  /** Every fish's name: above every fish. */
  label: 20,
  /** The net, over the fish and their names. Its mesh lets them show. */
  net: 25,
  /** A hook question's box: over every other fish and name. */
  strip: 31,
  /** Each angler's line. */
  line: 34,
  /** A hook. */
  hook: 35,
  /** The ring round the player's own fish in a pulled net's bag: over the mesh, under that fish. */
  mark: 38,
  /** The player's own fish: `own + depthOf(streak)`, above the hooks. */
  own: 40,
  /** A tentacle that takes the player's own fish: above that fish (up to `own + C.fish.maxFatness`), below its name and every tag. */
  ownGrip: 52,
  /** The player's own fish's name. */
  ownLabel: 55,
  /** A ring where a tap on open water was taken: over every fish and name, under every tag. */
  ripple: 58,
  /** A hook's answer tag: above everything, even the biggest fish at its hook and that fish's name. */
  tag: 60,
} as const;

/** How far above a hook's point its eye is, where the angler's line ends. */
export const HOOK_EYE = 35;
