import Phaser from 'phaser';
import { bridgeOf, RaceScope } from '../bridge';
import { C } from '../engine/constants';
import { serverChecker } from './answer-checker';
import { ScopeChoice } from './data';
import { SCENE } from './keys';
import { backdrop, button, cornerButton, label, panel, setupStage, title } from './widgets';

const UI = C.ui;
const FIRST_ROW_Y = 124;
const BOARD_PAD = 16;

/**
 * "Whole course · N" then one row per module on a board. Under the minimum: greyed, "needs 6";
 * for a teacher the row reads "ADD QUESTIONS" and a tap leaves for the course's bank.
 */
export class ScopeScene extends Phaser.Scene {
  constructor() {
    super(SCENE.scope);
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    title(this, UI.pad, UI.pad + 20, 'RACE ON', { originX: 0 });
    cornerButton(this, 'Back', () => this.scene.start(SCENE.home));

    const choices = this.choices();
    const teaches = bridgeOf(this).data.teaches;
    const { w, h, gap } = UI.row;
    panel(this, UI.pad - BOARD_PAD, FIRST_ROW_Y - h / 2 - BOARD_PAD, w + 2 * BOARD_PAD, choices.length * (h + gap) - gap + 2 * BOARD_PAD);
    const x = UI.pad + w / 2;
    choices.forEach((choice, i) => {
      const y = FIRST_ROW_Y + i * (h + gap);
      const count = choice.count;
      const ok = count >= C.minQuestions;
      if (!ok && teaches) {
        button(this, x, y, this.addCaption(choice), () => this.addQuestions(choice.scope), { w, h, size: UI.font.body });
        return;
      }
      const text = ok ? `${choice.name} · ${count}` : `${choice.name} · ${count}   needs ${C.minQuestions}`;
      button(this, x, y, text, () => this.pick(choice.scope), { w, h, size: UI.font.body, disabled: !ok });
    });
  }

  /** Every scope with its bank's count, the whole course first; the server decides every answer. */
  choices(): ScopeChoice[] {
    const bridge = bridgeOf(this);
    const { counts, modules } = bridge.data;
    const checker = serverChecker(bridge.calls);
    return [
      { scope: 'course', name: 'Whole course', count: counts.total, checker },
      ...modules.map(m => ({ scope: m.id, name: m.title, count: counts.modules.find(c => c.moduleId === m.id)?.count ?? 0, checker })),
    ];
  }

  /** `Name · N   ADD QUESTIONS`, the name cut with an ellipsis until the line fits the row. */
  private addCaption(choice: ScopeChoice): string {
    const tail = ` · ${choice.count}   ADD QUESTIONS`;
    const room = UI.row.w - UI.button.stripe - 2 * UI.button.skew - 2 * UI.row.gap;
    const probe = label(this, 0, 0, '', { size: UI.font.body, bold: true });
    let name = choice.name;
    probe.setText(name + tail);
    while (name && probe.width > room) {
      name = name.slice(0, -1).trimEnd();
      probe.setText(`${name}…${tail}`);
    }
    const caption = probe.text;
    probe.destroy();
    return caption;
  }

  /** A teacher's tap on a row short of a race: the host leaves for the bank. Does nothing for a student or a row that can race. */
  addQuestions(scope: RaceScope): void {
    const choice = this.choices().find(c => c.scope === scope);
    const bridge = bridgeOf(this);
    if (!choice || !bridge.data.teaches || choice.count >= C.minQuestions) return;
    bridge.intent('addQuestions', scope);
  }

  /** Starts Ready for a scope with enough questions; does nothing otherwise. */
  pick(scope: RaceScope): void {
    const choice = this.choices().find(c => c.scope === scope);
    if (!choice || choice.count < C.minQuestions) return;
    bridgeOf(this).intent('scopeChosen', scope);
    this.scene.start(SCENE.ready, choice);
  }
}
