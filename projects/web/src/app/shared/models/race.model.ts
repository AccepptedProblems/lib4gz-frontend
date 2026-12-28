/** Lightning Kart look: a character id and a kart id from the picker's catalogue. */
export interface RaceAppearance {
  characterId: string;
  kartId: string;
}

/** How an item is filed: the seven `starter` ones everyone owns, the rest are drawn. */
export type RaceTier = 'starter' | 'common' | 'rare' | 'legendary';

/** The draws until each guarantee for one tab: N means the draw N from now is a Rare or better (a Legendary) at the latest. */
export interface RaceDrawsLeft {
  untilRare: number;
  untilLegendary: number;
}

/** The caller's Lightning Kart wallet in a course. */
export interface RaceWalletResponse {
  gold: number;
  /** The saved look, or null for the default look. */
  look: RaceAppearance | null;
  /** Every item id the caller owns, the seven starters included. */
  owned: string[];
  /** The draws left until each guarantee, per tab. */
  draws: { character: RaceDrawsLeft; kart: RaceDrawsLeft };
}

/** One Lucky Draw: `count` pulls on one tab. */
export interface RaceDrawRequest {
  kind: 'character' | 'kart';
  count: 1 | 10;
}

/** One pull: the item, its tier, whether it was new, and the gold it turned into when it was not (0 when new). */
export interface RaceDrawResult {
  itemId: string;
  tier: RaceTier;
  isNew: boolean;
  refund: number;
}

/** The pulls in the order drawn, the balance after the price and the refunds, and the guarantee counts of the drawn tab. */
export interface RaceDrawResponse extends RaceDrawsLeft {
  results: RaceDrawResult[];
  gold: number;
}

/** One question of the course's game bank as the page holds it. */
export interface RaceQuestionItem {
  id: string;
  moduleId: string;
  content: string;
  options: string[];
  correctIndex: number;
}

/** One question to add: two to four options, `correctIndex` into them. */
export interface NewGameQuestion {
  content: string;
  options: string[];
  correctIndex: number;
}

/** Adds 1 to 100 questions to one module. A bad question adds none of them. */
export interface AddGameQuestionsRequest {
  moduleId: string;
  questions: NewGameQuestion[];
}

/** Changes one question; it keeps its id. */
export interface UpdateGameQuestionRequest extends NewGameQuestion {
  moduleId: string;
}
export interface RaceQuestionResponse {
  id: string;
  courseId: string;
  moduleId: string;
  content: string;
  /** Empty unless the caller teaches the course. */
  options: string[];
  /** The right option. Null unless the caller teaches the course. */
  correctIndex: number | null;
  orderIndex: number;
  createdAt: number;
  updatedAt: number;
}

/** POST a race: the server deals it. */
export interface StartRaceRequest {
  /** Null for a race over the whole course. */
  moduleId: string | null;
  /** How many questions the race needs; the server may deal fewer. */
  questionCount: number;
}

/** One dealt question. No key. */
export interface DealtQuestion {
  /** The question number, from 0; the same as its position in the list. */
  seq: number;
  questionId: string;
  moduleId: string;
  content: string;
  /** One to four, in the order to show. */
  options: string[];
}

export interface StartRaceResponse {
  raceId: string;
  seed: number;
  questions: DealtQuestion[];
}

export interface RaceAnswerRequest {
  seq: number;
  /** The shown option pressed, from 0; null when the countdown ran out. */
  choice: number | null;
  /** The countdown's used time at the press, whole ms; absent on a timeout. */
  elapsedMs?: number;
}

export interface RaceAnswerResponse {
  seq: number;
  correct: boolean;
  correctCount: number;
  wrongCount: number;
}

export interface FinishRaceRequest {
  /** An integer. */
  finishMs: number;
}

/** The saved result, from the server's own counts. */
export interface RaceResultResponse {
  id: string;
  userId: string;
  courseId: string;
  moduleId: string | null;
  finishMs: number;
  correctCount: number;
  wrongCount: number;
  seed: number;
  createdAt: number;
  /**
   * One entry per question number: the right shown option, an index into that question's dealt
   * `options`, only for the first few questions the server judged wrong; null everywhere else.
   */
  answerKey: (number | null)[];
  /** The gold this race paid. */
  gold: number;
  /** True when the day's five paid races were already used. */
  goldLimitReached: boolean;
}

export interface LeaderboardRow {
  userId: string;
  username: string;
  name: string;
  /** The racer's look, or null when never chosen. */
  appearance: RaceAppearance | null;
  finishMs: number;
  correctCount: number;
  wrongCount: number;
  createdAt: number;
}

export interface LeaderboardResponse {
  /** Ten fastest people in the scope, best result each, fastest first. */
  rows: LeaderboardRow[];
  /** The caller's own best in the scope, or null when they have not finished a race there. */
  mine: LeaderboardRow | null;
}

/** Question counts of a course: all of them and one per module that has any. A module with none may be absent. */
export interface GameQuestionCounts {
  total: number;
  modules: { moduleId: string; count: number }[];
}
