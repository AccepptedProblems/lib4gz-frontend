import { RaceAppearance, RaceDrawResult } from '../../../shared/models';
import { DealtRace, DrawCount, DrawKind, RaceCalls, RaceQuestion, RaceScope } from '../bridge';
import { CHARACTERS, KARTS } from '../look/catalogue';
import { AnswerChecker } from '../scenes/answer-checker';

/** For specs only: the seven starters, what everyone owns. */
export const STARTERS = [...CHARACTERS, ...KARTS].filter(i => i.tier === 'starter').map(i => i.id);

/** For specs only: the draws left of a fresh tab, on both tabs. */
export const FRESH_DRAWS = { character: { untilRare: 10, untilLegendary: 90 }, kart: { untilRare: 10, untilLegendary: 90 } };

/** For specs only: the right option of every question `card` makes. */
export const RIGHT = 1;

/** For specs only: dealt question `seq`, three options, the right one 'b' (`RIGHT`). */
export function card(seq: number): RaceQuestion {
  return { seq, content: `Q${seq}?`, options: ['a', 'b', 'c'] };
}

/** For specs only: a race the server dealt, `n` questions of `card`. */
export function dealtRace(raceId: string, n: number): DealtRace {
  return { raceId, questions: Array.from({ length: n }, (_, seq) => card(seq)) };
}

/** For specs only: a checker that decides at once from `right(question)`, `RIGHT` unless a question says otherwise. */
export function keyChecker(right: (q: RaceQuestion) => number = () => RIGHT): AnswerChecker {
  return { check: (_raceId, question, choice) => Promise.resolve(choice === right(question) ? 'right' : 'wrong') };
}

export interface Deal {
  scope: RaceScope;
  questionCount: number;
  signal: AbortSignal;
  resolve(race: DealtRace): void;
  reject(reason: unknown): void;
}

export interface Answer {
  raceId: string;
  seq: number;
  choice: number | null;
  elapsedMs?: number;
  reply(verdict: 'right' | 'wrong'): void;
}

export interface LookSave {
  look: RaceAppearance;
  /** The host's success: the spec puts `look` on the bridge first, as the host does. */
  resolve(): void;
  reject(reason: unknown): void;
}

export interface DrawCall {
  kind: DrawKind;
  count: DrawCount;
  /** The host's success: the spec puts the reply's balance, owned ids and draws left on the bridge first, as the host does. */
  resolve(results: RaceDrawResult[]): void;
  reject(reason: unknown): void;
}

/**
 * For specs only: the host's calls by hand. Each waits in `deals`, `answers`, `saves` or `drawCalls` until
 * the spec settles it; with `autoDeal` a deal resolves at once with a race of the count asked for.
 */
export function fakeCalls(): RaceCalls & { deals: Deal[]; answers: Answer[]; saves: LookSave[]; drawCalls: DrawCall[]; autoDeal: boolean } {
  const deals: Deal[] = [];
  const answers: Answer[] = [];
  const saves: LookSave[] = [];
  const drawCalls: DrawCall[] = [];
  const calls = {
    deals,
    answers,
    saves,
    drawCalls,
    autoDeal: false,
    deal: (scope: RaceScope, questionCount: number, signal: AbortSignal) => new Promise<DealtRace>((resolve, reject) => {
      deals.push({ scope, questionCount, signal, resolve, reject });
      if (calls.autoDeal) resolve(dealtRace(`rce_${deals.length}`, questionCount));
    }),
    answer: (raceId: string, seq: number, choice: number | null, elapsedMs?: number) => new Promise<'right' | 'wrong'>(reply => {
      answers.push({ raceId, seq, choice, elapsedMs, reply });
    }),
    saveLook: (look: RaceAppearance) => new Promise<void>((resolve, reject) => {
      saves.push({ look, resolve, reject });
    }),
    draw: (kind: DrawKind, count: DrawCount) => new Promise<RaceDrawResult[]>((resolve, reject) => {
      drawCalls.push({ kind, count, resolve, reject });
    }),
  };
  return calls;
}
