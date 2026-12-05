import { HttpErrorResponse } from '@angular/common/http';
import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnDestroy, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import Phaser from 'phaser';
import { firstValueFrom, forkJoin, fromEvent, map, Observable, timeout } from 'rxjs';
import { AuthService, FisherService } from '../../services';
import { accessTokenMsLeft, getAccessToken, getRefreshToken } from '../../services/token-store';
import { FisherRanking, FisherRoom } from '../../shared/models';
import { apiErrorMessage } from '../../shared/utils/api-error';
import { CourseLayoutComponent } from '../../components/course/course-layout/course-layout.component';
import { Bridge, BRIDGE_KEY, GameData } from './bridge';
import { C } from './constants';
import { Device, DEVICE_KEY } from './device';
import { TokenResult } from './engine/connection';
import { NET } from './engine/numbers';
import { browserSocket } from './engine/socket';
import { watchFit } from './fit';
import { dropOpaqueCanvases } from './look/canvas-pool';
import { catchSteps } from './scenes/guard';
import { SCENES, SHEET_SCENES } from './scenes/index';
import { DEMO_KEY, SHEET_KEY } from './scenes/keys';
import { DEMO_ROOM, demoIsHost, demoMoment, demoRoomAfterCheck, demoToken, demoUser, demoVisitDeps } from './demo';
import { attachVisits, VisitDeps, Visits } from './visit';

/**
 * The one Angular host of Tangerine Fisher: a theater band the full width of the content area,
 * 16:9, its height capped; the Phaser canvas fits inside it. Every screen is drawn inside the
 * canvas. This component loads data, puts it on the bridge, answers the game's intents and its
 * calls, and keeps the open room fresh while the screen waits for one.
 */
@Component({
  selector: 'app-tangerine-fisher',
  template: '<div #stage class="stage"></div>',
  styles: [
    `:host { display: block }`,
    `.stage { position: relative; width: 100%; aspect-ratio: 16 / 9; max-height: 80vh; overflow: hidden; background: #0b6fa8 }`,
    `.stage canvas { touch-action: none; user-select: none }`,
  ],
})
export class TangerineFisherComponent implements AfterViewInit, OnDestroy {
  private readonly stage = viewChild.required<ElementRef<HTMLDivElement>>('stage');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly layout = inject(CourseLayoutComponent);
  private readonly fisher = inject(FisherService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  private game: Phaser.Game | null = null;
  /** Stops refitting the canvas to its stage. */
  private stopFit: () => void = () => undefined;
  /** Set by ngOnDestroy; a game whose font finished loading after that is never created. */
  private destroyed = false;
  private bridge!: Bridge;
  /** The poll for the open room; set only while a screen waits for one. */
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Counts writes of `data.room`; a refresh whose ask was overtaken by another write is dropped. */
  private roomWrites = 0;
  /** Counts `refreshRoom` asks; only the latest one's answer is written. */
  private roomAsks = 0;
  /** Counts `refreshFinished` asks and writes of `data.finished`, the same way: a retry's load overtakes an older ask. */
  private finishedAsks = 0;
  private finishedWrites = 0;
  /** `?demo=rounds&moment=…`: a scripted game on a fake socket, for pictures of the rounds; no server call at all. */
  private readonly demo = demoMoment(window.location.search);
  /** The game's visits to a room: the host closes the one in hand when the page goes, before the game is destroyed. */
  private readonly visits = new Visits(this.demo ? demoVisitDeps(this.demo) : browserVisitDeps());
  /** How the device is held and whether its person asked for less motion: the game reads it every frame. */
  readonly device: Device = browserDevice();

  ngAfterViewInit(): void {
    const user = this.authService.currentUser();
    this.bridge = new Bridge({
      loading: true,
      error: null,
      user: { id: user?.id ?? '', name: user?.name ?? '' },
      teaches: this.layout.isTeacher(),
      quizzes: [],
      finished: [],
      room: null,
    }, {
      openRoom: quizId => this.zone.run(() => this.openRoom(quizId)),
      closeRoom: roomId => this.zone.run(() => this.closeRoom(roomId)),
      ranking: roomId => this.zone.run(() => this.ranking(roomId)),
      liveToken: force => this.zone.run(() => this.liveToken(force)),
    });
    this.bridge.onIntent('retry', () => this.zone.run(() => this.load()));
    this.bridge.onIntent('refreshRoom', () => this.zone.run(() => this.refreshRoom()));
    this.bridge.onIntent('refreshFinished', () => this.zone.run(() => this.refreshFinished()));
    this.bridge.onIntent('editQuizzes', () => this.zone.run(() => this.editQuizzes()));
    this.bridge.onIntent('signIn', () => this.zone.run(() => void this.router.navigate(['/login'])));
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncPoll());

    const demo = this.demo;
    if (demo) {
      // The rounds on a scripted socket: no load, no poll, no call of any kind; Boot goes straight to the lobby.
      this.bridge = new Bridge({
        loading: false, error: null, user: demoUser(demo), teaches: demoIsHost(demo), quizzes: [], finished: [], room: DEMO_ROOM,
      }, {
        openRoom: () => Promise.reject('Not in the demo.'),
        closeRoom: () => Promise.reject('Not in the demo.'),
        ranking: () => Promise.reject('Not in the demo.'),
        liveToken: () => Promise.resolve(demoToken(demo)),
      });
      const bridge = this.bridge;
      bridge.onIntent('refreshRoom', () => bridge.set({ room: demoRoomAfterCheck(demo) }));
      bridge.onIntent('signIn', () => undefined);
      this.startGame(this.bridge, 0, true);
      return;
    }
    const sheet = sheetScreen();
    if (sheet) {
      // The contact sheet: no load, no poll, no call of any kind. `loading` stays true, which is
      // all the poll needs to never start, and nothing else makes a request.
      this.startGame(this.bridge, sheet);
      return;
    }
    this.startGame(this.bridge, 0);

    this.load();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.visits.dispose();
    this.syncPoll();
    this.stopFit();
    this.game?.destroy(true);
    this.game = null;
    this.bridge?.destroy();
  }

  /** Creates the Phaser game outside the zone once the fonts have loaded. */
  private startGame(bridge: Bridge, sheet: 0 | 1 | 2, demo = false): void {
    const ratio = Math.min(window.devicePixelRatio || 1, C.ui.maxPixelRatio);
    this.zone.runOutsideAngular(() => {
      // The canvas measures text with whatever font is registered when the game boots, so the
      // typefaces load first. A failed load still boots the game, on the fallback stack.
      void loadFonts().then(() => {
        if (this.destroyed) return;
        dropOpaqueCanvases();
        this.game = new Phaser.Game({
          type: Phaser.AUTO,
          // Never an opaque game canvas: it would go back to Phaser's canvas pool opaque for good.
          transparent: true,
          audio: { noAudio: true },
          parent: this.stage().nativeElement,
          width: Math.round(C.ui.stage.w * ratio),
          height: Math.round(C.ui.stage.h * ratio),
          backgroundColor: C.ui.colors.seaBottom,
          scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, expandParent: false },
          callbacks: { preBoot: game => { game.registry.set(BRIDGE_KEY, bridge); game.registry.set(SHEET_KEY, sheet); game.registry.set(DEMO_KEY, demo); game.registry.set(DEVICE_KEY, this.device); attachVisits(game, this.visits); } },
          // The sheet is captured as a picture, which a WebGL canvas gives only if it keeps its buffer.
          render: { preserveDrawingBuffer: sheet > 0 || demo },
          scene: sheet > 0 ? SHEET_SCENES : SCENES,
        });
        // before the textures are ready, when the loop takes the step: a throw anywhere in it stops the game under a notice
        catchSteps(this.game);
        // Phaser alone leaves the canvas a size behind after a turn of the phone (`fit.ts`)
        this.stopFit = watchFit(this.stage().nativeElement, this.game);
      });
    });
  }

  /**
   * Reads the open room once and writes it, a room or null, to the bridge, unless another write of the room or a
   * later ask came in meanwhile: a visit's room check asks after it began and must not take an older ask's answer.
   * A failed ask is ignored.
   */
  private refreshRoom(): void {
    const writes = this.roomWrites;
    const ask = ++this.roomAsks;
    this.fisher
      .openRoomOf(this.layout.courseId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: ({ room }) => { if (this.roomWrites === writes && this.roomAsks === ask) this.put({ room }); }, error: () => undefined });
  }

  /**
   * A teacher's finished games, read again: only the latest ask's answer is written, and only if nothing else wrote the
   * list meanwhile (a retry's load). A failed ask is ignored.
   */
  private refreshFinished(): void {
    if (!this.layout.isTeacher()) return;
    const ask = ++this.finishedAsks;
    const writes = this.finishedWrites;
    this.fisher
      .listFinished(this.layout.courseId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: finished => { if (this.finishedAsks === ask && this.finishedWrites === writes) this.put({ finished }); }, error: () => undefined });
  }

  /** Leaves the game for the course's quiz page. */
  private editQuizzes(): void {
    void this.router.navigate(['/course', this.layout.courseId(), 'manage', 'fisher-quizzes']);
  }

  /**
   * The first load: a teacher's quizzes, the course's finished games and the open room; a
   * student's open room alone. A failure shows Boot's error with Retry.
   */
  private load(): void {
    this.put({ loading: true, error: null });
    const courseId = this.layout.courseId();
    const teaches = this.layout.isTeacher();
    const room = this.fisher.openRoomOf(courseId).pipe(map(open => open.room));
    const loaded: Observable<Pick<GameData, 'quizzes' | 'finished' | 'room'>> = teaches
      ? forkJoin({ quizzes: this.fisher.listQuizzes(courseId), finished: this.fisher.listFinished(courseId), room })
      : room.pipe(map(room => ({ quizzes: [], finished: [], room })));
    loaded.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => this.put({ loading: false, teaches, ...data }),
      error: err => this.put({ loading: false, error: apiErrorMessage(err, 'Could not load the game.') }),
    });
  }

  /** Puts `patch` on the bridge, then starts or stops the poll to match. */
  private put(patch: Partial<GameData>): void {
    if ('room' in patch) this.roomWrites++;
    if ('finished' in patch) this.finishedWrites++;
    this.bridge.set(patch);
    this.syncPoll();
  }

  /**
   * The poll runs only while the first load is done and well, no room shows and the tab is
   * visible; it stops when a room appears, when the tab hides and when the host is destroyed.
   */
  private syncPoll(): void {
    const data = this.bridge?.data;
    const wanted = !this.destroyed && !!data && !data.loading && !data.error && data.room === null && document.visibilityState === 'visible';
    if (wanted && this.timer === null) {
      this.timer = setInterval(() => this.pollRoom(), C.net.pollMs);
    } else if (!wanted && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Asks for the open room again. A failure is ignored: the next tick asks once more. */
  private pollRoom(): void {
    this.fisher
      .openRoomOf(this.layout.courseId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ room }) => {
          if (room && this.bridge.data.room === null) this.put({ room });
        },
        error: () => undefined,
      });
  }

  /** Opens a room on a quiz within `C.net.openMs`. Rejects with the server's own text for a 4xx or 503, otherwise a fixed line. */
  private openRoom(quizId: string): Promise<FisherRoom> {
    const call = this.fisher.openRoom(this.layout.courseId(), quizId).pipe(timeout(C.net.openMs));
    return firstValueFrom(call).then(
      room => {
        this.put({ room });
        return room;
      },
      err => Promise.reject(apiErrorMessage(err, 'The room could not open. Check your connection and try again.')),
    );
  }

  /**
   * The live connection's token, by the HTTP interceptor's rule: the stored token while it has more than
   * `NET.renewWithinMs` left (or, in a session from before refresh tokens, while it has any time left), else
   * `refreshSession` first. `force` renews whatever is left: the server refused the last one. A refusal of the
   * renewal (401) is the end of the sign-in; any other failure is a passing one. Never rejects.
   */
  private liveToken(force: boolean): Promise<TokenResult> {
    const token = getAccessToken();
    const left = accessTokenMsLeft();
    if (!force && token && (left > NET.renewWithinMs || (!getRefreshToken() && left > 0))) {
      return Promise.resolve({ kind: 'token', token });
    }
    return firstValueFrom(this.authService.refreshSession()).then(
      // Another tab may have renewed first, so the token comes from storage, never from the reply.
      (): TokenResult => {
        const renewed = getAccessToken();
        return renewed ? { kind: 'token', token: renewed } : { kind: 'signed-out' };
      },
      (err: unknown): TokenResult => (err instanceof HttpErrorResponse && err.status === 401 ? { kind: 'signed-out' } : { kind: 'failed' }),
    );
  }

  /** Reads a finished game's saved ranking within `C.net.rankingMs`. Rejects like `openRoom`. */
  private ranking(roomId: string): Promise<FisherRanking> {
    const call = this.fisher.ranking(this.layout.courseId(), roomId).pipe(timeout(C.net.rankingMs));
    return firstValueFrom(call).catch(err => Promise.reject(apiErrorMessage(err, 'The ranking could not load. Check your connection and try again.')));
  }

  /** Closes a room within `C.net.closeMs`. Rejects like `openRoom`. */
  private closeRoom(roomId: string): Promise<void> {
    const call = this.fisher.closeRoom(this.layout.courseId(), roomId).pipe(timeout(C.net.closeMs));
    return firstValueFrom(call).then(
      () => this.put({ room: null }),
      err => Promise.reject(apiErrorMessage(err, 'The room could not close. Check your connection and try again.')),
    );
  }
}

/**
 * What a visit to a room takes from the browser: its socket, its monotonic clock, its timers and the tab's
 * visibility. The timers run outside Angular's zone, where the game runs.
 */
function browserVisitDeps(): VisitDeps {
  return {
    socket: browserSocket,
    now: () => performance.now(),
    after: (ms, fn) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    hidden: () => document.visibilityState === 'hidden',
    onVisible: fn => {
      const changed = (): void => { if (document.visibilityState === 'visible') fn(); };
      document.addEventListener('visibilitychange', changed);
      return () => document.removeEventListener('visibilitychange', changed);
    },
  };
}

/**
 * The device as the browser tells it, read live on every call. Upright means a phone (its screen's short side under
 * 600 px) held upright by the screen's own orientation, which a keyboard opening never changes; where that is not
 * known, the orientation media query, which a keyboard does not flip on the phones that lack it (iOS before 16.4
 * resizes no layout for its keyboard). Tablets and computers are never covered.
 */
export function browserDevice(win: Window = window): Device {
  const query = (q: string): MediaQueryList | null => (typeof win.matchMedia === 'function' ? win.matchMedia(q) : null);
  const upright = query('(orientation: portrait)');
  const less = query('(prefers-reduced-motion: reduce)');
  return {
    portrait: () => {
      const screen = win.screen;
      if (!screen || Math.min(screen.width, screen.height) >= C.ui.phoneMaxPx) return false;
      const type = screen.orientation?.type;
      if (type) return type.startsWith('portrait');
      return upright?.matches ?? false;
    },
    reducedMotion: () => less?.matches ?? false,
    reload: () => win.location.reload(),
  };
}

/** 1 or 2 when the address carries `?sheet=1` or `?sheet=2`: a screen of the contact sheet, which makes no server call; else 0. */
function sheetScreen(): 0 | 1 | 2 {
  const screen = new URLSearchParams(window.location.search).get('sheet');
  return screen === '1' ? 1 : screen === '2' ? 2 : 0;
}

/** Open Sans's subset files in `public/fonts/` and the characters each covers (Fontsource's ranges). */
const READ_SUBSETS: readonly [string, string][] = [
  ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
  ['latin-ext', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['vietnamese', 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB'],
];

/**
 * Registers the game's typefaces from `public/fonts/`: Oswald, and Open Sans for typed text.
 * Resolves either way: offline, or in a browser without `FontFace`, the canvas falls back to the
 * rest of each stack.
 */
function loadFonts(): Promise<void> {
  if (typeof FontFace === 'undefined') return Promise.resolve();
  return Promise.all([
    loadFace(C.ui.font.family, '/fonts/oswald-variable.woff2', { weight: '200 700' }),
    ...READ_SUBSETS.map(([subset, unicodeRange]) =>
      loadFace(C.ui.read.family, `/fonts/open-sans-${subset}.woff2`, { weight: '300 800', unicodeRange })),
  ]).then(() => undefined);
}

function loadFace(family: string, url: string, descriptors: FontFaceDescriptors): Promise<void> {
  let face: FontFace;
  try {
    face = new FontFace(family, `url(${url})`, descriptors);
  } catch {
    return Promise.resolve();
  }
  return face.load().then(
    loaded => { (document.fonts as unknown as Set<FontFace>).add(loaded); }, // `add` is typed in dom.iterable, which tsconfig does not list
    () => undefined,
  );
}
