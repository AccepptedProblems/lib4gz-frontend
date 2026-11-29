import { BootScene } from './boot';
import { DebugScene } from './debug';
import { GarageScene } from './garage';
import { HomeScene } from './home';
import { HowToPlayScene } from './how-to-play';
import { LuckyDrawScene } from './lucky-draw';
import { PickScene } from './pick';
import { RaceScene } from './race';
import { ReadyScene } from './ready';
import { ResultScene } from './result';
import { ScopeScene } from './scope';

/** Every scene, Boot first. The host and the flow spec both build the game from this list. */
export const SCENES = [BootScene, HomeScene, HowToPlayScene, GarageScene, PickScene, LuckyDrawScene, ScopeScene, ReadyScene, RaceScene, ResultScene, DebugScene];
