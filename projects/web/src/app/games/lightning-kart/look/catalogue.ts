import { RaceAppearance } from '../../../shared/models';
import { CastId, KartPaint, KartShape } from './cast/art';

/** How the Lucky Draw files an item: the seven `starter` looks are owned by everyone, the others are drawn. */
export type Tier = 'starter' | 'common' | 'rare' | 'legendary';

/** Ids are stable strings that travel to the server in the look calls, so they keep the names of the first cast; never rename one. */
export interface Character {
  id: string;
  name: string;
  tier: Tier;
  cast: CastId;
}

export interface Kart {
  id: string;
  name: string;
  tier: Tier;
  paint: KartPaint;
}

/** Whether the caller owns `item`: the starters always, the rest when the wallet lists them. */
export function isOwned(item: { id: string; tier: Tier }, owned: readonly string[]): boolean {
  return item.tier === 'starter' || owned.includes(item.id);
}

export const CHARACTERS: Character[] = [
  { id: 'chr_bolt', name: 'Zuri', tier: 'starter', cast: 'zuri' },
  { id: 'chr_nova', name: 'Otto', tier: 'starter', cast: 'otto' },
  { id: 'chr_pip', name: 'Skip', tier: 'starter', cast: 'skip' },
  { id: 'chr_rex', name: 'Noor', tier: 'starter', cast: 'noor' },
  { id: 'chr_ember', name: 'Max', tier: 'common', cast: 'max' },
  { id: 'chr_frost', name: 'Kai', tier: 'common', cast: 'kai' },
  { id: 'chr_luna', name: 'Jet', tier: 'common', cast: 'jet' },
  { id: 'chr_coral', name: 'Nan', tier: 'common', cast: 'nan' },
  { id: 'chr_dash', name: 'Hop', tier: 'common', cast: 'hop' },
  { id: 'chr_moss', name: 'Zip', tier: 'common', cast: 'zip' },
  { id: 'chr_blaze', name: 'Mai', tier: 'common', cast: 'mai' },
  { id: 'chr_tusk', name: 'Tock', tier: 'common', cast: 'tock' },
  { id: 'chr_ace', name: 'Bao', tier: 'rare', cast: 'bao' },
  { id: 'chr_mika', name: 'Tuft', tier: 'rare', cast: 'tuft' },
  { id: 'chr_orbit', name: 'Boom', tier: 'rare', cast: 'boom' },
  { id: 'chr_bones', name: 'Bones', tier: 'legendary', cast: 'bones' },
];

const paint = (shape: KartShape, body: string, trim: string, accent: string): KartPaint => ({ shape, body, trim, accent });

export const KARTS: Kart[] = [
  { id: 'krt_classic', name: 'Classic', tier: 'starter', paint: paint('classic', '#F03A3A', '#FFFFFF', '#FFC933') },
  { id: 'krt_rocket', name: 'Rocket', tier: 'starter', paint: paint('rocket', '#2F6FED', '#FFC933', '#FFFFFF') },
  { id: 'krt_tank', name: 'Tank', tier: 'starter', paint: paint('tank', '#3FA354', '#FFE08A', '#D5DDF2') },
  { id: 'krt_sunny', name: 'Sunny', tier: 'common', paint: paint('classic', '#FFCB2E', '#FFFFFF', '#FF7A3D') },
  { id: 'krt_mint', name: 'Mint', tier: 'common', paint: paint('classic', '#3FD6B0', '#FFFFFF', '#FF7FA8') },
  { id: 'krt_grape', name: 'Grape', tier: 'common', paint: paint('classic', '#8E55D9', '#FFD23F', '#FFFFFF') },
  { id: 'krt_comet', name: 'Comet', tier: 'common', paint: paint('rocket', '#F4F7FF', '#F03A3A', '#3FB4F2') },
  { id: 'krt_inferno', name: 'Inferno', tier: 'common', paint: paint('rocket', '#FF7A1F', '#4B2E63', '#FFD23F') },
  { id: 'krt_night', name: 'Night', tier: 'common', paint: paint('rocket', '#2A3F8C', '#4FE0F0', '#FFFFFF') },
  { id: 'krt_desert', name: 'Desert', tier: 'common', paint: paint('tank', '#DDB56C', '#8A5A3A', '#FFF1D6') },
  { id: 'krt_steel', name: 'Steel', tier: 'common', paint: paint('tank', '#9AA6C4', '#FF922B', '#FFFFFF') },
  { id: 'krt_bumble', name: 'Bumble', tier: 'rare', paint: paint('beetle', '#FFC933', '#3B2A55', '#FFFFFF') },
  { id: 'krt_hotrod', name: 'Hot Rod', tier: 'rare', paint: paint('hotrod', '#4B4270', '#FF7A1F', '#FFC933') },
  { id: 'krt_tubby', name: 'Tubby', tier: 'rare', paint: paint('tub', '#EAF4FF', '#7FD0FF', '#FFC933') },
  { id: 'krt_boneshaker', name: 'Boneshaker', tier: 'legendary', paint: paint('bones', '#FFF9E8', '#19C2B4', '#EE3B3B') },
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
