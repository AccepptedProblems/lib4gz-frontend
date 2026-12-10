import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import Phaser from 'phaser';
import { AuthService } from '../../services';
import { CourseLayoutComponent } from '../../components/course/course-layout/course-layout.component';
import { canvasPool } from './look/canvas-pool';
import { freeOpaque, isOpaque, plantOpaque } from './testing/opaque';
import { BROKEN, takeDrawingErrors } from './scenes/guard';
import { SCENE } from './scenes/keys';
import { brokenNotice } from './testing/scene';
import { TangerineFisherComponent } from './tangerine-fisher.component';

/**
 * The contact sheet switch: with `?sheet=1` the host makes no server call at all, no load and
 * no poll, and the game starts straight in the Sheet scene, which marks the page ready. This
 * creates the real Phaser game (Canvas, since the launcher has no WebGL), unlike the host's
 * wiring spec, which stubs it.
 */
describe('TangerineFisherComponent contact sheet', () => {
  const sheetAt = (screen: number): void => window.history.replaceState(null, '', `${window.location.pathname}?sheet=${screen}`);
  const gameOf = (f: ComponentFixture<TangerineFisherComponent>): Phaser.Game => (f.componentInstance as unknown as { game: Phaser.Game }).game;
  async function ready(): Promise<void> {
    const started = Date.now();
    while (document.documentElement.dataset['fisherSheet'] !== 'ready') {
      if (Date.now() - started > 15000) throw new Error('the sheet never said it was ready');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  async function gone(game: Phaser.Game): Promise<void> {
    const started = Date.now();
    while ((game as unknown as { pendingDestroy?: boolean; isBooted: boolean }).pendingDestroy && Date.now() - started < 3000) await new Promise(resolve => setTimeout(resolve, 20));
  }

  let fixture: ComponentFixture<TangerineFisherComponent>;
  let http: HttpTestingController;
  const address = window.location.href;

  beforeEach(() => {
    window.history.replaceState(null, '', `${window.location.pathname}?sheet=1`);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: CourseLayoutComponent, useValue: { courseId: () => 'crs_1', isTeacher: () => true } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'usr_me', name: 'Me' }) } },
      ],
    });
    fixture = TestBed.createComponent(TangerineFisherComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    const game = (fixture.componentInstance as unknown as { game: Phaser.Game | null }).game;
    fixture.destroy();
    // Phaser destroys a game on its next frame: wait for it, so no timer of the game outlives the spec.
    const started = Date.now();
    while ((game as unknown as { pendingDestroy?: boolean } | null)?.pendingDestroy && Date.now() - started < 3000) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    window.history.replaceState(null, '', address);
    delete document.documentElement.dataset['fisherSheet'];
  });

  it('runs the Sheet scene with no HTTP call and marks the page ready', async () => {
    fixture.detectChanges();
    const started = Date.now();
    while (document.documentElement.dataset['fisherSheet'] !== 'ready') {
      if (Date.now() - started > 15000) throw new Error('the sheet never said it was ready');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const game = (fixture.componentInstance as unknown as { game: Phaser.Game }).game;
    expect(game.scene.isActive(SCENE.sheet)).toBeTrue();
    expect(game.scene.getScenes(true).map(s => s.scene.key)).toEqual([SCENE.sheet]);
    http.expectNone(() => true);
    await new Promise(resolve => setTimeout(resolve, 300));
    http.expectNone(() => true);
    http.verify();
  });

  it('stops the real host\'s game, in its own frame loop, at a throw in a step: the notice in its stage, gone when the page goes', async () => {
    const error = spyOn(console, 'error');
    fixture.detectChanges();
    await ready();
    const game = gameOf(fixture);
    const stops = jasmine.createSpy('BROKEN');
    game.events.on(BROKEN, stops);
    game.scene.getScene(SCENE.sheet).time.delayedCall(0, () => { throw new Error('a timer broke'); });
    const started = Date.now();
    while (!brokenNotice() && Date.now() - started < 3000) await new Promise(resolve => setTimeout(resolve, 20));
    expect(brokenNotice()?.parentElement).withContext('in the host\'s stage').toBe(game.canvas.parentElement);
    expect(stops).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(takeDrawingErrors()).toBe(1);
    fixture.destroy();
    await gone(game);
    expect(brokenNotice()).withContext('the page went').toBeNull();
  });

  it('runs the second screen the same way: no HTTP call, the ready mark, the drawings of step 13', async () => {
    sheetAt(2);
    fixture.detectChanges();
    await ready();
    const game = gameOf(fixture);
    expect(game.registry.get('fisherSheetScreen')).toBe(2);
    expect(game.scene.getScenes(true).map(s => s.scene.key)).toEqual([SCENE.sheet]);
    // the sea, the anglers, the hooks, the octopi, the jellyfish and the nets are all there
    expect(game.scene.getScene(SCENE.sheet).children.list.length).toBeGreaterThan(40);
    http.expectNone(() => true);
    await new Promise(resolve => setTimeout(resolve, 300));
    http.expectNone(() => true);
    http.verify();
  });

  it('starts the game so that no canvas it draws on is an opaque one from the pool: the host\'s drop and its transparent config', async () => {
    const pool = canvasPool();
    const free = freeOpaque;
    pool.splice(0, pool.length, ...pool.filter(c => c.parent)); // nothing free to begin with
    // the first host, then its destruction: its canvas goes back to the pool, and must not be an opaque one
    fixture.detectChanges();
    await ready();
    const first = gameOf(fixture);
    fixture.destroy();
    await gone(first);
    delete document.documentElement.dataset['fisherSheet'];
    expect(free().length).withContext('free opaque canvases after the host\'s game was destroyed').toBe(0);
    // other games in the tab, with Phaser's default opaque canvas, destroyed meanwhile: two opaque canvases wait in the pool
    await plantOpaque(2);
    expect(freeOpaque().length).withContext('the premise: opaque canvases wait in the pool').toBeGreaterThanOrEqual(2);
    // the second host drops them before it starts; its game, its baked textures and its names are never opaque
    fixture = TestBed.createComponent(TangerineFisherComponent);
    fixture.detectChanges();
    await ready();
    const second = gameOf(fixture);
    expect(free().length).withContext('free opaque canvases after the second host started').toBe(0);
    expect(isOpaque(second.canvas)).withContext('the game\'s own canvas').toBeFalse();
    const scene = second.scene.getScene(SCENE.sheet);
    const textures = scene.textures.getTextureKeys().filter(k => !k.startsWith('__'));
    expect(textures.length).toBeGreaterThan(20);
    expect(textures.filter(k => isOpaque(scene.textures.get(k).getSourceImage() as HTMLCanvasElement))).toEqual([]);
    const names: Phaser.GameObjects.Text[] = [];
    const walk = (list: Phaser.GameObjects.GameObject[]): void => list.forEach(o => { if (o instanceof Phaser.GameObjects.Text) names.push(o); if (o instanceof Phaser.GameObjects.Container) walk(o.list); });
    walk(scene.children.list);
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter(t => isOpaque(t.canvas)).length).withContext('names with an opaque canvas').toBe(0);
  });
});

/** The scripted rounds: with `?demo=rounds` the host makes no HTTP call and opens no real socket, the room check included. */
describe('TangerineFisherComponent demo of the rounds', () => {
  const address = window.location.href;
  let fixture: ComponentFixture<TangerineFisherComponent> | null = null;

  afterEach(async () => {
    const game = (fixture?.componentInstance as unknown as { game: Phaser.Game | null } | undefined)?.game ?? null;
    fixture?.destroy();
    fixture = null;
    const started = Date.now();
    while ((game as unknown as { pendingDestroy?: boolean } | null)?.pendingDestroy && Date.now() - started < 3000) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    window.history.replaceState(null, '', address);
    delete document.documentElement.dataset['fisherDemo'];
  });

  for (const moment of ['net-play', 'room-closed', 'break', 'menu-player-30', 'hook-two-reveal', 'hook-three-play']) {
    it(`plays ${moment} to its ready mark with no HTTP call and no real socket`, async () => {
      window.history.replaceState(null, '', `${window.location.pathname}?demo=rounds&moment=${moment}`);
      const sockets = spyOn(window, 'WebSocket').and.callFake(() => { throw new Error('a real socket in the demo'); });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(), provideHttpClientTesting(),
          { provide: CourseLayoutComponent, useValue: { courseId: () => 'crs_1', isTeacher: () => false } },
          { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
          { provide: AuthService, useValue: { currentUser: () => ({ id: 'usr_me', name: 'Me' }) } },
        ],
      });
      fixture = TestBed.createComponent(TangerineFisherComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      const started = Date.now();
      while (document.documentElement.dataset['fisherDemo'] !== 'ready') {
        if (Date.now() - started > 15000) throw new Error('the demo never said it was ready');
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const game = (fixture.componentInstance as unknown as { game: Phaser.Game }).game;
      expect(game.scene.isActive(SCENE.round)).toBeTrue();
      // the scripted break goes through the wire's guard like a server's
      const state = (game.scene.getScene(SCENE.round) as unknown as { visit: { live: { state: { phase: string; players: unknown[]; question: { options?: unknown[] } | null } } } }).visit.live.state;
      if (moment === 'break') expect(state.phase).toBe('break');
      if (moment === 'menu-player-30') expect(state.players.length).toBe(30);
      // the scripted questions of two and three answers, nulls and all, go through the wire's guard like a server's
      if (moment === 'hook-two-reveal') expect(state.question?.options).toEqual([null, 'Sai', 'Đúng', null]);
      if (moment === 'hook-three-play') expect(state.question?.options).toEqual(['6', '4', '5', null]);
      http.expectNone(() => true);
      await new Promise(resolve => setTimeout(resolve, 300));
      http.expectNone(() => true);
      http.verify();
      expect(sockets).not.toHaveBeenCalled();
    }, 20_000); // a real Phaser game on the Canvas renderer, booted and played in real time to the script's mark
  }
});
