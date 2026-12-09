import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FisherService } from './fisher.service';
import { environment } from '../../environments/environment';
import { FisherQuestionDraft } from '../shared/models';

const GAME = `${environment.apiUrl}/v1/courses/crs_1/games/tangerine-fisher`;
const DRAFT: FisherQuestionDraft = { kind: 'choice', text: 'Q?', options: ['a', 'b', 'c', 'd'], correctIndex: 1, accepted: [], seconds: 30 };

describe('FisherService', () => {
  let service: FisherService;
  let http: HttpTestingController;

  /** Subscribes, expects one call of `method` to `path`, checks its body and flushes `reply`. */
  function call(make: () => { subscribe(): unknown }, method: string, path: string, body: unknown, reply: object | null = null): void {
    make().subscribe();
    const req = http.expectOne(`${GAME}/${path}`);
    expect(req.request.method).toBe(method);
    expect(req.request.body).toEqual(body);
    req.flush(reply);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FisherService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates a quiz with a POST of the title', () => call(() => service.createQuiz('crs_1', 'Week 1'), 'POST', 'quizzes', { title: 'Week 1' }));
  it('reads a quiz with a GET', () => call(() => service.getQuiz('crs_1', 'fqz_1'), 'GET', 'quizzes/fqz_1', null));
  it('renames a quiz with a PUT of the title', () => call(() => service.renameQuiz('crs_1', 'fqz_1', 'New'), 'PUT', 'quizzes/fqz_1', { title: 'New' }));
  it('deletes a quiz with a DELETE', () => call(() => service.deleteQuiz('crs_1', 'fqz_1'), 'DELETE', 'quizzes/fqz_1', null));
  it('adds a question with a POST of the draft', () => call(() => service.addQuestion('crs_1', 'fqz_1', DRAFT), 'POST', 'quizzes/fqz_1/questions', DRAFT));
  it('changes a question with a PUT of the draft', () => call(() => service.updateQuestion('crs_1', 'fqz_1', 'fqn_1', DRAFT), 'PUT', 'quizzes/fqz_1/questions/fqn_1', DRAFT));
  it('deletes a question with a DELETE', () => call(() => service.deleteQuestion('crs_1', 'fqz_1', 'fqn_1'), 'DELETE', 'quizzes/fqz_1/questions/fqn_1', null));
  it('reorders with a PUT of the ids', () => call(() => service.reorderQuestions('crs_1', 'fqz_1', ['fqn_2', 'fqn_1']), 'PUT', 'quizzes/fqz_1/questions/order', { ids: ['fqn_2', 'fqn_1'] }));
  it('copies bank questions with a POST of their ids', () => call(() => service.copyQuestions('crs_1', 'fqz_1', ['rqn_1']), 'POST', 'quizzes/fqz_1/questions:copy', { bankQuestionIds: ['rqn_1'] }, []));
  it('opens a room with a POST of the quiz id', () => call(() => service.openRoom('crs_1', 'fqz_1'), 'POST', 'rooms', { quizId: 'fqz_1' }));
  it('reads the open room with a GET', () => call(() => service.openRoomOf('crs_1'), 'GET', 'rooms/open', null, { room: null }));
  it('closes a room with a DELETE', () => call(() => service.closeRoom('crs_1', 'fgm_1'), 'DELETE', 'rooms/fgm_1', null));
  it('reads a ranking with a GET', () => call(() => service.ranking('crs_1', 'fgm_1'), 'GET', 'rooms/fgm_1/ranking', null));

  it('pages quizzes with a limit and no cursor on the first page', () => {
    let got: unknown;
    service.quizPage('crs_1', 20).subscribe(r => got = r);
    const req = http.expectOne(r => r.url === `${GAME}/quizzes`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.has('cursor')).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    expect(got).toEqual({ items: [], nextCursor: 'c2' });
  });
  it('pages quizzes with the cursor', () => {
    service.quizPage('crs_1', 20, 'c2').subscribe();
    const req = http.expectOne(r => r.url === `${GAME}/quizzes`);
    expect(req.request.params.get('cursor')).toBe('c2');
    req.flush({ items: [], nextCursor: null });
  });
  it('pages finished games with a limit and a cursor', () => {
    service.finishedPage('crs_1', 10, 'c9').subscribe();
    const req = http.expectOne(r => r.url === `${GAME}/rooms/finished`);
    expect(req.request.params.get('limit')).toBe('10');
    expect(req.request.params.get('cursor')).toBe('c9');
    req.flush({ items: [], nextCursor: null });
  });
  it('pages finished games without a cursor on the first page', () => {
    service.finishedPage('crs_1', 10, null).subscribe();
    const req = http.expectOne(r => r.url === `${GAME}/rooms/finished`);
    expect(req.request.params.has('cursor')).toBeFalse();
    req.flush({ items: [], nextCursor: null });
  });
});
