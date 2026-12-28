import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services';
import { RaceDrawResult, RaceResultResponse } from '../../shared/models';
import { CourseLayoutComponent } from '../../components/course/course-layout/course-layout.component';
import { DEFAULT_APPEARANCE } from './look/catalogue';
import { Bridge, DealtRace, FinishedRace, RaceScope } from './bridge';
import { C } from './engine/constants';
import { LightningKartComponent } from './lightning-kart.component';
import { FRESH_DRAWS, STARTERS } from './testing/fake-calls';

const GAME = `${environment.apiUrl}/v1/courses/crs_1/games/lightning-kart`;
const RACES = `${GAME}/races`;
const BOARD = `${GAME}/leaderboard`;
const WALLET = `${GAME}/wallet`;
const LOOK = `${GAME}/look`;
const COUNTS = `${environment.apiUrl}/v1/courses/crs_1/game-questions/counts`;
const NO_COUNTS = { total: 0, modules: [] };
const DEAL_FAILED = 'The race could not start. Check your connection and press START again.';
const RACE: FinishedRace = { scope: 'mod_a', raceId: 'rce_1', finishMs: 183456 };
const RESULT: RaceResultResponse = {
  id: 'rrs_1', userId: 'usr_me', courseId: 'crs_1', moduleId: 'mod_a', finishMs: 183456, correctCount: 10, wrongCount: 4, seed: 7, createdAt: 0,
  // As the server sends it: an entry only at the first four wrong numbers, null elsewhere.
  answerKey: [null, 2, null, null, 0, 1, null, 3, null, null, null, null, null, null],
  gold: 85, goldLimitReached: false,
};

/** The host's calls, reached as the bridge reaches them, without the game. */
interface Host {
  bridge: Bridge;
  deal(scope: RaceScope, questionCount: number, signal: AbortSignal): Promise<DealtRace>;
  answer(raceId: string, seq: number, choice: number | null, elapsedMs?: number): Promise<'right' | 'wrong'>;
  saveResult(race: FinishedRace): void;
  loadLeaderboard(scope: RaceScope): void;
  load(): void;
  addQuestions(scope: RaceScope): void;
  saveLook(look: { characterId: string; kartId: string }): Promise<void>;
  draw(kind: 'character' | 'kart', count: 1 | 10): Promise<RaceDrawResult[]>;
}

/** A wallet reply: the starters owned and a fresh tab's draws unless told otherwise. */
const walletBody = (gold: number, look: { characterId: string; kartId: string } | null, extra: object = {}): object =>
  ({ gold, look, owned: STARTERS, draws: FRESH_DRAWS, ...extra });

const SAVE_FAILED = 'Could not save your time.';
const LOOK_FAILED = 'Could not save your look. Please try again.';

/** Lets settled promises run their callbacks. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/** The host's calls to the server, with no game created: its view is never initialised. */
describe('LightningKartComponent calls', () => {
  let host: Host;
  let fixture: ComponentFixture<LightningKartComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: CourseLayoutComponent, useValue: { courseId: () => 'crs_1', modulesWithLessons: () => [], isTeacher: () => true } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate').and.resolveTo(true) } },
        { provide: AuthService, useValue: { currentUser: () => null } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
    });
    fixture = TestBed.createComponent(LightningKartComponent);
    host = fixture.componentInstance as unknown as Host;
    host.bridge = new Bridge({
      loading: false, error: null, counts: { total: 0, modules: [] }, modules: [], user: { id: 'usr_me', name: 'Me' }, teaches: false,
      look: { characterId: 'chr_bolt', kartId: 'krt_classic' }, balance: 0, owned: [], draws: FRESH_DRAWS,
      leaderboard: null, leaderboardError: null, save: null, debug: null, track: null,
    }, {} as never);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('deals with the server\'s own text on a 403 and a fixed line on a 500', async () => {
    const forbidden = host.deal('mod_a', 24, new AbortController().signal);
    const req = http.expectOne(RACES);
    expect(req.request.body).toEqual({ moduleId: 'mod_a', questionCount: 24 });
    req.flush({ errors: [{ reason: 'You need an active enrollment in this course to race' }] }, { status: 403, statusText: 'Forbidden' });
    await expectAsync(forbidden).toBeRejectedWith('You need an active enrollment in this course to race');

    const broken = host.deal('course', 24, new AbortController().signal);
    const whole = http.expectOne(RACES);
    expect(whole.request.body).toEqual({ moduleId: null, questionCount: 24 });
    whole.flush('java.lang.NullPointerException', { status: 500, statusText: 'Server Error' });
    await expectAsync(broken).toBeRejectedWith(DEAL_FAILED);
  });

  it('gives up on the deal at its time limit, and cancels it on the signal', fakeAsync(() => {
    let reason: unknown;
    host.deal('course', 24, new AbortController().signal).catch(r => { reason = r; });
    const slow = http.expectOne(RACES);
    tick(C.net.dealMs - 1);
    flushMicrotasks();
    expect(reason).toBeUndefined();
    tick(1);
    flushMicrotasks();
    expect(slow.cancelled).toBeTrue();
    expect(reason).toBe(DEAL_FAILED);

    const controller = new AbortController();
    host.deal('course', 24, controller.signal).catch(() => undefined);
    const left = http.expectOne(RACES);
    controller.abort();
    flushMicrotasks();
    expect(left.cancelled).toBeTrue();
  }));

  it('answers for its own question, and rejects a 409 and a reply for another question', async () => {
    const right = host.answer('rce_1', 2, 1);
    const req = http.expectOne(`${RACES}/rce_1/answers`);
    expect(req.request.body).toEqual({ seq: 2, choice: 1 });
    req.flush({ seq: 2, correct: true, correctCount: 1, wrongCount: 0 });
    await expectAsync(right).toBeResolvedTo('right');

    // A press sends its elapsed time; a timeout sends none.
    const timed = host.answer('rce_1', 4, 0, 4321);
    const timedReq = http.expectOne(`${RACES}/rce_1/answers`);
    expect(timedReq.request.body).toEqual({ seq: 4, choice: 0, elapsedMs: 4321 });
    timedReq.flush({ seq: 4, correct: true, correctCount: 2, wrongCount: 0 });
    await timed;

    const refused = host.answer('rce_1', 1, null);
    const timeoutReq = http.expectOne(`${RACES}/rce_1/answers`);
    expect(timeoutReq.request.body).toEqual({ seq: 1, choice: null });
    timeoutReq
      .flush({ errors: [{ reason: 'That question has already been answered or skipped.' }] }, { status: 409, statusText: 'Conflict' });
    await expectAsync(refused).toBeRejected();

    const other = host.answer('rce_1', 3, 0);
    http.expectOne(`${RACES}/rce_1/answers`).flush({ seq: 2, correct: true, correctCount: 1, wrongCount: 0 });
    await expectAsync(other).toBeRejected();
  });

  /** The player chose `scope`: its board is asked for and answered. */
  function chooseScope(scope: RaceScope): void {
    host.loadLeaderboard(scope);
    http.expectOne(r => r.url === BOARD).flush({ rows: [], mine: null });
  }

  it('holds the finish until the answer still out settles, then reports the save and reloads the board', async () => {
    chooseScope('mod_a');
    const answer = host.answer('rce_1', 5, 0);
    const out = http.expectOne(`${RACES}/rce_1/answers`);
    host.saveResult(RACE);
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saving' });
    await settle();
    http.expectNone(`${RACES}/rce_1/finish`);

    out.flush({ seq: 5, correct: false, correctCount: 3, wrongCount: 2 });
    await answer;
    await settle();
    const finish = http.expectOne(`${RACES}/rce_1/finish`);
    expect(finish.request.body).toEqual({ finishMs: 183456 });
    finish.flush(RESULT, { status: 201, statusText: 'Created' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saved', result: RESULT });
    http.expectOne(WALLET).flush(walletBody(340, { characterId: 'chr_rex', kartId: 'krt_tank' }));
    expect(host.bridge.data.balance).withContext('the balance reloaded after the finish').toBe(340);
    expect(host.bridge.data.look).withContext('the look reloaded with it').toEqual({ characterId: 'chr_rex', kartId: 'krt_tank' });
    const board = http.expectOne(r => r.url === BOARD);
    expect(board.request.params.get('moduleId')).toBe('mod_a');
    expect(host.bridge.data.leaderboard).withContext('the board kept while it reloads').toEqual({ rows: [], mine: null });
    board.flush({ rows: [], mine: null });
  });

  it('reports a failed save in the server\'s words, and takes a 409 on the retry as saved', async () => {
    chooseScope('mod_a');
    host.saveResult(RACE);
    await settle();
    http.expectOne(`${RACES}/rce_1/finish`)
      .flush({ errors: [{ reason: 'That finish time is faster than your right answers allow.' }] }, { status: 400, statusText: 'Bad Request' });
    // A refusal: the same finish would be refused again, so no Retry.
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'failed', error: 'That finish time is faster than your right answers allow.', retry: false });
    http.expectNone(r => r.url === BOARD);

    host.saveResult(RACE);
    await settle();
    http.expectOne(`${RACES}/rce_1/finish`).flush({ errors: [{ reason: 'This race is already finished.' }] }, { status: 409, statusText: 'Conflict' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saved', result: null });
    http.expectOne(WALLET).flush(walletBody(10, null)); // a save with no result reloads the wallet too
    http.expectOne(r => r.url === BOARD).flush({ rows: [], mine: null });
  });

  it('gives up on the finish at its time limit as a failed save, which Retry can send again', fakeAsync(() => {
    chooseScope('mod_a');
    host.saveResult(RACE);
    flushMicrotasks();
    const hung = http.expectOne(`${RACES}/rce_1/finish`);
    tick(C.net.finishMs - 1);
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saving' });
    tick(1);
    expect(hung.cancelled).toBeTrue();
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'failed', error: SAVE_FAILED, retry: true });

    host.saveResult(RACE); // Retry: the lost first one had saved it
    flushMicrotasks();
    http.expectOne(`${RACES}/rce_1/finish`).flush({ errors: [{ reason: 'This race is already finished.' }] }, { status: 409, statusText: 'Conflict' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saved', result: null });
    http.expectOne(WALLET).flush(walletBody(10, null)); // a save with no result reloads the wallet too
    http.expectOne(r => r.url === BOARD).flush({ rows: [], mine: null });
  }));

  it('reloads the board after a save only while the finished race\'s scope is still the one chosen', async () => {
    chooseScope('mod_a');
    host.saveResult(RACE);
    await settle();
    const finish = http.expectOne(`${RACES}/rce_1/finish`);
    chooseScope('mod_b'); // the player moved on before the save landed
    finish.flush(RESULT, { status: 201, statusText: 'Created' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saved', result: RESULT });
    http.expectOne(WALLET).flush(walletBody(10, null));
    http.expectNone(r => r.url === BOARD);
  });

  it('offers Retry after a server fault', async () => {
    host.saveResult(RACE);
    await settle();
    http.expectOne(`${RACES}/rce_1/finish`).flush('boom', { status: 503, statusText: 'Unavailable' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'failed', error: SAVE_FAILED, retry: true });
  });

  it('sends a finish still held for an answer at once when the page goes, and the leaving does not cancel it', () => {
    host.answer('rce_1', 5, 0).catch(() => undefined);
    const out = http.expectOne(`${RACES}/rce_1/answers`);
    host.saveResult(RACE);
    http.expectNone(`${RACES}/rce_1/finish`);
    fixture.destroy();
    const finish = http.expectOne(`${RACES}/rce_1/finish`);
    expect(finish.request.body).toEqual({ finishMs: 183456 });
    expect(finish.cancelled).toBeFalse();
    out.flush({ seq: 5, correct: true, correctCount: 1, wrongCount: 0 });
    finish.flush(RESULT, { status: 201, statusText: 'Created' });
    http.expectNone(`${RACES}/rce_1/finish`); // and only once
  });

  it('gives up on an answer at its time limit', fakeAsync(() => {
    let failed = false;
    host.answer('rce_1', 0, 1).catch(() => { failed = true; });
    const slow = http.expectOne(`${RACES}/rce_1/answers`);
    tick(C.net.answerMs - 1);
    flushMicrotasks();
    expect(failed).toBeFalse();
    tick(1);
    flushMicrotasks();
    expect([failed, slow.cancelled]).toEqual([true, true]);
  }));

  it('drops the save reply of a race finished before the last one', async () => {
    host.saveResult(RACE);
    await settle();
    const first = http.expectOne(`${RACES}/rce_1/finish`);
    host.saveResult({ ...RACE, raceId: 'rce_2' });
    await settle();
    const second = http.expectOne(`${RACES}/rce_2/finish`);
    first.flush(RESULT, { status: 201, statusText: 'Created' });
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_2', state: 'saving' });
    second.flush({ ...RESULT, id: 'rrs_2' }, { status: 201, statusText: 'Created' });
    http.match(WALLET).forEach(r => r.flush(walletBody(10, null)));
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_2', state: 'saved', result: { ...RESULT, id: 'rrs_2' } });
  });

  it('loads the question counts and the wallet together: the game opens only when both answer, a null look is the default look', () => {
    host.bridge.set({ loading: true });
    host.load();
    const counts = http.expectOne(COUNTS);
    const wallet = http.expectOne(WALLET);
    counts.flush(NO_COUNTS);
    expect(host.bridge.data.loading).withContext('the wallet is still out').toBeTrue();
    wallet.flush(walletBody(85, null));
    expect(host.bridge.data.loading).toBeFalse();
    expect(host.bridge.data.balance).toBe(85);
    expect(host.bridge.data.look).toEqual(DEFAULT_APPEARANCE);

    host.load();
    http.expectOne(COUNTS).flush(NO_COUNTS);
    http.expectOne(WALLET).flush(walletBody(90, { characterId: 'chr_rex', kartId: 'krt_tank' }));
    expect(host.bridge.data.look).toEqual({ characterId: 'chr_rex', kartId: 'krt_tank' });
  });

  it('puts the counts on the bridge, not the questions', () => {
    host.load();
    http.expectOne(COUNTS).flush({ total: 7, modules: [{ moduleId: 'mod_a', count: 7 }] });
    http.expectOne(WALLET).flush(walletBody(0, null));
    expect(host.bridge.data.counts).toEqual({ total: 7, modules: [{ moduleId: 'mod_a', count: 7 }] });
  });

  it('tells the game whether the person teaches the course when the data loads', () => {
    host.load();
    http.expectOne(COUNTS).flush(NO_COUNTS);
    http.expectOne(WALLET).flush(walletBody(0, null));
    expect(host.bridge.data.teaches).toBeTrue();
  });

  it('leaves the game for the bank on the module a teacher chose, and on the whole course for the course row', () => {
    const navigate = TestBed.inject(Router).navigate as jasmine.Spy;
    host.addQuestions('mod_a');
    expect(navigate).toHaveBeenCalledWith(['/course', 'crs_1', 'manage', 'game-questions'], { queryParams: { module: 'mod_a' } });
    host.addQuestions('course');
    expect(navigate.calls.mostRecent().args).toEqual([['/course', 'crs_1', 'manage', 'game-questions'], {}]);
  });

  it('shows the error of either first call, the server\'s text for a refusal', () => {
    host.load();
    http.expectOne(COUNTS).flush(NO_COUNTS);
    http.expectOne(WALLET).flush({ errors: [{ reason: 'You need an active enrollment in this course to race' }] }, { status: 403, statusText: 'Forbidden' });
    expect(host.bridge.data.loading).toBeFalse();
    expect(host.bridge.data.error).toBe('You need an active enrollment in this course to race');

    host.load(); // Retry
    expect(host.bridge.data.error).toBeNull();
    const wallet = http.expectOne(WALLET);
    http.expectOne(COUNTS).flush('boom', { status: 500, statusText: 'Server Error' });
    expect(wallet.cancelled).withContext('the wallet call stops with the failed one').toBeTrue();
    expect(host.bridge.data.error).toBe('Could not load the game.');
  });

  it('keeps the screen when the wallet reload after a finish fails', async () => {
    host.bridge.set({ balance: 50 });
    host.saveResult(RACE);
    await settle();
    http.expectOne(`${RACES}/rce_1/finish`).flush(RESULT, { status: 201, statusText: 'Created' });
    http.expectOne(WALLET).flush('boom', { status: 500, statusText: 'Server Error' });
    expect(host.bridge.data.balance).toBe(50);
    expect(host.bridge.data.save).toEqual({ raceId: 'rce_1', state: 'saved', result: RESULT });
  });

  it('saves a look with a PUT, puts the reply on the bridge before it resolves, and a wallet that began earlier does not undo it', async () => {
    host.bridge.set({ balance: 50 });
    host.load();
    const counts = http.expectOne(COUNTS);
    const old = http.expectOne(WALLET);

    const look = { characterId: 'chr_rex', kartId: 'krt_tank' };
    const saved = host.saveLook(look);
    const req = http.expectOne(LOOK);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(look);
    req.flush(look);
    await saved;
    expect(host.bridge.data.look).toEqual(look);

    counts.flush(NO_COUNTS);
    old.flush(walletBody(60, null)); // read before the save
    expect(host.bridge.data.balance).toBe(60);
    expect(host.bridge.data.look).toEqual(look);
  });

  it('rejects a failed look save with the server\'s text for a 403 and a fixed line for a 500', async () => {
    const refused = host.saveLook({ characterId: 'chr_rex', kartId: 'krt_tank' });
    http.expectOne(LOOK).flush({ errors: [{ reason: 'You need an active enrollment in this course to race' }] }, { status: 403, statusText: 'Forbidden' });
    await expectAsync(refused).toBeRejectedWith('You need an active enrollment in this course to race');
    http.expectOne(WALLET).flush(walletBody(0, null)); // a failed save reloads the wallet once

    const broken = host.saveLook({ characterId: 'chr_rex', kartId: 'krt_tank' });
    http.expectOne(LOOK).flush('java.lang.NullPointerException', { status: 500, statusText: 'Server Error' });
    await expectAsync(broken).toBeRejectedWith(LOOK_FAILED);
    http.expectOne(WALLET).flush(walletBody(0, { characterId: 'chr_bolt', kartId: 'krt_classic' }));
    expect(host.bridge.data.look).withContext('nothing changed').toEqual({ characterId: 'chr_bolt', kartId: 'krt_classic' });
  });

  it('gives up on the look save at its time limit', fakeAsync(() => {
    let reason: unknown;
    host.saveLook({ characterId: 'chr_rex', kartId: 'krt_tank' }).catch(r => { reason = r; });
    const slow = http.expectOne(LOOK);
    tick(C.net.lookMs - 1);
    flushMicrotasks();
    expect(reason).toBeUndefined();
    tick(1);
    flushMicrotasks();
    expect([slow.cancelled, reason]).toEqual([true, LOOK_FAILED]);
    // the server kept the look the lost reply carried: the wallet read after the failure shows it
    http.expectOne(WALLET).flush(walletBody(0, { characterId: 'chr_rex', kartId: 'krt_tank' }));
    expect(host.bridge.data.look).toEqual({ characterId: 'chr_rex', kartId: 'krt_tank' });
  }));

  it('does not let a wallet read after a finish, begun before a look save, undo that save', async () => {
    host.saveResult(RACE);
    await settle();
    http.expectOne(`${RACES}/rce_1/finish`).flush(RESULT, { status: 201, statusText: 'Created' });
    const old = http.expectOne(WALLET);

    const look = { characterId: 'chr_rex', kartId: 'krt_tank' };
    const saved = host.saveLook(look);
    http.expectOne(LOOK).flush(look);
    await saved;

    old.flush(walletBody(77, null));
    expect(host.bridge.data.balance).toBe(77);
    expect(host.bridge.data.look).toEqual(look);
  });
  const DRAWS = `${GAME}/draws`;
  const DRAW_LOST = 'No answer came back, so the draw may have gone through. Check your gold and items.';
  const reply = { results: [{ itemId: 'chr_ace', tier: 'rare', isNew: true, refund: 0 }, { itemId: 'chr_ember', tier: 'common', isNew: false, refund: 10 }], gold: 790, untilRare: 10, untilLegendary: 88 };

  it('sends a draw once, and puts the balance, the new ids and that tab\'s draws left on the bridge before it resolves', async () => {
    host.bridge.set({ balance: 1000, owned: ['chr_bolt', 'chr_ember'] });
    const drawn = host.draw('character', 10);
    const req = http.expectOne(DRAWS);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ kind: 'character', count: 10 });
    req.flush(reply);
    const results = await drawn;
    expect(results).toEqual(reply.results as RaceDrawResult[]);
    expect(host.bridge.data.balance).toBe(790);
    expect(host.bridge.data.owned).toEqual(['chr_bolt', 'chr_ember', 'chr_ace']); // the repeat is not added twice
    expect(host.bridge.data.draws).toEqual({ character: { untilRare: 10, untilLegendary: 88 }, kart: FRESH_DRAWS.kart });
    http.expectNone(DRAWS); // nothing sent again
  });

  it('says the server\'s text for a refused draw, only after the wallet reload that follows it has landed', async () => {
    host.bridge.set({ balance: 90 });
    let reason: unknown;
    const refused = host.draw('kart', 1);
    refused.catch(r => { reason = r; });
    http.expectOne(DRAWS).flush({ errors: [{ reason: 'You need 100 gold for this draw and have 40.' }] }, { status: 400, statusText: 'Bad Request' });
    await settle();
    const wallet = http.expectOne(WALLET);
    expect(reason).withContext('the scene stays locked while the reload is out').toBeUndefined();
    wallet.flush(walletBody(40, null));
    await expectAsync(refused).toBeRejectedWith('You need 100 gold for this draw and have 40.');
    expect(host.bridge.data.balance).toBe(40);
    http.expectNone(DRAWS);
  });

  it('gives up on a draw only after as long as a deal takes, never sends it again, and keeps the draw locked until the wallet reload has landed', fakeAsync(() => {
    expect(C.net.drawMs).toBe(C.net.dealMs);
    host.bridge.set({ balance: 1000, owned: STARTERS });
    let reason: unknown;
    host.draw('character', 1).catch(r => { reason = r; });
    const slow = http.expectOne(DRAWS);
    tick(C.net.drawMs - 1);
    flushMicrotasks();
    expect(reason).toBeUndefined();
    tick(1);
    flushMicrotasks();
    expect(slow.cancelled).toBeTrue();
    // the draw is not over until the wallet read after it is: the scene unlocks on this rejection
    flushMicrotasks();
    const wallet = http.expectOne(WALLET);
    tick(1000);
    flushMicrotasks();
    expect(reason).withContext('still locked while the wallet is out').toBeUndefined();
    // the server kept the draw the lost reply carried: the wallet shows what it holds
    wallet.flush(walletBody(900, null, { owned: [...STARTERS, 'chr_ace'] }));
    flushMicrotasks();
    expect(reason).toBe(DRAW_LOST);
    expect(host.bridge.data.balance).toBe(900);
    expect(host.bridge.data.owned).toContain('chr_ace');
    http.expectNone(DRAWS);
  }));

  it('unlocks a failed draw when its wallet reload fails or times out too', fakeAsync(() => {
    let reasons: unknown[] = [];
    host.draw('character', 1).catch(r => reasons.push(r));
    http.expectOne(DRAWS).flush('boom', { status: 500, statusText: 'Server Error' });
    flushMicrotasks();
    http.expectOne(WALLET).flush('boom', { status: 500, statusText: 'Server Error' });
    flushMicrotasks();
    expect(reasons).toEqual([DRAW_LOST]);
    reasons = [];
    host.draw('character', 1).catch(r => reasons.push(r));
    http.expectOne(DRAWS).flush('boom', { status: 500, statusText: 'Server Error' });
    flushMicrotasks();
    const slow = http.expectOne(WALLET);
    tick(C.net.walletMs - 1);
    flushMicrotasks();
    expect(reasons).toEqual([]);
    tick(1);
    flushMicrotasks();
    expect([slow.cancelled, reasons]).toEqual([true, [DRAW_LOST]]);
  }));

  it('says it may have gone through after a server fault too', async () => {
    const broken = host.draw('character', 1);
    http.expectOne(DRAWS).flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
    http.expectOne(WALLET).flush(walletBody(100, null));
    await expectAsync(broken).toBeRejectedWith(DRAW_LOST);
  });

  it('reads the wallet once more after a draw when a wallet read began while it was out, which may have landed before the draw', async () => {
    host.bridge.set({ balance: 1000, owned: STARTERS });
    const drawn = host.draw('character', 10);
    const req = http.expectOne(DRAWS);
    host.load(); // a finish saved meanwhile, say: this read is served after the draw on the server
    const counts = http.expectOne(COUNTS);
    const early = http.expectOne(WALLET);
    counts.flush(NO_COUNTS);
    early.flush(walletBody(790, null, { owned: [...STARTERS, 'chr_ace'] }));
    req.flush({ ...reply, gold: 1000 }); // the draw's reply, older than that wallet, lands last
    await drawn;
    expect(host.bridge.data.balance).withContext('the draw reply put its own').toBe(1000);
    http.expectOne(WALLET).flush(walletBody(790, null, { owned: [...STARTERS, 'chr_ace'] }));
    expect(host.bridge.data.balance).toBe(790);
    expect(host.bridge.data.owned).toContain('chr_ace');
  });

  it('does not read the wallet again after a draw when none began meanwhile', async () => {
    const drawn = host.draw('character', 1);
    http.expectOne(DRAWS).flush(reply);
    await drawn;
    http.expectNone(WALLET);
  });

  it('does not let a wallet read begun before a draw put the old balance, owned items and draws left back', async () => {
    host.bridge.set({ balance: 1000, owned: STARTERS });
    host.load();
    const counts = http.expectOne(COUNTS);
    const old = http.expectOne(WALLET);
    const drawn = host.draw('character', 10);
    http.expectOne(DRAWS).flush(reply);
    await drawn;

    counts.flush(NO_COUNTS);
    old.flush(walletBody(1000, { characterId: 'chr_rex', kartId: 'krt_tank' })); // read before the draw
    expect(host.bridge.data.balance).toBe(790);
    expect(host.bridge.data.owned).toContain('chr_ace');
    expect(host.bridge.data.draws.character.untilLegendary).toBe(88);
    expect(host.bridge.data.look).withContext('a look is not part of a draw').toEqual({ characterId: 'chr_rex', kartId: 'krt_tank' });
  });

  it('takes the wallet\'s owned items and draws left on load and on a reload', () => {
    host.load();
    http.expectOne(COUNTS).flush(NO_COUNTS);
    http.expectOne(WALLET).flush(walletBody(5, null, { owned: [...STARTERS, 'krt_sunny'], draws: { character: { untilRare: 3, untilLegendary: 40 }, kart: { untilRare: 9, untilLegendary: 89 } } }));
    expect(host.bridge.data.owned).toEqual([...STARTERS, 'krt_sunny']);
    expect(host.bridge.data.draws.character).toEqual({ untilRare: 3, untilLegendary: 40 });
    expect(host.bridge.data.draws.kart).toEqual({ untilRare: 9, untilLegendary: 89 });
  });
});
