import { FisherFinishedGame, FisherQuizSummary, FisherRanking, FisherRoom } from '../../../shared/models';
import { Bridge, FisherCalls, GameData, NO_MORE, ONE_PAGE } from '../bridge';

/** For specs only: the signed-in person. */
export const ME = { id: 'usr_me', name: 'Me' };

export function quiz(n: number, questionCount = 3): FisherQuizSummary {
  return { id: `fqz_${n}`, title: `Quiz ${n}`, questionCount, updatedAt: 1_700_000_000_000 + n };
}

export function finishedGame(n: number, endedEarly = false): FisherFinishedGame {
  return { id: `fgm_${n}`, quizTitle: `Finished ${n}`, finishedAt: 1_700_000_000_000 + n * 86_400_000, endedEarly, players: n };
}

export function room(hostId = ME.id, state: FisherRoom['state'] = 'LOBBY'): FisherRoom {
  return { id: 'fgm_open', quizId: 'fqz_1', quizTitle: 'Quiz 1', hostId, hostName: 'Teacher', state, openedAt: 1_700_000_000_000, liveUrl: 'ws://live/api/v1/live' };
}

export interface OpenCall {
  quizId: string;
  resolve(room: FisherRoom): void;
  reject(text: string): void;
}

export interface CloseCall {
  roomId: string;
  resolve(): void;
  reject(text: string): void;
}

export interface RankingCall {
  roomId: string;
  resolve(ranking: FisherRanking): void;
  reject(text: string): void;
}

/** For specs only: the host's calls by hand. Each waits in `opens`, `closes` or `rankings` until the spec settles it. */
export function fakeCalls(): FisherCalls & { opens: OpenCall[]; closes: CloseCall[]; rankings: RankingCall[] } {
  const opens: OpenCall[] = [];
  const closes: CloseCall[] = [];
  const rankings: RankingCall[] = [];
  return {
    opens,
    closes,
    rankings,
    ranking: roomId => new Promise<FisherRanking>((resolve, reject) => { rankings.push({ roomId, resolve, reject }); }),
    openRoom: quizId => new Promise<FisherRoom>((resolve, reject) => { opens.push({ quizId, resolve, reject }); }),
    closeRoom: roomId => new Promise<void>((resolve, reject) => { closes.push({ roomId, resolve, reject }); }),
    liveToken: () => Promise.resolve({ kind: 'token', token: 'tok' }),
  };
}

/** For specs only: a loaded bridge over `calls`; a teacher unless `data` says otherwise. */
export function fakeBridge(calls: FisherCalls, data: Partial<GameData> = {}): Bridge {
  return new Bridge({ loading: false, error: null, user: ME, teaches: true, quizzes: [], quizzesPage: ONE_PAGE, finished: [], finishedList: NO_MORE, room: null, ...data }, calls);
}
