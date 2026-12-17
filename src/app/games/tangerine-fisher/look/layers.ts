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
  /** Every fish, by `depthOf`: 0 to `C.fish.maxFatness`. A fish's name sits at `label`. */
  fish: 0,
  /** The octopus: over the fish it holds, which shows through it. */
  octopus: 15,
  /** Every fish's name: above every fish. */
  label: 20,
  /** The net, over the fish and their names. Its mesh lets them show. */
  net: 25,
  /** The jellyfish school: hides every fish and name below it. */
  school: 30,
  /** Each angler's line: above the school, so it never hides it. */
  line: 34,
  /** A hook: above the school, so it never hides it. */
  hook: 35,
  /** The ring round the player's own fish in a pulled net's bag: over the mesh, under that fish. */
  mark: 38,
  /** The player's own fish: `own + depthOf(streak)`, above the school and the hooks. */
  own: 40,
  /** An octopus that holds the player's own fish: above that fish (up to `own + C.fish.maxFatness`), below its name and every tag. Any other octopus is at `octopus`. */
  ownOctopus: 52,
  /** The player's own fish's name. */
  ownLabel: 55,
  /** A ring where a tap on open water was taken: over every fish and name, under every tag. */
  ripple: 58,
  /** A hook's answer tag: above everything, even a fish three times normal size at its hook and that fish's name. */
  tag: 60,
} as const;

/** How far above a hook's point its eye is, where the angler's line ends. */
export const HOOK_EYE = 35;
