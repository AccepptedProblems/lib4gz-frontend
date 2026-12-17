import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Observable, defer, of, throwError } from 'rxjs';
import { AuthService } from '../../services';
import { clearTokens, storeTokens } from '../../services/token-store';
import { LoginResponse } from '../../shared/models';
import { FisherRoom } from '../../shared/models';
import { CourseLayoutComponent } from '../../components/course/course-layout/course-layout.component';
import { Bridge } from './bridge';
import { C } from './constants';
import { LiveConnection } from './engine/connection';
import { FakeNet, FakeTime } from './engine/fakes';
import { NET } from './engine/numbers';
import { browserDevice, TangerineFisherComponent } from './tangerine-fisher.component';
import { Sound } from './sound';
import { finishedGame, quiz, room } from './testing/fakes';
import { VisitDeps, Visits } from './visit';

const GAME = `${environment.apiUrl}/v1/courses/crs_1/games/tangerine-fisher`;
const OPEN = `${GAME}/rooms/open`;

/** The host's one private member the spec needs: the bridge it builds in `ngAfterViewInit`. */
interface Host {
  sound: Sound;
  bridge: Bridge;
  visits: Visits;
}

/**
 * The host's real wiring: `ngAfterViewInit` runs (only the creation of the Phaser game is
 * stubbed), and every call goes through the bridge's `calls`, every intent through the bridge,
 * and every tab change through a real `visibilitychange` event on `document`.
 */
describe('TangerineFisherComponent calls', () => {
  let host: Host;
  let fixture: ComponentFixture<TangerineFisherComponent>;
  let http: HttpTestingController;
  let teaches: boolean;
  let visibility: DocumentVisibilityState;
  const navigate = jasmine.createSpy('navigate').and.resolveTo(true);
  /** What `AuthService.refreshSession` answers next; a renewal stores `acc2`, as the real one stores its pair. */
  let refreshReply: Observable<LoginResponse>;
  const refreshSession = jasmine.createSpy('refreshSession').and.callFake(() => refreshReply);

  /** A paged answer. */
  function page<T>(items: T[], nextCursor: string | null = null): { items: T[]; nextCursor: string | null } {
    return { items, nextCursor };
  }

  /** The one pending read of a column: 6 quizzes or 12 finished games, and `cursor` (none for the first page). */
  function read(path: 'quizzes' | 'rooms/finished', cursor: string | null = null): TestRequest {
    const req = http.expectOne(r => r.method === 'GET' && r.url === `${GAME}/${path}`);
    expect(req.request.params.get('limit')).toBe(path === 'quizzes' ? '6' : '12');
    expect(req.request.params.get('cursor')).toBe(cursor);
    return req;
  }

  /** A teacher's first load: both first pages, the quizzes with a next page, and no room. */
  function teacherLoaded(quizNext: string | null = 'q2', finishedNext: string | null = 'f2'): void {
    init();
    read('quizzes').flush(page([quiz(1)], quizNext));
    read('rooms/finished').flush(page([finishedGame(1)], finishedNext));
    http.expectOne(OPEN).flush({ room: null });
  }

  /** Runs `ngAfterViewInit`, which starts the first load. */
  function init(): void {
    fixture.detectChanges();
    host = fixture.componentInstance as unknown as Host;
  }

  /** Answers a student's first load with `room`: the poll starts when it is null. */
  function loaded(room: FisherRoom | null): void {
    teaches = false;
    init();
    http.expectOne(OPEN).flush({ room });
  }

  function setVisibility(value: DocumentVisibilityState): void {
    visibility = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    teaches = true;
    visibility = 'visible';
    navigate.calls.reset();
    spyOnProperty(document, 'visibilityState', 'get').and.callFake(() => visibility);
    spyOn(TangerineFisherComponent.prototype as unknown as { startGame(): void }, 'startGame');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: CourseLayoutComponent, useValue: { courseId: () => 'crs_1', isTeacher: () => teaches } },
        { provide: Router, useValue: { navigate } },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'usr_me', name: 'Me' }), refreshSession } },
      ],
    });
    fixture = TestBed.createComponent(TangerineFisherComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearTokens();
  });

  it('loads a teacher\'s first 6 quizzes and first 12 finished games, and the open room together', fakeAsync(() => {
    init();
    expect(host.bridge.data.loading).toBeTrue();
    expect(host.bridge.data.user).toEqual({ id: 'usr_me', name: 'Me' });
    read('quizzes').flush(page([quiz(1)], 'q2'));
    read('rooms/finished').flush(page([finishedGame(1)]));
    http.expectOne(OPEN).flush({ room: null });
    expect(host.bridge.data.loading).toBeFalse();
    expect(host.bridge.data.teaches).toBeTrue();
    expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
    expect(host.bridge.data.quizzesPage).toEqual({ page: 1, hasNext: true, busy: false, failed: false });
    expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
    expect(host.bridge.data.finishedList).toEqual({ hasMore: false, busy: false, failed: false, epoch: 1 });
    expect(host.bridge.data.room).toBeNull();
    fixture.destroy();
  }));

  it('loads only the open room for a student', fakeAsync(() => {
    loaded(room('usr_t'));
    expect(host.bridge.data.teaches).toBeFalse();
    expect(host.bridge.data.room?.id).toBe('fgm_open');
    expect(host.bridge.data.quizzes).toEqual([]);
    host.bridge.intent('quizPage', 'next');
    host.bridge.intent('finishedMore');
    host.bridge.intent('refreshHome');
    http.expectNone(r => r.url.endsWith('/quizzes') || r.url.endsWith('/rooms/finished')); // a student has neither column
    fixture.destroy();
  }));

  it('shows an error when the first load fails, the server\'s sentence for a refusal, and the retry intent loads again', fakeAsync(() => {
    teaches = false;
    init();
    http.expectOne(OPEN).flush({ errors: [{ reason: 'You are not enrolled.' }] }, { status: 403, statusText: 'Forbidden' });
    expect(host.bridge.data.error).toBe('You are not enrolled.');
    host.bridge.intent('retry');
    expect(host.bridge.data.loading).toBeTrue();
    http.expectOne(OPEN).flush('boom', { status: 500, statusText: 'Server Error' });
    expect(host.bridge.data.error).toBe('Could not load the game.');
    host.bridge.intent('retry');
    http.expectOne(OPEN).flush({ room: null });
    expect(host.bridge.data.error).toBeNull();
    fixture.destroy();
  }));

  it('opens a room through the bridge\'s call and puts it on the bridge before the call resolves', fakeAsync(() => {
    loaded(null);
    let opened: FisherRoom | null = null;
    host.bridge.calls.openRoom('fqz_1').then(r => { opened = r; });
    const req = http.expectOne(`${GAME}/rooms`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ quizId: 'fqz_1' });
    req.flush(room('usr_me'));
    flushMicrotasks();
    expect(opened!.id).toBe('fgm_open');
    expect(host.bridge.data.room?.id).toBe('fgm_open');
    fixture.destroy();
  }));

  it('rejects a refused Open room with the server\'s sentence, and a failure with a fixed line', fakeAsync(() => {
    loaded(null);
    const reasons: unknown[] = [];
    host.bridge.calls.openRoom('fqz_1').catch(r => reasons.push(r));
    http.expectOne(`${GAME}/rooms`).flush({ errors: [{ reason: 'Live games are not switched on yet.' }] }, { status: 503, statusText: 'Unavailable' });
    flushMicrotasks();
    host.bridge.calls.openRoom('fqz_1').catch(r => reasons.push(r));
    http.expectOne(`${GAME}/rooms`).flush('boom', { status: 500, statusText: 'Server Error' });
    flushMicrotasks();
    expect(reasons).toEqual(['Live games are not switched on yet.', 'The room could not open. Check your connection and try again.']);
    expect(host.bridge.data.room).toBeNull();
    fixture.destroy();
  }));

  it('reads a saved ranking through the bridge\'s call, and rejects a refusal with the server\'s sentence and a failure with a fixed line', fakeAsync(() => {
    loaded(null);
    const ranking = { id: 'fgm_1', quizTitle: 'Quiz 1', finishedAt: 1, endedEarly: false, ranking: [{ id: 'usr_a', name: 'A', look: 'koi', points: 900, place: 1 }] };
    let read: unknown = null;
    const reasons: unknown[] = [];
    host.bridge.calls.ranking('fgm_1').then(r => { read = r; });
    const req = http.expectOne(`${GAME}/rooms/fgm_1/ranking`);
    expect(req.request.method).toBe('GET');
    req.flush(ranking);
    flushMicrotasks();
    expect(read).toEqual(ranking);
    host.bridge.calls.ranking('fgm_2').catch(r => reasons.push(r));
    http.expectOne(`${GAME}/rooms/fgm_2/ranking`).flush({ errors: [{ reason: 'Only a teacher of this course can read a ranking.' }] }, { status: 403, statusText: 'Forbidden' });
    flushMicrotasks();
    host.bridge.calls.ranking('fgm_3').catch(r => reasons.push(r));
    http.expectOne(`${GAME}/rooms/fgm_3/ranking`).flush('boom', { status: 500, statusText: 'Server Error' });
    flushMicrotasks();
    expect(reasons).toEqual(['Only a teacher of this course can read a ranking.', 'The ranking could not load. Check your connection and try again.']);
    fixture.destroy();
  }));

  it('closes a room through the bridge\'s call and clears it from the bridge', fakeAsync(() => {
    loaded(room('usr_me'));
    let closed = false;
    host.bridge.calls.closeRoom('fgm_open').then(() => { closed = true; });
    const req = http.expectOne(`${GAME}/rooms/fgm_open`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    flushMicrotasks();
    expect(closed).toBeTrue();
    expect(host.bridge.data.room).toBeNull();
    fixture.destroy();
  }));

  it('after a close, asks the live room to check its row through the room\'s live address with the live token, and not after a refused close', fakeAsync(() => {
    loaded(room('usr_me'));
    const check = spyOn(host.visits, 'check');
    host.bridge.calls.closeRoom('fgm_open').catch(() => undefined);
    http.expectOne(`${GAME}/rooms/fgm_open`).flush({ errors: [{ reason: 'Only the teacher who opened this room can close it.' }] }, { status: 401, statusText: 'No' });
    flushMicrotasks();
    expect(check).not.toHaveBeenCalled();
    host.bridge.calls.closeRoom('fgm_open');
    http.expectOne(`${GAME}/rooms/fgm_open`).flush(null);
    flushMicrotasks();
    expect(check).toHaveBeenCalledOnceWith(room('usr_me').liveUrl, jasmine.any(Function));
    // The token source is the host's own live token.
    const liveToken = spyOn(host as unknown as { liveToken(force: boolean): Promise<unknown> }, 'liveToken').and.resolveTo({ kind: 'token', token: 't9' });
    let token: unknown = null;
    void check.calls.mostRecent().args[1](false).then(t => { token = t; });
    flushMicrotasks();
    expect(liveToken).toHaveBeenCalledOnceWith(false);
    expect(token).toEqual({ kind: 'token', token: 't9' });
    fixture.destroy();
  }));

  it('goes to the sign-in page on the signIn intent', fakeAsync(() => {
    loaded(null);
    host.bridge.intent('signIn');
    expect(navigate).toHaveBeenCalledOnceWith(['/login']);
    fixture.destroy();
  }));

  it('disposes the visits when the page goes, so the visit in hand closes and no other opens', fakeAsync(() => {
    loaded(room('usr_t'));
    const dispose = spyOn(host.visits, 'dispose').and.callThrough();
    fixture.destroy();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(host.visits.begin(room('usr_t'), host.bridge)).toBeNull();
  }));

  describe('the sound', () => {
    const address = window.location.href;
    afterEach(() => window.history.replaceState(null, '', address));

    it('is the browser\'s: the tune is fetched from /audio, its file in public/, and disposed when the page goes', fakeAsync(() => {
      const get = spyOn(window, 'fetch').and.rejectWith(new Error('no file here'));
      const warn = spyOn(console, 'warn');
      loaded(room('usr_t'));
      host.sound.play();
      flushMicrotasks();
      expect(get.calls.allArgs().map(a => a[0])).toEqual(['/audio/fisher-loop.ogg', '/audio/fisher-loop.m4a']);
      expect(warn).toHaveBeenCalledTimes(1);
      const dispose = spyOn(host.sound, 'dispose').and.callThrough();
      fixture.destroy();
      expect(dispose).toHaveBeenCalledTimes(1);
    }));

    it('listens for a person\'s gesture on pointerup, keydown and click on the document, in capture, and lets all three go when the page goes', fakeAsync(() => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      const f = TestBed.createComponent(TangerineFisherComponent);
      const mine = (spy: jasmine.Spy): string[] => spy.calls.allArgs().filter(a => a[2] === true).map(a => a[0] as string).sort();
      expect(mine(added)).toEqual(['click', 'keydown', 'pointerup']);
      expect(mine(removed)).toEqual([]);
      f.destroy();
      expect(mine(removed)).toEqual(['click', 'keydown', 'pointerup']);
    }));

    for (const search of ['?demo=rounds&moment=hook-play', '?sheet=1', '?sheet=2']) {
      it(`is a silent one in ${search}: nothing is fetched, the switch still holds, and it is disposed when the page goes`, fakeAsync(() => {
        const get = spyOn(window, 'fetch').and.rejectWith(new Error('no request in this mode'));
        window.history.replaceState(null, '', `${window.location.pathname}${search}`);
        const f = TestBed.createComponent(TangerineFisherComponent);
        f.detectChanges();
        const sound = (f.componentInstance as unknown as Host).sound;
        const context = spyOn(window, 'AudioContext');
        sound.play();
        sound.set(false);
        sound.set(true);
        for (const name of ['choose', 'tap', 'press', 'send', 'pick'] as const) sound.fx(name);
        flushMicrotasks();
        expect(get).not.toHaveBeenCalled();
        expect(context).withContext('no audio context is made').not.toHaveBeenCalled();
        expect(sound.on()).toBeTrue();
        sound.set(false);
        expect(sound.on()).toBeFalse();
        const dispose = spyOn(sound, 'dispose').and.callThrough();
        f.destroy();
        expect(dispose).toHaveBeenCalledTimes(1);
        http.expectNone(() => true);
      }));
    }
  });

  it('hands a visit the tab\'s visibility from real visibilitychange events, and timers that cancel', fakeAsync(() => {
    loaded(room('usr_t'));
    const deps = (host.visits as unknown as { deps: VisitDeps }).deps;
    let shown = 0;
    const stop = deps.onVisible(() => { shown++; });
    setVisibility('hidden');
    expect(deps.hidden()).toBeTrue();
    expect(shown).toBe(0);
    setVisibility('visible');
    expect(deps.hidden()).toBeFalse();
    expect(shown).toBe(1);
    stop();
    setVisibility('hidden');
    setVisibility('visible');
    expect(shown).toBe(1);
    let fired = 0;
    deps.after(100, () => { fired++; });
    const cancel = deps.after(100, () => { fired += 10; });
    cancel();
    tick(100);
    expect(fired).toBe(1);
    fixture.destroy();
  }));

  it('leaves for the quiz page on the editQuizzes intent', fakeAsync(() => {
    loaded(null);
    host.bridge.intent('editQuizzes');
    expect(navigate).toHaveBeenCalledOnceWith(['/course', 'crs_1', 'manage', 'fisher-quizzes']);
    fixture.destroy();
  }));

  describe('the refreshRoom intent', () => {
    it('reads the open room once and writes a room, then null, to the bridge', fakeAsync(() => {
      loaded(room('usr_t'));
      host.bridge.intent('refreshRoom');
      http.expectOne(OPEN).flush({ room: room('usr_t', 'RUNNING') });
      expect(host.bridge.data.room?.state).toBe('RUNNING');
      host.bridge.intent('refreshRoom');
      http.expectOne(OPEN).flush({ room: null });
      expect(host.bridge.data.room).toBeNull();
      fixture.destroy();
    }));

    it('drops a reply whose ask an Open room overtook, so it never puts null over the new room', fakeAsync(() => {
      loaded(null);
      host.bridge.intent('refreshRoom');
      const stale = http.expectOne(OPEN);
      host.bridge.calls.openRoom('fqz_1');
      http.expectOne(`${GAME}/rooms`).flush(room('usr_me'));
      flushMicrotasks();
      stale.flush({ room: null });
      expect(host.bridge.data.room?.id).toBe('fgm_open');
      fixture.destroy();
    }));

    it('writes only the latest ask\'s answer, so a room check never takes an answer from before it began', fakeAsync(() => {
      loaded(room('usr_t'));
      host.bridge.intent('refreshRoom');
      host.bridge.intent('refreshRoom');
      const [older, newer] = http.match(OPEN);
      const seen: (string | null)[] = [];
      host.bridge.onDataChanged(data => seen.push(data.room?.state ?? null));
      older.flush({ room: room('usr_t') });
      expect(seen).toEqual([]);
      newer.flush({ room: null });
      expect(seen).toEqual([null]);
      expect(host.bridge.data.room).toBeNull();
      fixture.destroy();
    }));

    it('ignores a failed ask and keeps what the bridge holds', fakeAsync(() => {
      loaded(room('usr_t'));
      host.bridge.intent('refreshRoom');
      http.expectOne(OPEN).flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.room?.id).toBe('fgm_open');
      expect(host.bridge.data.error).toBeNull();
      fixture.destroy();
    }));
  });

  describe('the quizPage intent', () => {
    it('go forward with the cursor the last page gave, and back by asking the server for that page again', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      expect(host.bridge.data.quizzesPage.busy).toBeTrue();
      expect(host.bridge.data.quizzesPage.page).toBe(1); // the shown page stays until the answer
      read('quizzes', 'q2').flush(page([quiz(7), quiz(8)], 'q3'));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_7', 'fqz_8']);
      expect(host.bridge.data.quizzesPage).toEqual({ page: 2, hasNext: true, busy: false, failed: false });
      host.bridge.intent('quizPage', 'next');
      read('quizzes', 'q3').flush(page([quiz(9)]));
      expect(host.bridge.data.quizzesPage).toEqual({ page: 3, hasNext: false, busy: false, failed: false });
      host.bridge.intent('quizPage', 'next'); // no next page: nothing is asked
      host.bridge.intent('quizPage', 'previous');
      read('quizzes', 'q2').flush(page([quiz(7), quiz(8)], 'q3'));
      expect(host.bridge.data.quizzesPage).toEqual({ page: 2, hasNext: true, busy: false, failed: false });
      host.bridge.intent('quizPage', 'previous');
      read('quizzes').flush(page([quiz(1)], 'q2'));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
      expect(host.bridge.data.quizzesPage.page).toBe(1);
      host.bridge.intent('quizPage', 'previous'); // page 1: nothing is asked
      fixture.destroy();
    }));

    it('ignore a press while the quizzes\' read is out, so a double press neither skips a page nor sends twice', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      host.bridge.intent('quizPage', 'next');
      host.bridge.intent('quizPage', 'previous');
      const only = read('quizzes', 'q2');
      only.flush(page([quiz(7)], 'q3'));
      expect(host.bridge.data.quizzesPage.page).toBe(2);
      host.bridge.intent('quizPage', 'next'); // the answer landed: the next press is heard
      read('quizzes', 'q3').flush(page([quiz(9)]));
      expect(host.bridge.data.quizzesPage.page).toBe(3);
      fixture.destroy();
    }));

    it('keep the page shown, say the press failed, and ask the same cursor again on the next press', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      read('quizzes', 'q2').flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
      expect(host.bridge.data.quizzesPage).toEqual({ page: 1, hasNext: true, busy: false, failed: true });
      expect(host.bridge.data.error).toBeNull();
      host.bridge.intent('quizPage', 'next');
      expect(host.bridge.data.quizzesPage.failed).toBeFalse();
      read('quizzes', 'q2').flush(page([quiz(7)]));
      expect(host.bridge.data.quizzesPage.page).toBe(2);
      // a failed Previous leaves page 2 and its next page in place
      host.bridge.intent('quizPage', 'previous');
      read('quizzes').flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.quizzesPage).toEqual({ page: 2, hasNext: false, busy: false, failed: true });
      host.bridge.intent('quizPage', 'previous');
      read('quizzes').flush(page([quiz(1)], 'q2'));
      expect(host.bridge.data.quizzesPage.page).toBe(1);
      fixture.destroy();
    }));
  });

  describe('the finishedMore intent', () => {
    it('asks the next 12 with the held cursor and appends them, until there is no cursor', fakeAsync(() => {
      teacherLoaded();
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: false, failed: false, epoch: 1 });
      host.bridge.intent('finishedMore');
      expect(host.bridge.data.finishedList.busy).toBeTrue();
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']); // the rows stay until the answer
      read('rooms/finished', 'f2').flush(page([finishedGame(2), finishedGame(3)], 'f3'));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2', 'fgm_3']);
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: false, failed: false, epoch: 1 });
      host.bridge.intent('finishedMore');
      read('rooms/finished', 'f3').flush(page([finishedGame(4)], null));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2', 'fgm_3', 'fgm_4']);
      expect(host.bridge.data.finishedList.hasMore).toBeFalse();
      host.bridge.intent('finishedMore'); // no cursor held: nothing is asked
      fixture.destroy();
    }));

    it('is ignored while a read is out', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('finishedMore');
      host.bridge.intent('finishedMore');
      const only = read('rooms/finished', 'f2');
      only.flush(page([finishedGame(2)], 'f3'));
      host.bridge.intent('finishedMore'); // the answer landed: heard again
      read('rooms/finished', 'f3').flush(page([finishedGame(3)]));
      fixture.destroy();
    }));

    it('is ignored when the first load found no more games', fakeAsync(() => {
      teacherLoaded('q2', null);
      host.bridge.intent('finishedMore');
      http.expectNone(r => r.url === `${GAME}/rooms/finished`);
      fixture.destroy();
    }));

    it('does not append a game it already holds', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('finishedMore');
      read('rooms/finished', 'f2').flush(page([finishedGame(1), finishedGame(2)], 'f3'));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2']);
      fixture.destroy();
    }));

    it('keeps the rows and says it failed, then asks the same cursor again', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('finishedMore');
      read('rooms/finished', 'f2').flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: false, failed: true, epoch: 1 });
      expect(host.bridge.data.error).toBeNull();
      host.bridge.intent('finishedMore');
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: true, failed: false, epoch: 1 });
      read('rooms/finished', 'f2').flush(page([finishedGame(2)]));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2']);
      fixture.destroy();
    }));

    it('is overtaken by refreshHome: a late answer is dropped and the first rows stand', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('finishedMore');
      const late = read('rooms/finished', 'f2');
      host.bridge.intent('refreshHome');
      const quizzes = read('quizzes');
      const first = read('rooms/finished');
      late.flush(page([finishedGame(2)], 'f3'));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
      first.flush(page([finishedGame(5), finishedGame(1)], 'f2'));
      quizzes.flush(page([quiz(1)]));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_5', 'fgm_1']);
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: false, failed: false, epoch: 2 });
      fixture.destroy();
    }));

    it('is ignored while the first batch of a refresh is out, and a late refresh failure keeps the rows', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('refreshHome');
      const quizzes = read('quizzes');
      const first = read('rooms/finished');
      host.bridge.intent('finishedMore'); // the cursor is about to be replaced
      http.expectNone(r => r.url === `${GAME}/rooms/finished`);
      first.flush('boom', { status: 500, statusText: 'Server Error' });
      quizzes.flush(page([quiz(1)]));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
      expect(host.bridge.data.finishedList.failed).toBeFalse();
      fixture.destroy();
    }));
  });

  describe('the refreshHome intent', () => {
    it('reads the first page of the quizzes and the first 12 finished games again, from wherever they were, so Home after a game lists it', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      read('quizzes', 'q2').flush(page([quiz(7)], 'q3'));
      host.bridge.intent('finishedMore');
      read('rooms/finished', 'f2').flush(page([finishedGame(7)], 'f3'));
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_7']);
      host.bridge.intent('refreshHome');
      read('quizzes').flush(page([quiz(1)], 'q2'));
      read('rooms/finished').flush(page([finishedGame(9), finishedGame(1)], 'f2'));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
      expect(host.bridge.data.quizzesPage).toEqual({ page: 1, hasNext: true, busy: false, failed: false });
      // the rows are replaced, not added to, and the list is told with a new epoch
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_9', 'fgm_1']);
      expect(host.bridge.data.finishedList).toEqual({ hasMore: true, busy: false, failed: false, epoch: 2 });
      // the cursor starts over: more asks the new first batch's cursor
      host.bridge.intent('finishedMore');
      read('rooms/finished', 'f2').flush(page([finishedGame(7)]));
      fixture.destroy();
    }));

    it('writes only the latest read\'s answer, and drops a press\'s answer that it overtook', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      const press = read('quizzes', 'q2');
      host.bridge.intent('refreshHome');
      const again = read('quizzes');
      press.flush(page([quiz(7)], 'q3'));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
      again.flush(page([quiz(1), quiz(2)], 'q2'));
      http.expectOne(r => r.url === `${GAME}/rooms/finished`).flush(page([]));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1', 'fqz_2']);
      expect(host.bridge.data.quizzesPage).toEqual({ page: 1, hasNext: true, busy: false, failed: false });
      fixture.destroy();
    }));

    it('ignores a failed read and keeps the page and the rows shown, whichever page they were', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('quizPage', 'next');
      read('quizzes', 'q2').flush(page([quiz(7)], 'q3'));
      host.bridge.intent('refreshHome');
      read('quizzes').flush('boom', { status: 500, statusText: 'Server Error' });
      read('rooms/finished').flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_7']);
      expect(host.bridge.data.quizzesPage).toEqual({ page: 2, hasNext: true, busy: false, failed: false });
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
      expect(host.bridge.data.error).toBeNull();
      // and Next still asks the cursor of the page after the one shown
      host.bridge.intent('quizPage', 'next');
      read('quizzes', 'q3').flush(page([quiz(9)]));
      fixture.destroy();
    }));

    it('drops an older read\'s answer that lands after a retry loaded the first pages', fakeAsync(() => {
      teacherLoaded();
      host.bridge.intent('refreshHome');
      const olderQuizzes = read('quizzes');
      const olderFinished = read('rooms/finished');
      host.bridge.intent('retry');
      read('quizzes').flush(page([quiz(1), quiz(2)]));
      read('rooms/finished').flush(page([finishedGame(1), finishedGame(2)]));
      http.expectOne(OPEN).flush({ room: null });
      olderQuizzes.flush(page([]));
      olderFinished.flush(page([]));
      expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1', 'fqz_2']);
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2']);
      fixture.destroy();
    }));

    it('asks nothing for a student', fakeAsync(() => {
      loaded(room('usr_t'));
      host.bridge.intent('refreshHome');
      http.expectNone(`${GAME}/rooms/finished`);
      fixture.destroy();
    }));
  });

  it('stops refitting the canvas when the page goes', fakeAsync(() => {
    loaded(null);
    const stop = jasmine.createSpy('stopFit');
    (fixture.componentInstance as unknown as { stopFit: () => void }).stopFit = stop;
    fixture.destroy();
    expect(stop).toHaveBeenCalledTimes(1);
  }));

  describe('the open room poll', () => {
    it('asks again every poll interval while the tab is visible and no room shows', fakeAsync(() => {
      loaded(null);
      tick(C.net.pollMs - 1);
      http.expectNone(OPEN);
      tick(1);
      http.expectOne(OPEN).flush({ room: null });
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush({ room: null });
      expect(host.bridge.data.room).toBeNull();
      fixture.destroy();
    }));

    it('pauses on a real visibilitychange to hidden and resumes when the tab shows again', fakeAsync(() => {
      loaded(null);
      setVisibility('hidden');
      tick(3 * C.net.pollMs);
      expect(http.match(OPEN).length).toBe(0);
      setVisibility('visible');
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush({ room: null });
      expect(host.bridge.data.room).toBeNull();
      fixture.destroy();
    }));

    it('stops once a room appears', fakeAsync(() => {
      loaded(null);
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush({ room: room('usr_t') });
      expect(host.bridge.data.room?.id).toBe('fgm_open');
      tick(3 * C.net.pollMs);
      expect(http.match(OPEN).length).toBe(0);
      fixture.destroy();
    }));

    it('starts again when the room is closed', fakeAsync(() => {
      loaded(room('usr_me'));
      host.bridge.calls.closeRoom('fgm_open');
      http.expectOne(`${GAME}/rooms/fgm_open`).flush(null);
      flushMicrotasks();
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush({ room: null });
      expect(host.bridge.data.room).toBeNull();
      fixture.destroy();
    }));

    it('stops when the host is destroyed', fakeAsync(() => {
      loaded(null);
      fixture.destroy();
      tick(3 * C.net.pollMs);
      expect(http.match(OPEN).length).toBe(0);
    }));

    it('keeps polling after a failed ask', fakeAsync(() => {
      loaded(null);
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush('boom', { status: 500, statusText: 'Server Error' });
      tick(C.net.pollMs);
      http.expectOne(OPEN).flush({ room: room('usr_t') });
      expect(host.bridge.data.room?.id).toBe('fgm_open');
      fixture.destroy();
    }));

    it('does not poll while the first load is out or after it failed', fakeAsync(() => {
      teaches = false;
      init();
      tick(2 * C.net.pollMs);
      http.expectOne(OPEN).flush('boom', { status: 500, statusText: 'Server Error' }); // only the load's own call
      tick(2 * C.net.pollMs);
      expect(http.match(OPEN).length).toBe(0);
      expect(host.bridge.data.error).toBe('Could not load the game.');
      fixture.destroy();
    }));
  });
  describe('the live token', () => {
    /** Stores an access token with `msLeft` to live, and a refresh token unless `refresh` is false. */
    function stored(msLeft: number, refresh = true): void {
      storeTokens({ token: 'acc1', expiredAt: Date.now() + msLeft }, { token: refresh ? 'ref1' : '', expiredAt: refresh ? Date.now() + 86_400_000 : 0 });
    }

    function renews(): void {
      refreshReply = defer(() => {
        storeTokens({ token: 'acc2', expiredAt: Date.now() + 3_600_000 }, { token: 'ref2', expiredAt: Date.now() + 86_400_000 });
        return of({} as LoginResponse);
      });
    }

    function ask(force: boolean): unknown {
      let result: unknown = null;
      host.bridge.calls.liveToken(force).then(r => { result = r; });
      flushMicrotasks();
      return result;
    }

    beforeEach(() => {
      refreshSession.calls.reset();
      renews();
    });

    it('gives the stored token as it is while it has more than 5 minutes left', fakeAsync(() => {
      loaded(null);
      stored(NET.renewWithinMs + 60_000);
      expect(ask(false)).toEqual({ kind: 'token', token: 'acc1' });
      expect(refreshSession).not.toHaveBeenCalled();
      fixture.destroy();
    }));

    it('renews a token with under 5 minutes left, or one that has expired, and gives the stored new one', fakeAsync(() => {
      loaded(null);
      stored(NET.renewWithinMs - 1000);
      expect(ask(false)).toEqual({ kind: 'token', token: 'acc2' });
      stored(-60_000);
      expect(ask(false)).toEqual({ kind: 'token', token: 'acc2' });
      expect(refreshSession).toHaveBeenCalledTimes(2);
      fixture.destroy();
    }));

    it('renews whatever is left when forced, after a 4001', fakeAsync(() => {
      loaded(null);
      stored(3_600_000);
      expect(ask(true)).toEqual({ kind: 'token', token: 'acc2' });
      expect(refreshSession).toHaveBeenCalledTimes(1);
      fixture.destroy();
    }));

    it('uses a session from before refresh tokens until its token runs out', fakeAsync(() => {
      loaded(null);
      stored(60_000, false);
      expect(ask(false)).toEqual({ kind: 'token', token: 'acc1' });
      expect(refreshSession).not.toHaveBeenCalled();
      fixture.destroy();
    }));

    it('ends in signed-out when the renewal is refused with 401, and in a passing failure otherwise', fakeAsync(() => {
      loaded(null);
      stored(1000);
      refreshReply = throwError(() => new HttpErrorResponse({ status: 401 }));
      expect(ask(false)).toEqual({ kind: 'signed-out' });
      refreshReply = throwError(() => new HttpErrorResponse({ status: 0 }));
      expect(ask(false)).toEqual({ kind: 'failed' });
      refreshReply = throwError(() => new HttpErrorResponse({ status: 500 }));
      expect(ask(false)).toEqual({ kind: 'failed' });
      fixture.destroy();
    }));

    it('is renewed before the live socket opens, and the renewed token signs in; a 401 renewal opens no socket', fakeAsync(() => {
      loaded(null);
      stored(2 * 60_000);
      const time = new FakeTime();
      const net = new FakeNet(time);
      const live = new LiveConnection({
        url: 'wss://live.test/live', token: f => host.bridge.calls.liveToken(f), socket: net.factory, now: time.now, after: time.after,
        roomOpen: () => Promise.resolve(true),
      });
      let socketsAtRenewal = -1;
      refreshReply = defer(() => {
        socketsAtRenewal = net.sockets.length;
        storeTokens({ token: 'acc2', expiredAt: Date.now() + 3_600_000 }, { token: 'ref2', expiredAt: Date.now() + 86_400_000 });
        return of({} as LoginResponse);
      });
      live.open();
      flushMicrotasks();
      expect(socketsAtRenewal).toBe(0);
      expect(net.sockets.length).toBe(1);
      net.last.open();
      expect(net.last.sent[0]).toEqual({ t: 'auth', token: 'acc2', choose: true });
      live.close();

      stored(1000);
      refreshReply = throwError(() => new HttpErrorResponse({ status: 401 }));
      const gone = new LiveConnection({
        url: 'wss://live.test/live', token: f => host.bridge.calls.liveToken(f), socket: net.factory, now: time.now, after: time.after,
        roomOpen: () => Promise.resolve(true),
      });
      gone.open();
      flushMicrotasks();
      expect(net.sockets.length).toBe(1);
      expect(gone.state.status).toEqual({ kind: 'over', why: 'signed-out', reason: null });
      fixture.destroy();
    }));
  });
});

describe('tangerine fisher browserDevice', () => {
  /** A window as `browserDevice` reads it: the screen, its orientation, and two media queries that can change. */
  function win(screen: { width: number; height: number; type?: string }, media: { portrait: boolean; reduce: boolean; fine?: boolean }): Window {
    const live = (q: string): MediaQueryList => ({
      get matches(): boolean { return q.includes('pointer') ? media.fine === true : q.includes('portrait') ? media.portrait : media.reduce; },
    }) as MediaQueryList;
    return {
      screen: { width: screen.width, height: screen.height, orientation: screen.type ? { type: screen.type } : undefined },
      matchMedia: live,
    } as unknown as Window;
  }

  it('covers a phone held upright, never a phone in landscape with its keyboard open, a tablet or a computer', () => {
    const media = { portrait: false, reduce: false };
    expect(browserDevice(win({ width: 390, height: 844, type: 'portrait-primary' }, media)).portrait()).toBeTrue();
    // A landscape phone whose keyboard shrank the page: the media query says portrait, the screen does not.
    media.portrait = true;
    expect(browserDevice(win({ width: 844, height: 390, type: 'landscape-primary' }, media)).portrait()).toBeFalse();
    expect(browserDevice(win({ width: 820, height: 1180, type: 'portrait-primary' }, media)).portrait()).toBeFalse();
    expect(browserDevice(win({ width: 1440, height: 900, type: 'landscape-primary' }, media)).portrait()).toBeFalse();
    // No screen orientation: the media query decides.
    expect(browserDevice(win({ width: 390, height: 844 }, media)).portrait()).toBeTrue();
  });

  it('follows the reduced-motion setting live, with no reload', () => {
    const media = { portrait: false, reduce: false };
    const device = browserDevice(win({ width: 1440, height: 900 }, media));
    expect(device.reducedMotion()).toBeFalse();
    media.reduce = true;
    expect(device.reducedMotion()).toBeTrue();
  });

  it('says a precise pointer from the (pointer: fine) query, live, and none where the browser cannot ask', () => {
    const media = { portrait: false, reduce: false, fine: false };
    const device = browserDevice(win({ width: 1440, height: 900 }, media));
    expect(device.finePointer()).toBeFalse();
    media.fine = true;
    expect(device.finePointer()).toBeTrue();
    expect(browserDevice({ screen: { width: 1440, height: 900 } } as unknown as Window).finePointer()).toBeFalse();
  });
});
