import Phaser from 'phaser';
import { bridgeOf, DealtRace, GameData, RaceScope } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { characterOf, kartOf } from '../look/catalogue';
import { icon } from '../look/scenery';
import { hasWebGL, NO_WEBGL, renderMode } from '../render/mode7';
import { trackTexturePasses } from '../render/track-texture';
import { LAP } from '../track/lap';
import { TEST_TRACK } from '../track/test-track';
import { buildTrack } from '../track/track-def';
import { serverChecker } from './answer-checker';
import { RaceStart, ScopeChoice } from './data';
import { SCENE } from './keys';
import { Loading, LoadStep } from './loading';
import { reducedMotion } from './motion';
import { loadRaceKart } from './race-kart';
import { onLeave } from './stage';
import { backdrop, boardNote, boardRows, Button, button, clip, fit, heading, label, leaderboard, panel, plate, pressable, RoundButton, roundButton, seconds, setupStage, shrink, wrapText } from './widgets';

const UI = C.ui;
const S = UI.scopes;
const B = UI.board;
const LINE = { x: 432, y: 496, w: 306 }; // left of Start
const PAGER_Y = 484;

const LOAD_FAILED = 'Something went wrong. Press Start to try again.';

/**
 * Choose a race: the whole course and each module on cards at the left, the chosen one's best
 * times at the right, and Start. A module short of a race is locked; a teacher's leads to the
 * course's bank instead. Start runs the work the race needs behind the loading panel
 * (`loading.ts`): the road, the player's kart, then the server's deal, during which alone Back
 * works (and cancels it); then it starts the race. Opened with a choice (a race left, or
 * Result's Race again) it keeps that choice; `again` presses Start as the scene opens.
 */
export class ReadyScene extends Phaser.Scene {
  private choice: ScopeChoice | null = null;
  private again = false;
  private page = 0;
  private list: Phaser.GameObjects.GameObject[] = [];
  private cards: Phaser.GameObjects.Container[] = [];
  private table: Phaser.GameObjects.GameObject[] = [];
  private back!: RoundButton;
  private start!: Button;
  private loading: Loading | null = null;
  private starting = false;
  private note: Phaser.GameObjects.Text | null = null;

  constructor() {
    super(SCENE.ready);
  }

  init(data: Partial<ScopeChoice> & { again?: boolean }): void {
    const { again, scope, name, count, checker } = data;
    this.choice = scope !== undefined && checker ? { scope, name: name!, count: count!, checker } : null;
    this.again = !!again;
    this.sys.settings.data = {}; // Phaser hands the last data to a start without any
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    const bridge = bridgeOf(this);
    this.back = heading(this, 'Choose a race', () => this.scene.start(SCENE.home));
    panel(this, B.x, B.y, B.w, B.h);
    label(this, B.x + 33, B.y + 28, 'Best times', { originX: 0, size: 18, display: true, weight: UI.font.heavy });
    this.start = button(this, UI.stage.w - UI.pad, 496.5, 'Start', () => this.startRace(), { primary: true, h: 57, size: 22.5, originX: 1, icon: 'arrow' });
    this.loading = null;
    this.starting = false;
    this.note = null;
    this.list = [];
    this.cards = [];
    this.table = [];

    if (!this.choice) {
      const first = this.choices().find((choice) => choice.count >= C.minQuestions);
      if (first) this.take(first);
    }
    this.page = Math.max(0, Math.floor(this.choices().findIndex((choice) => choice.scope === this.choice?.scope) / this.perPage()));
    this.showScopes();

    const unsubscribe = bridge.onDataChanged((data) => this.render(data));
    // A load cut short leaves nothing under the texture's key and gives its canvas back.
    onLeave(this, () => {
      unsubscribe();
      this.loading?.stop();
    });
    this.render(bridge.data);
    if (this.again) this.startRace();
  }

  /** Every scope with its bank's count, the whole course first; the server decides every answer. */
  choices(): ScopeChoice[] {
    const bridge = bridgeOf(this);
    const { counts, modules } = bridge.data;
    const checker = serverChecker(bridge.calls);
    return [
      { scope: 'course', name: 'Whole course', count: counts.total, checker },
      ...modules.map((m) => ({ scope: m.id, name: m.title, count: counts.modules.find((c) => c.moduleId === m.id)?.count ?? 0, checker })),
    ];
  }

  /** The scope chosen now, or null when none can race. */
  get chosen(): RaceScope | null {
    return this.choice?.scope ?? null;
  }

  /** Chooses a scope with enough questions; does nothing otherwise, or while a race loads. */
  pick(scope: RaceScope): void {
    const choice = this.choices().find((c) => c.scope === scope);
    if (!choice || choice.count < C.minQuestions || this.starting || scope === this.choice?.scope) return;
    this.note?.destroy();
    this.note = null;
    this.take(choice);
    this.showScopes();
    this.render(bridgeOf(this).data);
  }

  private take(choice: ScopeChoice): void {
    this.choice = choice;
    bridgeOf(this).intent('scopeChosen', choice.scope);
  }

  /** A teacher's tap on a scope short of a race: the host leaves for the bank. Does nothing for a student or a scope that can race. */
  addQuestions(scope: RaceScope): void {
    const choice = this.choices().find((c) => c.scope === scope);
    const bridge = bridgeOf(this);
    if (!choice || this.starting || !bridge.data.teaches || choice.count >= C.minQuestions) return;
    bridge.intent('addQuestions', scope);
  }

  private perPage(): number {
    return this.choices().length <= S.full.max ? S.full.max : S.page.rows;
  }

  private showScopes(): void {
    this.list.forEach((o) => o.destroy());
    this.list = [];
    this.cards = [];
    const choices = this.choices();
    const per = this.perPage();
    const { h, gap } = per === S.full.max ? S.full : S.page;
    choices.slice(this.page * per, (this.page + 1) * per).forEach((choice, i) => this.cards.push(this.scopeCard(choice, S.y + i * (h + gap) + h / 2, h)));
    this.list.push(...this.cards);
    const pages = Math.ceil(choices.length / per);
    if (pages < 2) return;
    const turn = (by: number) => (): void => {
      if (this.starting) return;
      this.page += by;
      this.showScopes();
    };
    const mid = S.x + S.w / 2;
    this.list.push(
      roundButton(this, mid - 78, PAGER_Y, 'Previous page', 'back', turn(-1), 36).setDisabled(this.page === 0),
      label(this, mid, PAGER_Y - 1, `Page ${this.page + 1} of ${pages}`, { size: 14.5, weight: '700' }),
      roundButton(this, mid + 78, PAGER_Y, 'Next page', 'next', turn(1), 36).setDisabled(this.page === pages - 1),
    );
  }

  /** One scope: yellow with a check when chosen, pale with a lock when short of a race, and for a teacher a way to add questions instead. */
  private scopeCard(choice: ScopeChoice, y: number, h: number): Phaser.GameObjects.Container {
    const { w } = S;
    const teaches = bridgeOf(this).data.teaches;
    const lacks = Math.max(0, C.minQuestions - choice.count);
    const chosen = choice.scope === this.choice?.scope;
    const locked = lacks > 0;
    const g = this.add.graphics();
    const paint = (hovered: boolean): void => {
      g.clear();
      if (locked && !teaches) plate(g, -w / 2, -h / 2, w, h, { r: 22.5, fill: UI.colors.pale, line: 0, lip: 0 });
      else if (chosen) plate(g, -w / 2, -h / 2, w, h, { r: 22.5, fill: UI.colors.yellow, shade: UI.colors.yellowDeep });
      else plate(g, -w / 2, -h / 2, w, h, { r: 22.5, fill: hovered ? 0xf1f9ff : UI.colors.white });
    };
    paint(false);
    const left = -w / 2 + 24;
    const colour = locked ? UI.colors.muted : UI.colors.text;
    const line = locked ? `${lacks} more ${lacks === 1 ? 'question' : 'questions'} to open` : `${choice.count} questions`;
    const parts: Phaser.GameObjects.GameObject[] = [
      g, clip(label(this, left, -h * 0.16 - 1, choice.name, { originX: 0, size: 16, weight: '700', color: colour }), w - 48 - (locked && teaches ? 130 : 42)),
      label(this, left, h * 0.16 + 0.5, line, { originX: 0, size: 13.5, color: chosen ? UI.colors.text : UI.colors.muted }),
    ];
    const right = w / 2 - 22;
    if (chosen) parts.push(this.add.graphics().fillStyle(UI.colors.ink, 1).fillCircle(right - 15, -2, 15), icon(this, right - 15, -2, 'check', 19.5, UI.colors.shout, 3.4));
    else if (locked && teaches) {
      const add = label(this, right, -2, 'Add questions', { originX: 1, size: 13.5, weight: '700', color: cssHex(UI.colors.blue) });
      parts.push(add, icon(this, right - add.width - 12, -2, 'plus', 15, cssHex(UI.colors.blue), 3.2));
    } else if (locked) parts.push(icon(this, right - 9, 0, 'lock', 19.5, UI.colors.muted));
    const card = this.add.container(S.x + w / 2, y, parts).setName(choice.name);
    if (!locked) pressable(card, w, h, () => this.pick(choice.scope), paint);
    else if (teaches) pressable(card, w, h, () => this.addQuestions(choice.scope), paint);
    return card;
  }

  override update(): void {
    this.loading?.tick();
  }

  /**
   * One load at a time: the road and the deal behind the loading panel, then the Race scene with
   * the dealt race, which lives only in this call. No deal on the canvas renderer (`renderMode`).
   */
  startRace(): void {
    const choice = this.choice;
    if (this.starting || !choice) return;
    this.note?.destroy();
    this.note = null;
    this.render(bridgeOf(this).data);
    if (renderMode(this) === 'canvas') {
      this.showNote(NO_WEBGL);
      return;
    }
    this.starting = true;
    const controller = new AbortController();
    let dealt: DealtRace | null = null;
    const deal: LoadStep = {
      line: 'Dealing your questions…',
      slices: [say => {
        this.setLeave(true);
        // A server asleep takes a while to wake; the line says so instead of looking stuck.
        const waking = this.time.delayedCall(C.net.wakeMs, () => say('Waking the server up…'));
        return bridgeOf(this).calls.deal(choice.scope, C.world.rowsPerLap * C.laps, controller.signal).then(race => {
          waking.remove();
          if (controller.signal.aborted) return; // a load stopped meanwhile: its scene may be gone
          dealt = race;
          this.setLeave(false);
        }, error => {
          waking.remove();
          throw error;
        });
      }],
      cancel: () => controller.abort(),
    };
    const start: LoadStep = { line: 'Starting the engine…', slices: [() => { this.scene.start(SCENE.race, { choice, race: dealt! } satisfies RaceStart); }] };
    this.setLive(false);
    this.back.setDisabled(true);
    this.loading = new Loading(this, [...this.roadSteps(), ...this.kartStep(), deal, start], reducedMotion(), error => this.loadFailed(error));
  }

  /** The road painted, once per game and track, under the Race scene's key; nothing without WebGL. */
  private roadSteps(): LoadStep[] {
    if (!hasWebGL(this)) return [];
    const track = bridgeOf(this).data.track;
    const { passes, release } = trackTexturePasses(this, `track-${track ?? 'lap'}`, buildTrack(track === 'test' ? TEST_TRACK : LAP));
    return passes.length ? [{ line: 'Painting the track…', slices: passes, cancel: release }] : [];
  }

  /** The player's kart drawn at the race's size, so it is there at the countdown. */
  private kartStep(): LoadStep[] {
    if (!hasWebGL(this)) return [];
    const { look } = bridgeOf(this).data;
    return [{ line: 'Rolling out your kart…', slices: [() => loadRaceKart(this, characterOf(look.characterId), kartOf(look.kartId)).then(() => undefined)] }];
  }

  /** The scope cards and Start take taps, or not while a race loads. */
  private setLive(live: boolean): void {
    this.start.setDisabled(!live);
    if (live) this.showScopes(); else this.list.forEach((o) => o.input && o.disableInteractive());
  }

  /** Back live, over the loading panel, or dead under it. Leaving stops the load, which cancels the deal. */
  private setLeave(live: boolean): void {
    this.back.setDisabled(!live).setDepth(live ? 2 : 0);
  }

  /**
   * A step failed: the panel goes, a line beside Start says so (a deal's own text for people,
   * otherwise a fixed line) and the buttons come back, so Start tries again from that step.
   */
  private loadFailed(error: unknown): void {
    this.loading?.destroy();
    this.loading = null;
    this.setLive(true);
    this.back.setDisabled(false).setDepth(0);
    this.showNote(typeof error === 'string' && error.trim() ? error : LOAD_FAILED);
    this.starting = false;
  }

  private showNote(text: string): void {
    this.note = fit(wrapText(this, LINE.x, LINE.y, text, LINE.w, { color: UI.colors.danger, originX: 0 }), UI.ready.note.sizes, UI.ready.note.lines);
    this.render(bridgeOf(this).data);
  }

  private render(data: GameData): void {
    this.table.forEach((o) => o.destroy());
    this.table = [];
    if (!this.starting) this.start.setDisabled(!this.choice);
    const { choice } = this;
    const middle = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
    if (!choice) {
      const text = data.teaches ? `A race needs ${C.minQuestions} questions. Add some to open the first one.` : 'No race is open yet. Your teacher has to add more questions.';
      this.table.push(wrapText(this, middle.x, middle.y, text, B.w - 100, { size: 16.5 }));
      return;
    }
    this.table.push(shrink(label(this, B.x + B.w - 33, B.y + 29, choice.name, { originX: 1, size: 14, color: UI.colors.muted }), B.w - 240, 11.5));
    const note = boardNote(data);
    if (note) {
      this.table.push(wrapText(this, middle.x, middle.y, note.text, B.w - 100, { color: note.color, size: 16.5 }));
    } else {
      const rows = boardRows(data);
      const top = B.y + 46;
      const rowH = Math.max(B.rowMin, Math.min(B.rowH, (B.h - 46 - 14) / rows.length));
      this.table.push(...leaderboard(this, data, rows, B.x + 18, top, B.w - 36, { rowH }));
    }
    if (!this.note) this.table.push(fit(wrapText(this, LINE.x, LINE.y, note ? '' : standingLine(data), LINE.w, { originX: 0, weight: '700' }), [15, 13.5], 2));
  }
}

/** How far the player is from the place above theirs. */
function standingLine(data: GameData): string {
  const board = data.leaderboard;
  if (!board?.mine) return 'Race to get on the board.';
  const at = board.rows.findIndex((row) => row.userId === data.user.id);
  if (at === 0) return 'You hold the best time.';
  const ahead = at > 0 ? board.rows[at - 1] : board.rows[board.rows.length - 1];
  return ahead ? `You are ${seconds(board.mine.finishMs - ahead.finishMs)} behind ${ahead.name}.` : '';
}
