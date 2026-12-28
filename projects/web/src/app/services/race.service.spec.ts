import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RaceService } from './race.service';
import { environment } from '../../environments/environment';

const RACES = `${environment.apiUrl}/v1/courses/crs_1/games/lightning-kart/races`;
const GAME = `${environment.apiUrl}/v1/courses/crs_1/games/lightning-kart`;
const BANK = `${environment.apiUrl}/v1/courses/crs_1/game-questions`;
const BOARD = `${environment.apiUrl}/v1/courses/crs_1/games/lightning-kart/leaderboard`;

describe('RaceService', () => {
  let service: RaceService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(RaceService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('deals a race with a POST of the scope and the count', () => {
    service.startRace('crs_1', { moduleId: 'mod_a', questionCount: 24 }).subscribe();
    const req = http.expectOne(RACES);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ moduleId: 'mod_a', questionCount: 24 });
    req.flush({ raceId: 'rce_1', seed: 1, questions: [] });
  });

  it('sends an answer, a timeout as a null choice, to the race\'s answers', () => {
    service.answerRace('crs_1', 'rce_1', { seq: 3, choice: null }).subscribe();
    const req = http.expectOne(`${RACES}/rce_1/answers`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ seq: 3, choice: null });
    req.flush({ seq: 3, correct: false, correctCount: 0, wrongCount: 1 });
  });

  it('sends the elapsed time of a press with the answer', () => {
    service.answerRace('crs_1', 'rce_1', { seq: 3, choice: 1, elapsedMs: 4321 }).subscribe();
    const req = http.expectOne(`${RACES}/rce_1/answers`);
    expect(req.request.body).toEqual({ seq: 3, choice: 1, elapsedMs: 4321 });
    req.flush({ seq: 3, correct: true, correctCount: 1, wrongCount: 0 });
  });

  it('asks for the best times under the game, the question bank staying beside the course', () => {
    service.leaderboard('crs_1', 'mod_a').subscribe();
    const board = http.expectOne(r => r.url === BOARD);
    expect(board.request.params.get('moduleId')).toBe('mod_a');
    board.flush({ rows: [], mine: null });
  });

  it('adds questions with a POST of the module and the questions', () => {
    const request = { moduleId: 'mod_a', questions: [{ content: 'Q?', options: ['a', 'b'], correctIndex: 1 }] };
    service.addQuestions('crs_1', request).subscribe();
    const req = http.expectOne(BANK);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush([]);
  });

  it('changes one question with a PUT to its own address', () => {
    const request = { moduleId: 'mod_b', content: 'Q?', options: ['a', 'b', 'c'], correctIndex: 2 };
    service.updateQuestion('crs_1', 'rqn_1', request).subscribe();
    const req = http.expectOne(`${BANK}/rqn_1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(request);
    req.flush({});
  });

  it('deletes one question with a DELETE to its own address', () => {
    service.deleteQuestion('crs_1', 'rqn_1').subscribe();
    const req = http.expectOne(`${BANK}/rqn_1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('finishes a race with a POST of the time', () => {
    service.finishRace('crs_1', 'rce_1', { finishMs: 183456 }).subscribe();
    const req = http.expectOne(`${RACES}/rce_1/finish`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ finishMs: 183456 });
    req.flush({});
  });

  it('reads the wallet under the game, with what is owned and the draws left', () => {
    const body = {
      gold: 85, look: null, owned: ['chr_bolt', 'chr_ember'],
      draws: { character: { untilRare: 7, untilLegendary: 83 }, kart: { untilRare: 10, untilLegendary: 90 } },
    };
    service.wallet('crs_1').subscribe(wallet => expect(wallet).toEqual(body));
    const req = http.expectOne(`${GAME}/wallet`);
    expect(req.request.method).toBe('GET');
    req.flush(body);
  });

  it('draws with a POST of the tab and the count to the draws, and returns the reply', () => {
    const reply = { results: [{ itemId: 'chr_ace', tier: 'rare', isNew: true, refund: 0 }], gold: 800, untilRare: 10, untilLegendary: 89 };
    service.draw('crs_1', { kind: 'character', count: 10 }).subscribe(r => expect(r).toEqual(reply as never));
    const req = http.expectOne(`${GAME}/draws`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ kind: 'character', count: 10 });
    req.flush(reply);
  });

  it('saves the look with a PUT of both ids and returns the saved look', () => {
    const look = { characterId: 'chr_rex', kartId: 'krt_tank' };
    service.saveLook('crs_1', look).subscribe(saved => expect(saved).toEqual(look));
    const req = http.expectOne(`${GAME}/look`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(look);
    req.flush(look);
  });

  it('pages the bank with a limit only on the first page', () => {
    let got: unknown;
    service.questionPage('crs_1', { limit: 50 }).subscribe(r => got = r);
    const req = http.expectOne(r => r.url === BANK);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('50');
    expect(req.request.params.has('cursor')).toBeFalse();
    expect(req.request.params.has('moduleId')).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    expect(got).toEqual({ items: [], nextCursor: 'c2' });
  });

  it('pages the bank with a cursor and a module, leaving out empty ones', () => {
    service.questionPage('crs_1', { limit: 50, cursor: 'c2', moduleId: 'mod_a' }).subscribe();
    const req = http.expectOne(r => r.url === BANK);
    expect(req.request.params.get('cursor')).toBe('c2');
    expect(req.request.params.get('moduleId')).toBe('mod_a');
    req.flush({ items: [], nextCursor: null });
    service.questionPage('crs_1', { limit: 50, cursor: null, moduleId: null }).subscribe();
    const req2 = http.expectOne(r => r.url === BANK);
    expect(req2.request.params.has('cursor')).toBeFalse();
    expect(req2.request.params.has('moduleId')).toBeFalse();
    req2.flush({ items: [], nextCursor: null });
  });

  it('reads the question counts with a GET', () => {
    let got: unknown;
    service.questionCounts('crs_1').subscribe(r => got = r);
    const req = http.expectOne(`${BANK}/counts`);
    expect(req.request.method).toBe('GET');
    req.flush({ total: 3, modules: [{ moduleId: 'mod_a', count: 3 }] });
    expect(got).toEqual({ total: 3, modules: [{ moduleId: 'mod_a', count: 3 }] });
  });
});
