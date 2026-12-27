import Phaser from 'phaser';
import { bridgeOf, GameData, RaceQuestion } from '../bridge';
import {
  createEngineSound, EngineSound, playCatch, playChime, playFanfare, playLapTone, playPop, playSquirt, playStreakLost, playToss, playWhoosh,
  setEngineSpeed, stopEngineSound,
} from '../engine/audio';
import { C } from '../engine/constants';
import { applyBoost, applyTrap, BoostKind, boostKind, createRace, hudState, isDouble, LOCAL_RACER, Race, RaceEvent, step } from '../engine/race';
import { answerStreak, createStreak, Streak, StreakChange, Tier, tierOf } from '../engine/streak';
import { characterOf, kartOf } from '../look/catalogue';
import { Balloons } from '../render/balloons';
import { hasWebGL, Mode7Camera, Mode7View, NO_WEBGL } from '../render/mode7';
import { Props } from '../render/props';
import { RoadOverlay } from '../render/road-overlay';
import { Skyline } from '../render/skyline';
import { createTrackTexture, TrackTexture } from '../render/track-texture';
import { nearest, wrapAngle } from '../track/geometry';
import { LAP } from '../track/lap';
import { TEST_TRACK } from '../track/test-track';
import { AnswerChecker, Verdict } from './answer-checker';
import { Crackle } from './crackle';
import { perfectRace, RaceOutcome, RaceStart, ScopeChoice } from './data';
import { DEPTH } from './depth';
import { RaceFx } from './fx';
import { Hud } from './hud';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { QuestionPanel } from './question-panel';
import { RaceKart } from './race-kart';
import { RaceKeys, setupRaceInput } from './race-input';
import { Splash } from './splash';
import { RaceWeather } from './weather';
import { button, label, panel, roundButton, setupStage, wrapText } from './widgets';

const UI = C.ui;
const FX = UI.fx;
const STREAK = UI.streak;
const W = UI.stage.w;
const H = UI.stage.h;

/** The caller's place on the board before the race: their best time, and their rank when they are among the best. */
function standing(data: GameData): RaceOutcome['before'] {
  const mine = data.leaderboard?.mine;
  if (!mine) return null;
  const at = data.leaderboard!.rows.findIndex((row) => row.userId === mine.userId);
  return { bestMs: mine.finishMs, rank: at < 0 ? null : at + 1 };
}

/** The answer awaiting its verdict: for that showing of its question, first sent at race time `atMs`. */
interface Asked { question: RaceQuestion; choice: number | null; elapsedMs: number | undefined; showing: object; atMs: number; resent: boolean }

/**
 * The race: the engine stepped every frame, the track seen through the mode 7 view from
 * behind the kart (`race-kart.ts`), the balloons placed by projection, the countdown, the HUD
 * (`hud.ts`), the question (`question-panel.ts`), Splash after every answer (`splash.ts`), the
 * streak's gauge, flame, sounds, weather (`weather.ts`) and lightning, and the shouts, speed
 * streaks and wrong answer's card (`fx.ts`). The keys and the held halves of the stage are
 * wired in `race-input.ts`; Escape twice leaves, and so does the leave button, after asking,
 * while the race runs on. The questions are the server's deal, in its order, one per row of
 * balloons until they run out. An answer goes to the race's `AnswerChecker` and its outcome
 * waits for the verdict, asked again and then given up on race time (`C.answer`). Without WebGL
 * only one line of text shows.
 */
export class RaceScene extends Phaser.Scene {
  private choice!: ScopeChoice;
  private raceId = '';
  private race!: Race;
  private phase: 'countdown' | 'racing' | 'done' = 'countdown';
  private playable = false;
  private calm = false;

  private view: Mode7View | null = null;
  private skyline: Skyline | null = null;
  private props: Props | null = null;
  private roadOverlay: RoadOverlay | null = null;
  private texture!: TrackTexture;
  private cam!: Mode7Camera;
  private balloons: Balloons | null = null;
  private weather: RaceWeather | null = null;
  private kart!: RaceKart;
  private freeAtMs: number | null = null; // race time the last trap ended, for the bubble's fade
  private trapped = false; // whether the last racing frame had a trap, so its end is seen
  private crackle!: Crackle;
  private hud!: Hud;
  private fx!: RaceFx;
  private panel!: QuestionPanel;
  private splash!: Splash;
  private leaving: Phaser.GameObjects.Container | null = null;

  private keys!: RaceKeys;
  private pointerSteer = 0;
  private lastEscapeMs = -Infinity;

  private questions: RaceQuestion[] = [];
  private dealt = 0; // the next deck position to open
  private correctCount = 0;
  private wrongCount = 0;
  private missed: RaceQuestion[] = [];
  private streak: Streak = createStreak();
  private broken = false; // the last answer ended a streak
  private before: RaceOutcome['before'] = null;
  private checker!: AnswerChecker;
  private asked: Asked | null = null;

  private hum: EngineSound | null = null;

  constructor() {
    super(SCENE.race);
  }

  init({ choice, race }: RaceStart): void {
    this.choice = choice;
    this.raceId = race.raceId;
    this.questions = race.questions;
    this.dealt = 0;
    this.correctCount = 0;
    this.wrongCount = 0;
    this.missed = [];
    this.streak = createStreak();
    this.broken = false;
    this.checker = choice.checker;
    this.asked = null;
    this.phase = 'countdown';
    this.view = null;
    this.pointerSteer = 0;
    this.lastEscapeMs = -Infinity;
    this.trapped = false;
    this.freeAtMs = null;
    this.leaving = null;
  }

  create(): void {
    setupStage(this);
    const data = bridgeOf(this).data;
    const trackDef = data.track === 'test' ? TEST_TRACK : LAP;
    this.race = createRace({ track: trackDef, laps: C.laps, racers: [{ id: LOCAL_RACER, appearance: data.look }] });
    this.before = standing(data);
    this.playable = hasWebGL(this);
    this.calm = reducedMotion();
    this.panel = new QuestionPanel(this, (i) => this.answer(i));
    this.splash = new Splash(this, this.calm);

    if (!this.playable) {
      roundButton(this, UI.stage.w - 57, 48, 'Leave', 'close', () => this.quit());
      wrapText(this, W / 2, H / 2, NO_WEBGL, W - 4 * UI.pad, { color: UI.colors.danger });
      return;
    }

    this.texture = createTrackTexture(this, `track-${data.track ?? 'lap'}`, this.race.built);
    this.view = new Mode7View(this, this.texture);
    this.view.shader.setDepth(DEPTH.ground);
    const me = this.race.racers[0];
    this.cam = { x: me.x - C.camera.back, y: me.y, yaw: me.heading, height: C.camera.height, pitch: (C.camera.pitchDeg * Math.PI) / 180, fovDeg: C.camera.fovDeg };
    this.skyline = new Skyline(this, DEPTH.ground + 1);
    this.skyline.setYaw(this.cam.yaw);
    this.props = new Props(this, this.race.built, DEPTH.world);
    this.roadOverlay = new RoadOverlay(this, this.race.built, DEPTH.ground + 0.5);
    this.balloons = new Balloons(this, this.race.boxes, DEPTH.world, this.calm);
    this.weather = new RaceWeather({ view: this.view, skyline: this.skyline, props: this.props, overlay: this.roadOverlay });
    this.kart = new RaceKart(this, characterOf(data.look.characterId), kartOf(data.look.kartId), this.calm);
    this.crackle = new Crackle(this, this.calm);
    this.fx = new RaceFx(this, this.calm);
    this.hud = new Hud(this, data.leaderboard?.mine?.finishMs, this.calm, { sound: () => this.toggleSound(), leave: () => this.askLeave() });

    this.setupInput();
    this.fx.countdown(() => { this.phase = 'racing'; });
    this.placeWorld();
    this.hud.draw(hudState(this.race, LOCAL_RACER), 0);
    // On shutdown the display list is already gone, so only the audio is stopped here, never a label.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.stopAudio());
  }

  override update(_time: number, delta: number): void {
    if (!this.playable || this.phase === 'done') return;
    const dt = Math.min(delta / 1000, C.maxStepS);
    let events: RaceEvent[] = [];
    if (this.phase === 'racing') {
      events = step(this.race, dt, { steer: this.pointerSteer || this.keys.steer() });
      this.tickFeedback(delta);
    }
    this.followKart(dt);
    this.placeWorld();
    this.splash.tick(this.race.elapsedMs, this.kart.middle()); // after placeWorld: the bubble or the bottle flies to where the kart is drawn now
    const hud = hudState(this.race, LOCAL_RACER);
    this.hud.draw(hud, this.lapProgress());
    this.hud.setSlim(this.panel.wide);
    this.hud.gauge.show(this.streak.count, this.broken);
    if (this.hum) {
      const tier = tierOf(this.streak.count);
      const semitones = tier ? STREAK.tiers[tier].hum : 0;
      setEngineSpeed(this.hum, (this.race.racers[0].speed / C.kart.topSpeed) * hud.speed * 2 ** (semitones / 12));
    }
    this.handleEvents(events);
    // After the events: a countdown that runs out in the finishing frame must not count as
    // wrong, since the finish closes an open question neither way.
    if (this.phase === 'racing') {
      this.chase();
      this.panel.tick(this.race.elapsedMs);
    }
  }

  /** Engine events of one frame. Public so the flow spec can force a finish. */
  handleEvents(events: RaceEvent[]): void {
    for (const event of events) {
      if (event.type === 'item' && event.kind === 'question') {
        // A deal shorter than the race runs out: the boxes left open nothing.
        const next = this.questions[this.dealt];
        if (next && !this.panel.question && this.phase === 'racing') {
          this.dealt++;
          this.openQuestion(next);
        }
      } else if (event.type === 'lap') {
        this.lapFlip(event.lap);
        if (this.hum) playLapTone(this.hum.ctx);
      } else if (event.type === 'finish') {
        this.panel.close(); // a question still open at the line, or still waiting for its verdict, counts neither way
        this.phase = 'done';
        // The best streak rides only in the scene data to Result: the server's result payload has
        // no field for it, so `finished` below leaves it out.
        const outcome: RaceOutcome = {
          choice: this.choice, raceId: this.raceId, finishMs: event.finishMs, correctCount: this.correctCount, wrongCount: this.wrongCount, missed: this.missed,
          bestStreak: this.streak.best, before: this.before,
        };
        if (this.hum) playFanfare(this.hum.ctx, perfectRace(outcome));
        // Once per finish; the host sends it once no answer call is out, then refreshes the board.
        bridgeOf(this).intent('finished', { scope: this.choice.scope, raceId: this.raceId, finishMs: outcome.finishMs });
        this.scene.start(SCENE.result, outcome);
        return;
      }
    }
  }

  quit(): void {
    this.scene.start(SCENE.ready, this.choice);
  }

  /** Asks before leaving, on a small card over the running race: the question's countdown must not be stoppable. */
  private askLeave(): void {
    if (this.leaving) return;
    const [w, h, x, y] = [384, 168, W / 2, H / 2];
    const close = (): void => {
      this.leaving?.destroy();
      this.leaving = null;
    };
    const veil = this.add.rectangle(x, y, W, H, UI.colors.ink, 0.35).setInteractive();
    const keep = button(this, x, y + 34, 'Keep racing', close, { primary: true });
    const go = button(this, x, y + 34, 'Leave', () => this.quit());
    const left = x - (keep.w + 12 + go.w) / 2;
    keep.setX(left + keep.w / 2);
    go.setX(left + keep.w + 12 + go.w / 2);
    this.leaving = this.add.container(0, 0, [
      veil, panel(this, x - w / 2, y - h / 2, w, h),
      label(this, x, y - 50, 'Leave this race?', { size: 21, display: true, weight: UI.font.heavy }),
      label(this, x, y - 18, 'The race goes on. If you leave, it does not count.', { size: 14, color: UI.colors.muted }),
      keep, go,
    ]).setDepth(DEPTH.shout + 10);
  }

  // ── Input ──

  private setupInput(): void {
    this.keys = setupRaceInput(this, {
      steer: (value) => { this.pointerSteer = value; },
      answer: (i) => {
        const question = this.panel.question;
        if (question && i < question.options.length) this.answer(i);
      },
      escape: () => {
        const now = this.race.elapsedMs;
        if (now - this.lastEscapeMs < UI.escapeTwiceMs) this.quit();
        this.lastEscapeMs = now;
      },
    });
  }

  // ── Sound ──

  private toggleSound(): void {
    this.setSound(!this.hum);
  }

  /** Call from a pointer handler: audio starts only on a user gesture. Reuses Phaser's context when it has one. */
  private setSound(on: boolean): void {
    if (on && !this.hum) {
      const context = (this.sound as unknown as { context?: AudioContext }).context;
      this.hum = createEngineSound(context);
    } else if (!on) {
      this.stopAudio();
    }
    this.hud?.setSound(!!this.hum);
  }

  /** Stops the hum; safe after the scene's objects are gone. */
  private stopAudio(): void {
    if (!this.hum) return;
    stopEngineSound(this.hum);
    this.hum = null;
  }

  // ── View ──

  /** The eye sits behind and above the kart and swings after its heading with a short lag. */
  private followKart(dt: number): void {
    const me = this.race.racers[0];
    const c = this.cam;
    c.yaw += wrapAngle(me.heading - c.yaw) * (1 - Math.exp(-dt / C.camera.headingTau));
    c.x = me.x - Math.cos(c.yaw) * C.camera.back;
    c.y = me.y - Math.sin(c.yaw) * C.camera.back;
    this.view?.setCamera(c);
    this.skyline?.setYaw(c.yaw);
  }

  private placeWorld(): void {
    const view = this.view;
    if (!view) return;
    const now = this.race.elapsedMs;
    const tier = tierOf(this.streak.count);
    this.balloons?.update(view, now, tier === 'lightning');
    this.props?.update(view, this.cam);
    this.roadOverlay?.update(this.cam);

    const me = this.race.racers[0];
    const p = view.project(me);
    if (!p || tier !== 'lightning') this.crackle.hide();
    if (!p) {
      this.kart.hide();
      return;
    }
    // The camera follows the heading with a lag, so in a right turn `rel` is how far the kart turns ahead of it on screen and it leans that way.
    const rel = wrapAngle(me.heading - this.cam.yaw);
    const boosted = me.effects.some((e) => e.type === 'boost');
    const trapped = me.effects.some((e) => e.type === 'trap');
    const s = C.kart.width * p.scale * UI.kart.behindScale;
    this.kart.show({
      x: p.x, y: p.y - this.fx.jolt.lurch, s, tilt: rel * UI.kart.leanTilt, nowMs: now,
      flame: boosted ? (isDouble(me) ? FX.flame.double : FX.flame.boost) : tier ? STREAK.tiers[tier].flame : 0,
      held: trapped ? 1 : this.freeAtMs === null ? 0 : Math.max(0, 1 - (now - this.freeAtMs) / UI.splash.hold.fadeMs),
    });
    if (tier === 'lightning') {
      const middle = this.kart.middle();
      this.crackle.show(middle.x, middle.y, s, now, this.kart.depth + 0.002);
    }
  }

  /** How far through its lap the kart is, 0 to 1. */
  private lapProgress(): number {
    const me = this.race.racers[0];
    return nearest(this.race.built.track, me).d / this.race.built.track.length;
  }

  // ── Feedback ──

  /** Per frame while racing: the trap's end (its bubble starts to fade), the boost's streaks and the weather. */
  private tickFeedback(dtMs: number): void {
    const me = this.race.racers[0];
    const trapped = me.effects.some((e) => e.type === 'trap');
    if (this.trapped && !trapped) this.freeAtMs = this.race.elapsedMs;
    this.trapped = trapped;
    this.fx.setBoosting(me.effects.some((e) => e.type === 'boost'));
    this.fx.tick(this.race.elapsedMs);
    this.weather?.tick(tierOf(this.streak.count), dtMs);
  }

  private lapFlip(lap: number): void {
    if (!this.playable) return;
    if (!this.panel.question) this.fx.shout(lap === C.laps ? 'Last lap' : `Lap ${lap}`, '', UI.colors.onDark);
    this.hud.lapFlip();
  }

  // ── Questions ──

  private openQuestion(question: RaceQuestion): void {
    this.fx?.clearWrong();
    this.fx?.clearShout();
    this.panel.show(question, this.race.elapsedMs);
  }

  /**
   * A card, a number key, or the countdown run out (`null`): the panel locks, the countdown
   * stops and the checker is asked. Nothing else happens until its verdict, which `verdict`
   * takes only while that very showing of the question is still open and the scene is up:
   * closing the panel (the finish, a restart, or the void at the deadline) makes a late
   * verdict do nothing, so the first of two replies wins. A checker that throws or rejects
   * gives nothing; the deadline (`chase`) decides.
   */
  private answer(index: number | null): void {
    const question = this.panel.question;
    const showing = this.panel.showing;
    if (!question || !showing || this.panel.locked) return;
    const elapsedMs = index === null ? undefined : this.panel.usedMs(this.race.elapsedMs); // the first attempt's value, kept in `asked` for the resend
    this.panel.lock(index);
    if (this.playable) this.splash.start(this.race.elapsedMs); // she comes at the press and waits for the verdict
    this.asked = { question, choice: index, elapsedMs, showing, atMs: this.race.elapsedMs, resent: false };
    this.ask(this.asked);
  }

  /** One attempt at the checker for `asked`. */
  private ask({ question, choice, elapsedMs, showing }: Asked): void {
    const settle = (verdict: Verdict): void => {
      if (!this.sys.isActive() || this.panel.showing !== showing) return;
      this.verdict(question, verdict);
    };
    Promise.resolve().then(() => this.checker.check(this.raceId, question, choice, elapsedMs)).then(settle, () => undefined);
  }

  /**
   * Each racing frame, on race time: no verdict by `C.answer.checkingMs` shows "Checking…" on
   * the board, none by `resendMs` asks once more, none by `voidMs` voids the question.
   */
  private chase(): void {
    const asked = this.asked;
    if (!asked || this.panel.showing !== asked.showing) return;
    const waited = this.race.elapsedMs - asked.atMs;
    if (waited >= C.answer.checkingMs) this.panel.checking(this.race.elapsedMs);
    if (waited >= C.answer.voidMs) this.verdict(asked.question, 'void');
    else if (!asked.resent && waited >= C.answer.resendMs) {
      asked.resent = true;
      this.ask(asked);
    }
  }

  /**
   * The checker's verdict closes the question. A void one does nothing else. Otherwise it
   * counts, and the streak counts now, not at the landing: its chime and gauge are the
   * player's feedback on the answer just judged. Then Splash, who came at the press, throws:
   * a right answer's boost starts when her bottle lands, a wrong one traps the kart when her
   * bubble closes round it, both on race time (`splash.ts`, `C.splash`); a void sends her
   * away. Whether a boost runs is read here, after the press landed any throw still in flight,
   * and decides a Double Boost. Without WebGL nothing is drawn and nothing more happens.
   */
  private verdict(question: RaceQuestion, verdict: Verdict): void {
    this.panel.close();
    const asked = this.asked;
    this.asked = null;
    if (verdict === 'void') {
      if (this.playable) this.splash.leave(this.race.elapsedMs);
      return;
    }
    const right = verdict === 'right';
    const choice = asked?.choice ?? null;
    if (right) this.correctCount++;
    else {
      this.wrongCount++;
      this.missed.push(question);
    }
    const change = answerStreak(this.streak, right);
    if (!this.playable) return;
    if (!right) this.fx.wrong(choice === null ? null : question.options[choice], this.race.elapsedMs);
    this.streakChanged(change);
    const tierUp = change.type === 'up' ? change.tierUp : null;
    const kind = boostKind(this.race, LOCAL_RACER);
    this.splash.decide(this.race.elapsedMs, right ? 'bottle' : 'bubble', {
      fire: () => { if (this.hum) (right ? playToss : playSquirt)(this.hum.ctx); },
      hit: () => this.landed(right, kind, tierUp),
    });
  }

  /** The sounds of one answer's change to the streak: a chime one note higher per answer in the run, and a sting when a run of `C.streak.loudBreakAt` or more breaks. */
  private streakChanged(change: StreakChange): void {
    this.broken = change.type === 'break' && change.length > 0;
    if (!this.hum) return;
    if (change.type === 'up') playChime(this.hum.ctx, change.count - 1);
    else if (change.loud) playStreakLost(this.hum.ctx);
  }

  /**
   * Splash's throw landed on the kart. The bottle starts the boost of `kind`, decided at the
   * verdict, and the shout names the tier the answer reached, or the boost; the bubble closes
   * round the kart and holds it. Once the racer has finished the race is over and nothing happens.
   */
  private landed(right: boolean, kind: BoostKind, tierUp: Tier | null): void {
    if (this.race.racers[0].finishMs !== null) return;
    if (right) {
      const double = applyBoost(this.race, LOCAL_RACER, kind) === 'double';
      if (this.hum) {
        playCatch(this.hum.ctx);
        playWhoosh(this.hum.ctx, double);
      }
      const boost = double ? 'Double boost' : 'Boost';
      const run = this.streak.count > 1 ? `${this.streak.count} right in a row. ` : '';
      if (this.panel.question) this.fx.clearShout(); // the next question is open already and has the shout's place
      else if (tierUp) this.fx.shout(`${STREAK.tiers[tierUp].name}!`, `${run}${boost} is on.`);
      else this.fx.shout(`${boost}!`, run.trim());
      this.fx.lurch();
    } else {
      applyTrap(this.race, LOCAL_RACER);
      if (this.hum) playPop(this.hum.ctx);
    }
  }
}
