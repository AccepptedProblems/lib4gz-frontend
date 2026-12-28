import { BootScene } from './boot';
import { DebugScene } from './debug';
import { GarageScene } from './garage';
import { HomeScene } from './home';
import { HowToPlayScene } from './how-to-play';
import { LuckyDrawScene } from './lucky-draw';
import { RaceScene } from './race';
import { ReadyScene } from './ready';
import { ResultScene } from './result';

/** Every scene, Boot first. The host and the flow spec both build the game from this list. */
export const SCENES = [BootScene, HomeScene, HowToPlayScene, GarageScene, LuckyDrawScene, ReadyScene, RaceScene, ResultScene, DebugScene];
