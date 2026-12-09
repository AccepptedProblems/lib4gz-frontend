import Phaser from 'phaser';
import { FisherFinishedGame, FisherQuizSummary, FisherRanking, FisherRoom } from '../../shared/models';
import { TokenResult } from './engine/connection';

/**
 * The one seam between Angular and the game. The host owns a Bridge, puts data on it, listens
 * for intents and answers its calls; scenes read `data`, listen for `dataChanged`, fire
 * intents and make calls. Nothing here imports Angular or a service, and nothing in a scene
 * reaches past this file.
 */

/** What a column of Home shows about the page it holds. The host owns the cursors; the scene sees only this. */
export interface ColumnPage {
  /** 1-based number of the shown page. */
  page: number;
  /** A next page exists. A previous one exists when `page` is above 1. */
  hasNext: boolean;
  /** A read for this column is out: the scene turns its Previous and Next off. */
  busy: boolean;
  /** The last page press found no page (a failed read); the page shown is unchanged. */
  failed: boolean;
}

/** A column that has read nothing yet, or has one page. */
export const ONE_PAGE: ColumnPage = { page: 1, hasNext: false, busy: false, failed: false };

/** What Home's finished games list shows about the rows the host holds. The host owns the cursor; the scene sees only this. */
export interface FinishedList {
  /** More games exist than the rows held. */
  hasMore: boolean;
  /** A read for more rows is out. */
  busy: boolean;
  /** The last read for more rows failed; the rows held are unchanged. */
  failed: boolean;
  /** Counts the times the rows were replaced (a load, a return to Home): the scene goes back to the top when it changes. */
  epoch: number;
}

/** A list that has read nothing yet. */
export const NO_MORE: FinishedList = { hasMore: false, busy: false, failed: false, epoch: 0 };

/** Which way a page press goes. */
export type PageMove = 'next' | 'previous';

export interface GameData {
  /** True until the first load has answered. Boot shows "Loading…" while it is. */
  loading: boolean;
  /** The first load failed; the text is for people. Boot shows it with Retry. */
  error: string | null;
  user: { id: string; name: string };
  /** True when the person teaches this course. */
  teaches: boolean;
  /** The shown page of a teacher's quizzes, latest change first; empty for a student. */
  quizzes: FisherQuizSummary[];
  quizzesPage: ColumnPage;
  /** Every finished game read so far, newest first, in the order read; empty for a student. */
  finished: FisherFinishedGame[];
  finishedList: FinishedList;
  /** The course's unfinished room, or null. The host keeps it fresh while none shows. */
  room: FisherRoom | null;
}

export interface Intents {
  /** A teacher chose Edit quizzes; the host leaves the game for the manage page. */
  editQuizzes: () => void;
  retry: () => void;
  /** Home asks for the course's room again; the host reads it once and writes `data.room`, a room or null. A failed ask is ignored. */
  refreshRoom: () => void;
  /** Home is shown again (after a game, a ranking, the lobby): a teacher's host reads the first page of the quizzes and the first batch of finished games and writes them. A failed ask is ignored. */
  refreshHome: () => void;
  /** Home's quizzes column asks for the next or the previous page; the host reads it and writes `data.quizzes` and `data.quizzesPage`. Ignored while a read for that column is out. */
  quizPage: (move: PageMove) => void;
  /** Home's finished games list came near its end: the host reads the next batch and appends it to `data.finished`. Ignored while a read is out or when `finishedList.hasMore` is false. */
  finishedMore: () => void;
  /** The live connection found the person signed out; the host goes to the sign-in page. */
  signIn: () => void;
}

/** What scenes ask the host for and wait on. Each promise settles: the host owns the time limits. */
export interface FisherCalls {
  /** Opens a room on a quiz. Resolves with the room once `data.room` holds it; rejects with a text for people. */
  openRoom(quizId: string): Promise<FisherRoom>;
  /** Closes a room. Resolves once `data.room` is null; rejects with a text for people. */
  closeRoom(roomId: string): Promise<void>;
  /** A finished game's saved ranking, for a teacher of the course; rejects with a text for people. */
  ranking(roomId: string): Promise<FisherRanking>;
  /**
   * A token for the live connection's `auth` (the engine's `TokenSource`): the stored one while it has more than
   * `NET.renewWithinMs` left, else renewed first; renewed whatever is left when `force`. Never rejects.
   */
  liveToken(force: boolean): Promise<TokenResult>;
}

export const DATA_CHANGED = 'dataChanged';

/** The key the host stores the bridge under in the game registry. */
export const BRIDGE_KEY = 'bridge';

export class Bridge {
  private readonly emitter = new Phaser.Events.EventEmitter();

  constructor(public data: GameData, readonly calls: FisherCalls) {}

  /** Host side: replace part of the data and tell every listening scene. */
  set(patch: Partial<GameData>): void {
    this.data = { ...this.data, ...patch };
    this.emitter.emit(DATA_CHANGED, this.data);
  }

  /** Scene side: fired after every `set`. Unsubscribe on scene shutdown. */
  onDataChanged(handler: (data: GameData) => void): () => void {
    this.emitter.on(DATA_CHANGED, handler);
    return () => this.emitter.off(DATA_CHANGED, handler);
  }

  /** Scene side. */
  intent<K extends keyof Intents>(name: K, ...args: Parameters<Intents[K]>): void {
    this.emitter.emit(name, ...args);
  }

  /** Host side. */
  onIntent<K extends keyof Intents>(name: K, handler: Intents[K]): () => void {
    this.emitter.on(name, handler);
    return () => this.emitter.off(name, handler);
  }

  destroy(): void {
    this.emitter.removeAllListeners();
  }
}

/** Reads the bridge a scene was given through the registry. */
export function bridgeOf(scene: Phaser.Scene): Bridge {
  return scene.registry.get(BRIDGE_KEY) as Bridge;
}
