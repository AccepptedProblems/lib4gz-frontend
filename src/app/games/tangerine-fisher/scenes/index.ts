import { BootScene } from './boot';
import { HomeScene } from './home';
import { LobbyScene } from './lobby';
import { RankingScene } from './ranking';
import { RoundScene } from './round';
import { SheetScene } from './sheet';
import { SidewaysScene } from './sideways';

/** Every scene, Boot first and Sideways last (drawn over the rest). The host and the flow spec both build the game from this list. */
export const SCENES = [BootScene, HomeScene, LobbyScene, RoundScene, RankingScene, SidewaysScene];

/** The contact sheet alone, for `?sheet=1`: it needs no bridge and no server. */
export const SHEET_SCENES = [SheetScene];
