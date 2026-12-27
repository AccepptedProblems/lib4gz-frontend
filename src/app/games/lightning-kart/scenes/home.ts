import Phaser from 'phaser';
import { bridgeOf, GameData } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { characterOf, kartOf } from '../look/catalogue';
import { painted } from '../look/scenery';
import { drawings, Picture, sidePicture } from '../look/sprite';
import { SCENE } from './keys';
import { onLeave } from './stage';
import { backdrop, button, clip, GoldPill, goldPill, label, plate, portrait, pressable, setupStage, stageScale, wrapText } from './widgets';

const UI = C.ui;
const LEFT = 48;
const RIGHT = UI.stage.w - LEFT;
const ROW_Y = 54; // the middle of the top row
const NAME_W = 150;
const NAME = ['Lightning', 'Kart'];
const LETTERS = { size: 67.5, stroke: 15, spacing: -2.7, w: 440, h: 170 };

/** The game's name in white with a thick ink edge, every edge under every letter. */
function gameName(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const { size, stroke, spacing, w, h } = LETTERS;
  const key = painted(scene, 'name', w, h, w, (ctx) => {
    ctx.font = `900 ${size}px ${UI.font.stack}`;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke;
    ctx.strokeStyle = cssHex(UI.colors.line);
    ctx.fillStyle = '#ffffff';
    for (const paint of ['strokeText', 'fillText'] as const) {
      NAME.forEach((word, row) => {
        let x = 12;
        for (const letter of word) {
          ctx[paint](letter, x, 48 + row * size);
          x += ctx.measureText(letter).width + spacing;
        }
      });
    }
  });
  return scene.add.image(LEFT - 14, 96 + h / 2, key).setOrigin(0, 0.5).setScale(1 / stageScale(scene)).setAngle(-3);
}

/** The game's name, Race, the ways to the other screens along the top, the gold, the player (a tap opens the Garage) and their racer on the road. */
export class HomeScene extends Phaser.Scene {
  private racer!: Picture;
  private gold!: GoldPill;
  private player: Phaser.GameObjects.Container | null = null;
  private playerLook = '';

  constructor() {
    super(SCENE.home);
  }

  create(): void {
    setupStage(this);
    backdrop(this, 'home');
    const bridge = bridgeOf(this);
    this.player = null;
    this.playerLook = '';

    let x = LEFT;
    for (const [text, key] of [['Garage', SCENE.garage], ['Lucky Draw', SCENE.luckyDraw], ['How to play', SCENE.howToPlay]] as const) {
      x += button(this, x, ROW_Y, text, () => this.scene.start(key), { originX: 0, size: 14.5 }).w + 12;
    }
    gameName(this);
    wrapText(this, LEFT + 2, 290, 'Answer right and the storm builds under your wheels.', 310, { originX: 0, size: 16.5, weight: '700' });
    button(this, LEFT, 360, 'Race', () => this.scene.start(SCENE.ready), { primary: true, h: 66, size: 25.5, originX: 0, icon: 'arrow' });

    const { character, kart } = lookOf(bridge.data);
    this.racer = sidePicture(this, UI.home.x, UI.home.y, UI.home.kartW, character, kart);
    this.gold = goldPill(this, RIGHT, ROW_Y);

    onLeave(this, bridge.onDataChanged((data) => this.show(data)));
    this.show(bridge.data);
  }

  private show(data: GameData): void {
    const { character, kart } = lookOf(data);
    this.racer.put(drawings.side(character, kart));
    this.gold.setGold(data.balance);
    if (this.player && this.playerLook === character.id) return;
    this.playerLook = character.id;
    this.player?.destroy();
    const h = UI.button.h;
    const name = clip(label(this, 0, -2, data.user.name, { originX: 0, size: 14.5, weight: '700' }), NAME_W);
    const w = 5 + 33 + 9 + name.width + 18;
    name.setX(-w / 2 + 47);
    const g = this.add.graphics();
    const paint = (hovered: boolean): void => { plate(g.clear(), -w / 2, -h / 2, w, h, { r: h / 2, lip: UI.button.lip, fill: hovered ? UI.colors.pale : UI.colors.white }); };
    paint(false);
    this.player = this.add.container(RIGHT - w / 2, ROW_Y, [g, portrait(this, -w / 2 + 21.5, -2, character.id, 32), name]).setName('Player');
    pressable(this.player, w, h, () => this.scene.start(SCENE.garage), paint);
    this.gold.setX(RIGHT - w - 12);
  }
}

function lookOf(data: GameData): { character: ReturnType<typeof characterOf>; kart: ReturnType<typeof kartOf> } {
  return { character: characterOf(data.look.characterId), kart: kartOf(data.look.kartId) };
}
