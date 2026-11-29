import { RaceAppearance } from '../../../shared/models';

/**
 * Every look: the seven `starter` ones everyone owns and the 24 `common`, `rare` and `legendary` ones the Lucky Draw hands out. A character and a kart are data: parts and colours that
 * `draw.ts` turns into a racer on the road and a portrait. Ids are stable strings
 * that travel to the server in the look calls; never rename one.
 */
/** How the Lucky Draw files an item: the seven `starter` looks are owned by everyone, the others are drawn. */
export type Tier = 'starter' | 'common' | 'rare' | 'legendary';

export interface Character {
  id: string;
  name: string;
  tier: Tier;
  skin: number;
  helmet: number;
  visor: number;
  suit: number;
  /**
   * What sits on the head, in `helmet`'s colour, each its own silhouette: `racing` the open-face
   * helmet with a `visor` stripe, goggles and the antenna; `buns` hair with two buns, a
   * zigzag fringe and a `visor` band; `cap` a cap worn backwards, the hair poking through its
   * adjuster; `crest` a helmet with a `visor` crest, cheek guards and horns; `aviator` a
   * leather cap with ear flaps, goggles on its brim and a `visor` scarf; `cat` a round helmet
   * with two pointed ears and a `visor` ribbon; `space` a big round dome on a ring collar with a
   * `visor` trim and an antenna knob; `skull` no headgear: the head itself is a bone skull in
   * `skin` with no ears, `helmet` its bandana knotted behind with two tails. `swim` is
   * Splash's plain hair with swim goggles (`splash.ts`), never a racer's.
   */
  headgear: 'racing' | 'buns' | 'cap' | 'crest' | 'aviator' | 'cat' | 'space' | 'skull' | 'swim';
  /** The hair where it shows apart from the headgear: Pip's tuft. */
  hair?: number;
  /** The lid's slope, the mood: shallow, flat, raised at the outer end, steep. */
  lid: 'confident' | 'calm' | 'cheeky' | 'angry';
  mouth: 'smirk' | 'smile' | 'grin' | 'frown' | 'toothy';
  /** Lash ticks at the eyes' outer corners, freckles, or a scar through one lid. */
  mark: 'none' | 'lashes' | 'freckles' | 'scar';
}

export interface Kart {
  id: string;
  name: string;
  tier: Tier;
  /** `beetle` a round bubble car, `hotrod` a long narrow nose with fat rear tyres and engine stacks, `tub` a rolled-rim bathtub with a duck, `bones` an open bone frame with a skull at the nose. */
  shape: 'classic' | 'rocket' | 'tank' | 'beetle' | 'hotrod' | 'tub' | 'bones';
  body: number;
  stripe: number;
  wheel: number;
}

/** Whether the caller owns `item`: the starters always, the rest when the wallet lists them. */
export function isOwned(item: { id: string; tier: Tier }, owned: readonly string[]): boolean {
  return item.tier === 'starter' || owned.includes(item.id);
}

export const CHARACTERS: Character[] = [
  { id: 'chr_bolt', name: 'Bolt', tier: 'starter', skin: 0xf1c27d, helmet: 0xf5c518, visor: 0x2b6cb0, suit: 0x2b6cb0, headgear: 'racing', lid: 'confident', mouth: 'smirk', mark: 'none' },
  { id: 'chr_nova', name: 'Nova', tier: 'starter', skin: 0xc68642, helmet: 0x8e44ad, visor: 0xf8f8ff, suit: 0xf8f8ff, headgear: 'buns', lid: 'calm', mouth: 'smile', mark: 'lashes' },
  { id: 'chr_pip', name: 'Pip', tier: 'starter', skin: 0xffdbac, helmet: 0x2ecc71, visor: 0x1b1b1b, suit: 0xe67e22, headgear: 'cap', hair: 0x8a5a2b, lid: 'cheeky', mouth: 'grin', mark: 'freckles' },
  { id: 'chr_rex', name: 'Rex', tier: 'starter', skin: 0x8d5524, helmet: 0xc0392b, visor: 0xf5c518, suit: 0x1b1b1b, headgear: 'crest', lid: 'angry', mouth: 'frown', mark: 'scar' },
  { id: 'chr_ember', name: 'Ember', tier: 'common', skin: 0xc68642, helmet: 0xe8590c, visor: 0xf8f8ff, suit: 0x1b1b1b, headgear: 'racing', lid: 'confident', mouth: 'smirk', mark: 'none' },
  { id: 'chr_frost', name: 'Frost', tier: 'common', skin: 0xffdbac, helmet: 0x74c0fc, visor: 0x1c3d6e, suit: 0xf8f8ff, headgear: 'racing', lid: 'calm', mouth: 'smile', mark: 'none' },
  { id: 'chr_luna', name: 'Luna', tier: 'common', skin: 0xf1c27d, helmet: 0x2b3a8c, visor: 0xdfe6ee, suit: 0x5f3dc4, headgear: 'buns', lid: 'calm', mouth: 'smile', mark: 'lashes' },
  { id: 'chr_coral', name: 'Coral', tier: 'common', skin: 0x8d5524, helmet: 0xff6b81, visor: 0x12b5a6, suit: 0x12b5a6, headgear: 'buns', lid: 'cheeky', mouth: 'grin', mark: 'lashes' },
  { id: 'chr_dash', name: 'Dash', tier: 'common', skin: 0xc68642, helmet: 0x1c3d6e, visor: 0x1b1b1b, suit: 0xf5c518, headgear: 'cap', hair: 0xe9c46a, lid: 'cheeky', mouth: 'grin', mark: 'freckles' },
  { id: 'chr_moss', name: 'Moss', tier: 'common', skin: 0xf1c27d, helmet: 0xf08c00, visor: 0x1b1b1b, suit: 0x5c7c2f, headgear: 'cap', hair: 0x1b1b1b, lid: 'confident', mouth: 'smirk', mark: 'none' },
  { id: 'chr_blaze', name: 'Blaze', tier: 'common', skin: 0xffdbac, helmet: 0x222222, visor: 0xff7a00, suit: 0xc0392b, headgear: 'crest', lid: 'angry', mouth: 'frown', mark: 'scar' },
  { id: 'chr_tusk', name: 'Tusk', tier: 'common', skin: 0xc68642, helmet: 0x0f8b8d, visor: 0xf8f8ff, suit: 0x1c3d6e, headgear: 'crest', lid: 'angry', mouth: 'smirk', mark: 'none' },
  { id: 'chr_ace', name: 'Ace', tier: 'rare', skin: 0xffdbac, helmet: 0x8a5a2b, visor: 0xe0303a, suit: 0x5c7c2f, headgear: 'aviator', lid: 'confident', mouth: 'grin', mark: 'none' },
  { id: 'chr_mika', name: 'Mika', tier: 'rare', skin: 0xf1c27d, helmet: 0xf8f8ff, visor: 0xff8fab, suit: 0x1b1b1b, headgear: 'cat', lid: 'cheeky', mouth: 'smile', mark: 'lashes' },
  { id: 'chr_orbit', name: 'Orbit', tier: 'rare', skin: 0x8d5524, helmet: 0xf1f3f5, visor: 0xff922b, suit: 0xf1f3f5, headgear: 'space', lid: 'calm', mouth: 'smirk', mark: 'none' },
  { id: 'chr_bones', name: 'Bones', tier: 'legendary', skin: 0xf4f1e6, helmet: 0xe0303a, visor: 0xe0303a, suit: 0x1b1b1b, headgear: 'skull', lid: 'cheeky', mouth: 'toothy', mark: 'none' },
];

export const KARTS: Kart[] = [
  { id: 'krt_classic', name: 'Classic', tier: 'starter', shape: 'classic', body: 0xe0303a, stripe: 0xffffff, wheel: 0x222222 },
  { id: 'krt_rocket', name: 'Rocket', tier: 'starter', shape: 'rocket', body: 0x2f6fed, stripe: 0xf5c518, wheel: 0x222222 },
  { id: 'krt_tank', name: 'Tank', tier: 'starter', shape: 'tank', body: 0x3c8d40, stripe: 0x2a2a2a, wheel: 0x3a3a3a },
  { id: 'krt_sunny', name: 'Sunny', tier: 'common', shape: 'classic', body: 0xf5c518, stripe: 0x1b1b1b, wheel: 0x222222 },
  { id: 'krt_mint', name: 'Mint', tier: 'common', shape: 'classic', body: 0x38d9a9, stripe: 0xffffff, wheel: 0x222222 },
  { id: 'krt_grape', name: 'Grape', tier: 'common', shape: 'classic', body: 0x8e44ad, stripe: 0xf5c518, wheel: 0x222222 },
  { id: 'krt_comet', name: 'Comet', tier: 'common', shape: 'rocket', body: 0xf1f3f5, stripe: 0xe0303a, wheel: 0x222222 },
  { id: 'krt_inferno', name: 'Inferno', tier: 'common', shape: 'rocket', body: 0xff7a00, stripe: 0x1b1b1b, wheel: 0x222222 },
  { id: 'krt_night', name: 'Night', tier: 'common', shape: 'rocket', body: 0x1c3d6e, stripe: 0x3bc9db, wheel: 0x222222 },
  { id: 'krt_desert', name: 'Desert', tier: 'common', shape: 'tank', body: 0xd9b26a, stripe: 0x6b4a2b, wheel: 0x3a3a3a },
  { id: 'krt_steel', name: 'Steel', tier: 'common', shape: 'tank', body: 0x868e96, stripe: 0xff922b, wheel: 0x3a3a3a },
  { id: 'krt_bumble', name: 'Bumble', tier: 'rare', shape: 'beetle', body: 0xf5c518, stripe: 0x1b1b1b, wheel: 0x222222 },
  { id: 'krt_hotrod', name: 'Hot Rod', tier: 'rare', shape: 'hotrod', body: 0x222222, stripe: 0xff7a00, wheel: 0x222222 },
  { id: 'krt_tubby', name: 'Tubby', tier: 'rare', shape: 'tub', body: 0xf8f8ff, stripe: 0xf5c518, wheel: 0x222222 },
  { id: 'krt_boneshaker', name: 'Boneshaker', tier: 'legendary', shape: 'bones', body: 0xf4f1e6, stripe: 0x12b5a6, wheel: 0x222222 },
];

/** What a person races as before they choose: the first of each. */
export const DEFAULT_APPEARANCE: RaceAppearance = { characterId: CHARACTERS[0].id, kartId: KARTS[0].id };

/** The character for an id, the first one for an unknown or missing id. */
export function characterOf(id: string | undefined | null): Character {
  return CHARACTERS.find(c => c.id === id) ?? CHARACTERS[0];
}

export function kartOf(id: string | undefined | null): Kart {
  return KARTS.find(k => k.id === id) ?? KARTS[0];
}
