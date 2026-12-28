import Phaser from 'phaser';
import { C } from '../constants';
import { SOUND_KEY } from '../sound';
import { fakeSound, FakeSound, tap } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { button, iconButton } from './ui';

describe('look/ui button sounds', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  let sound: FakeSound;
  const clock = new SpecClock();
  class ProbeScene extends Phaser.Scene { constructor() { super('UiProbe'); } }

  beforeAll(async () => {
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    sound = fakeSound();
    game.registry.set(SOUND_KEY, sound);
    await clock.take(game);
    scene = game.scene.getScene('UiProbe');
  });
  afterAll(async () => { await clock.destroy(game); });
  beforeEach(() => { sound.fxs.length = 0; });

  it('makes one press right after the action ran, for a button and an icon button', () => {
    const order: string[] = [];
    spyOn(sound, 'fx').and.callFake(name => { order.push(`fx:${name}`); });
    const b = button(scene, 100, 100, 'Go', () => { order.push('action'); });
    const i = iconButton(scene, 300, 100, 80, 'gear', () => { order.push('action'); });
    tap(b);
    tap(i);
    expect(order).toEqual(['action', 'fx:press', 'action', 'fx:press']);
    b.destroy();
    i.destroy();
  });

  it('makes no press when the action throws, and the throw goes on', () => {
    const boom = new Error('the action broke');
    const b = button(scene, 100, 100, 'Go', () => { throw boom; });
    const i = iconButton(scene, 300, 100, 80, 'gear', () => { throw boom; });
    expect(() => tap(b)).toThrow(boom);
    expect(() => tap(i)).toThrow(boom);
    expect(sound.fxs).toEqual([]);
    b.destroy();
    i.destroy();
  });

  it('makes no press for a button that does not fire: a disabled one', () => {
    const b = button(scene, 100, 100, 'Go', () => undefined, { disabled: true });
    tap(b);
    expect(sound.fxs).toEqual([]);
    b.destroy();
  });
});
