import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
import { finishedGame, quiz, room } from './testing/fakes';
import { VisitDeps, Visits } from './visit';

const GAME = `${environment.apiUrl}/v1/courses/crs_1/games/tangerine-fisher`;
const OPEN = `${GAME}/rooms/open`;

/** The host's one private member the spec needs: the bridge it builds in `ngAfterViewInit`. */
interface Host {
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

  it('loads a teacher\'s quizzes, finished games and open room together', fakeAsync(() => {
    init();
    expect(host.bridge.data.loading).toBeTrue();
    expect(host.bridge.data.user).toEqual({ id: 'usr_me', name: 'Me' });
    http.expectOne(`${GAME}/quizzes`).flush([quiz(1)]);
    http.expectOne(`${GAME}/rooms/finished`).flush([finishedGame(1)]);
    http.expectOne(OPEN).flush({ room: null });
    expect(host.bridge.data.loading).toBeFalse();
    expect(host.bridge.data.teaches).toBeTrue();
    expect(host.bridge.data.quizzes.map(q => q.id)).toEqual(['fqz_1']);
    expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1']);
    expect(host.bridge.data.room).toBeNull();
    fixture.destroy();
  }));

  it('loads only the open room for a student', fakeAsync(() => {
    loaded(room('usr_t'));
    expect(host.bridge.data.teaches).toBeFalse();
    expect(host.bridge.data.room?.id).toBe('fgm_open');
    expect(host.bridge.data.quizzes).toEqual([]);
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

  describe('the refreshFinished intent', () => {
    /** A teacher's first load, with `n` finished games. */
    function teacherLoaded(n: number): void {
      init();
      http.expectOne(`${GAME}/quizzes`).flush([quiz(1)]);
      http.expectOne(`${GAME}/rooms/finished`).flush(Array.from({ length: n }, (_, i) => finishedGame(i + 1)));
      http.expectOne(OPEN).flush({ room: null });
    }

    it('reads a teacher\'s finished games again and writes the latest ask\'s answer, so Home after a game lists it', fakeAsync(() => {
      teacherLoaded(0);
      expect(host.bridge.data.finished).toEqual([]);
      host.bridge.intent('refreshFinished');
      host.bridge.intent('refreshFinished');
      const [older, newer] = http.match(`${GAME}/rooms/finished`);
      newer.flush([finishedGame(1), finishedGame(2)]);
      older.flush([]);
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2']);
      host.bridge.intent('refreshFinished');
      http.expectOne(`${GAME}/rooms/finished`).flush('boom', { status: 500, statusText: 'Server Error' });
      expect(host.bridge.data.finished.length).toBe(2); // a failed ask keeps the list
      expect(host.bridge.data.error).toBeNull();
      fixture.destroy();
    }));

    it('drops an older ask\'s answer that lands after a retry loaded the list', fakeAsync(() => {
      teacherLoaded(0);
      host.bridge.intent('refreshFinished');
      const older = http.expectOne(`${GAME}/rooms/finished`);
      host.bridge.intent('retry');
      http.expectOne(`${GAME}/quizzes`).flush([quiz(1)]);
      http.expectOne(`${GAME}/rooms/finished`).flush([finishedGame(1), finishedGame(2)]);
      http.expectOne(OPEN).flush({ room: null });
      older.flush([]);
      expect(host.bridge.data.finished.map(g => g.id)).toEqual(['fgm_1', 'fgm_2']);
      fixture.destroy();
    }));

    it('asks nothing for a student', fakeAsync(() => {
      loaded(room('usr_t'));
      host.bridge.intent('refreshFinished');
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
      expect(net.last.sent[0]).toEqual({ t: 'auth', token: 'acc2' });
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
  function win(screen: { width: number; height: number; type?: string }, media: { portrait: boolean; reduce: boolean }): Window {
    const live = (q: string): MediaQueryList => ({
      get matches(): boolean { return q.includes('portrait') ? media.portrait : media.reduce; },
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
});
