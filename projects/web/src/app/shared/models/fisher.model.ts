/** Tangerine Fisher: hand-kept copies of the backend's payloads (`fisher/` package). Times are milliseconds since 1970. */

export type FisherQuestionKind = 'choice' | 'fill';

/** One row of a teacher's quiz list, latest change first. */
export interface FisherQuizSummary {
  id: string;
  title: string;
  questionCount: number;
  updatedAt: number;
}

/** A question with its key: only a teacher of the course gets one. `options` has four strings for `choice`, none for `fill`. */
export interface FisherQuestion {
  id: string;
  kind: FisherQuestionKind;
  text: string;
  options: string[];
  /** Null for `fill`. */
  correctIndex: number | null;
  /** Empty for `choice`. */
  accepted: string[];
  seconds: number;
  orderIndex: number;
}

/** What a teacher sends to add or change a question; `seconds` is 20 when missing. */
export interface FisherQuestionDraft {
  kind: FisherQuestionKind;
  text: string;
  options: string[];
  correctIndex: number | null;
  accepted: string[];
  seconds?: number;
}

export interface FisherQuiz {
  id: string;
  courseId: string;
  title: string;
  /** In order. */
  questions: FisherQuestion[];
  createdAt: number;
  updatedAt: number;
}

/** A course's unfinished room. `liveUrl` is the full address of the live connection. */
export interface FisherRoom {
  id: string;
  quizId: string;
  quizTitle: string;
  hostId: string;
  hostName: string;
  state: 'LOBBY' | 'RUNNING';
  openedAt: number;
  liveUrl: string;
}

/** The answer of `rooms/open`: null when the course has no unfinished room. */
export interface FisherOpenRoom {
  room: FisherRoom | null;
}

/** One row of the course's finished games, newest first, at most 20. `players` is a count. */
export interface FisherFinishedGame {
  id: string;
  quizTitle: string;
  finishedAt: number;
  endedEarly: boolean;
  players: number;
}

export interface FisherRankingRow {
  /** The person's id. */
  id: string;
  name: string;
  look: string;
  points: number;
  place: number;
}

export interface FisherRanking {
  id: string;
  quizTitle: string;
  finishedAt: number;
  endedEarly: boolean;
  ranking: FisherRankingRow[];
}
