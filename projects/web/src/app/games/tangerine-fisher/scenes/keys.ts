/** Scene keys. */
export const SCENE = {
  boot: 'Boot',
  home: 'Home',
  lobby: 'Lobby',
  round: 'Round',
  ranking: 'Ranking',
  sideways: 'Sideways',
  sheet: 'Sheet',
} as const;

/** The game registry's key for the contact sheet's screen number, 1 or 2. */
export const SHEET_KEY = 'fisherSheetScreen';

/** The game registry's key for `?demo=rounds`: Boot goes straight to the lobby of the scripted room. */
export const DEMO_KEY = 'fisherDemo';

/**
 * The game registry's key for what a player had typed for a net question when the round left with it unsent (Play
 * here moves the game to this tab through a new visit): the next round on the same room puts it back in the bar.
 */
export const DRAFT_KEY = 'fisherDraft';
