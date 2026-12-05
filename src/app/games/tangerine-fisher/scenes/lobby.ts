import Phaser from 'phaser';
import { FisherRoom } from '../../../shared/models';
import { bridgeOf } from '../bridge';
import { C } from '../constants';
import { motionOf, upright } from '../device';
import { RoomState, Status } from '../engine/room';
import { Confirm, confirmBox } from '../look/confirm';
import { FISH_IDS, fishName, fishPortrait } from '../look/fish';
import { button, clipped, label, panel, plate, setupStage, wrapText } from '../look/ui';
import { RoomVisit, visitsOf } from '../visit';
import type { HomeStart } from './home';
import { SCENE } from './keys';
import { keepPress, pressableNow } from './press';
import { boardWords, runBoardAction } from './over';
import { SeaView, stagePoint } from './sea-view';

const UI = C.ui;
const L = C.lobby;

/** What Home hands to the lobby. */
export interface LobbyStart {
  room: FisherRoom;
}

type Drawn = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth;

/**
 * From Open room, Enter or Join until the game starts: the room's visit begins here. Before the room answers it
 * says how the connection stands; a final state says what happened and offers the one thing that helps. In the
 * room every player is a fish in the sea; a player taps the water to swim and picks a fish; the host chooses Watch
 * or Play, Starts or closes the room. Once the game has started the visit goes on to the round scene. What a
 * screen shows of looks and of Watch or Play comes from the roster and the state, never from the last tap.
 */
export class LobbyScene extends Phaser.Scene {
  room: FisherRoom | null = null;
  /** This lobby's visit: begun in `create`. */
  visit: RoomVisit | null = null;
  view: SeaView | null = null;
  /** The fish tapped in the picker while the roster still shows another; cleared when it agrees or after `pendingMs`. */
  choosing: { id: string; since: number } | null = null;
  /** The host's Watch or Play asked for while the state still shows the other. */
  private switching: { plays: boolean; since: number } | null = null;
  private toast: { text: string; until: number } | null = null;
  /** The eight looks baked for this visit, held until it closes (`holdLooks`). */
  heldLooks: Phaser.GameObjects.GameObject[] = [];
  /** "Close the room for everyone?" while it is asked. */
  confirm: Confirm | null = null;
  private ui: Drawn[] = [];
  private drawnKey = '';
  private ended = true;

  constructor() {
    super(SCENE.lobby);
  }

  init(data: LobbyStart): void {
    this.room = data.room;
  }

  create(): void {
    setupStage(this);
    this.ended = false;
    this.ui = [];
    this.drawnKey = '';
    this.choosing = null;
    this.switching = null;
    this.toast = null;
    this.confirm = null;
    this.visit = this.room ? visitsOf(this).begin(this.room, bridgeOf(this)) : null;
    this.view = new SeaView(this);
    this.heldLooks = this.visit ? holdLooks(this, this.visit) : [];
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.tapWater, this);
    const end = (): void => {
      this.ended = true;
      this.confirm = null;
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, end);
    this.events.once(Phaser.Scenes.Events.DESTROY, end);
    this.update(this.time.now);
  }

  override update(time: number): void {
    if (this.ended || !this.visit) return;
    const s = this.visit.live.state;
    if (gameStarted(s)) {
      this.scene.start(SCENE.round);
      return;
    }
    if (s.status.kind === 'over' && s.status.why === 'room-closed') {
      // Closed before any game: Close room here, on Home in another tab, or the lobby's expiry.
      const home: HomeStart = { fresh: false, notice: 'The room was closed.' };
      visitsOf(this).end();
      this.scene.start(SCENE.home, home);
      return;
    }
    if (this.confirm && s.status.kind !== 'in-room') this.dropConfirm();
    const refusal = this.visit.newRefusal();
    if (refusal !== null) {
      this.toast = { text: refusal.reason, until: time + L.toast.ms };
      // A refusal clears only its own pending mark; the others wait for the state or `pendingMs`.
      if (refusal.of === 'look') this.choosing = null;
      if (refusal.of === 'mode') this.switching = null;
    }
    if (this.toast && time >= this.toast.until) this.toast = null;
    const mine = s.players.find(p => p.id === s.me);
    if (this.choosing && (mine?.look === this.choosing.id || time - this.choosing.since > L.pendingMs)) this.choosing = null;
    if (this.switching && (s.hostPlays === this.switching.plays || time - this.switching.since > L.pendingMs)) this.switching = null;
    const visit = this.visit;
    this.view?.frame(s, visit.live.serverNow(), time, motionOf(this));
    const key = JSON.stringify([
      s.status, s.phase, s.me, s.host, s.hostPlays, s.watching, s.players.map(p => [p.id, p.name, p.look, p.connected]),
      this.choosing?.id, this.switching?.plays, this.toast?.text,
    ]);
    if (key !== this.drawnKey) {
      this.redraw(s);
      this.drawnKey = key;
      pressableNow(this);
    }
  }

  /** Redrawn from `update`, never inside a press: the button that was pressed must outlive its own handler. */
  private redraw(s: RoomState): void {
    for (const o of this.ui) o.destroy();
    this.ui = [];
    this.put(keepPress(this, 'back', button(this, L.back.x, L.barY, 'Back', () => this.leave(), { w: L.back.w, h: L.touch, quiet: true })));
    this.put(clipped(this, L.title.x, L.title.y, this.room?.quizTitle ?? '', L.title.w, { size: L.text, typed: true, originX: 0, bold: true }));
    if (s.status.kind === 'in-room') this.inRoom(s);
    else this.board(s.status);
    if (this.toast) {
      const x = (UI.stage.w - L.toast.w) / 2;
      this.put(panel(this, x, L.toast.y - L.toast.h / 2, L.toast.w, L.toast.h));
      this.put(wrapText(this, UI.stage.w / 2, L.toast.y, this.toast.text, L.toast.w - 40, { size: L.small, color: UI.colors.danger, bold: true }));
    }
  }

  private inRoom(s: RoomState): void {
    const away = s.players.filter(p => !p.connected).length;
    const count = `${s.players.length} of ${L.maxPlayers} in${away > 0 ? `  ·  ${away} away` : ''}`;
    // White on the sky's clouds is unreadable: the count sits on a dark plate.
    const counted = this.put(label(this, L.title.x, L.countY, count, { size: L.small, originX: 0, color: UI.colors.onAccent, bold: true }));
    this.put(plate(this, L.title.x - 10, L.countY - counted.height / 2 - 4, counted.width + 20, counted.height + 8, L.plate, 0.78, 0xffffff));
    const host = s.me !== null && s.me === s.host;
    let message = 'Waiting for your teacher to start';
    if (host) {
      const ready = s.players.some(p => p.connected);
      const mode = this.switching ? 'Switching…' : s.hostPlays ? 'Watch instead' : 'Play instead';
      this.put(keepPress(this, s.hostPlays ? 'mode-watch' : 'mode-play', button(this, L.mode.x, L.barY, mode, () => this.setMode(!s.hostPlays), { w: L.mode.w, h: L.touch, quiet: true, disabled: this.switching !== null })));
      this.put(keepPress(this, 'close', button(this, L.close.x, L.barY, 'Close room', () => this.askClose(), { w: L.close.w, h: L.touch, quiet: true })));
      this.put(keepPress(this, 'start', button(this, L.start.x, L.barY, 'Start', () => this.visit?.live.start(), { w: L.start.w, h: L.touch, disabled: !ready })));
      message = s.watching ? 'You are watching: you see every fish.' : 'You are playing: pick your fish.';
      message += ready ? ' Start when the class is in.' : ' Start needs a player in the room.';
    }
    this.put(wrapText(this, UI.stage.w / 2, L.messageY, message, UI.stage.w - 2 * UI.pad, { size: L.text, bold: true, color: UI.colors.onAccent }));
    if (!s.watching) this.picker(s);
    // Cut to about what one line holds before `clipped` measures it down a character at a time.
    const names = Array.from(s.players.map(p => p.name).join(',  ')).slice(0, L.names.chars).join('');
    if (names) this.put(clipped(this, UI.stage.w / 2, L.names.y, names, L.names.w, { size: L.small, typed: true, color: UI.colors.onAccent }));
  }

  /** The eight fish; the roster's one marked as yours, a tapped one as "choosing…" until the roster agrees. */
  private picker(s: RoomState): void {
    const P = L.picker;
    const current = s.players.find(p => p.id === s.me)?.look ?? null;
    const left = (UI.stage.w - FISH_IDS.length * P.card - (FISH_IDS.length - 1) * P.gap) / 2;
    FISH_IDS.forEach((id, i) => {
      const card = this.add.container(left + i * (P.card + P.gap) + P.card / 2, P.y);
      const mark = id === current ? [UI.colors.tangerine, 0.7] as const : id === this.choosing?.id ? [UI.colors.teal, 0.6] as const : [0xffffff, 0.18] as const;
      card.add([plate(this, -P.card / 2, -P.card / 2, P.card, P.card, mark[0], mark[1], mark[0] === 0xffffff ? 0xffffff : mark[0]), fishPortrait(this, id, P.portrait)]);
      card.setSize(P.card, P.card).setInteractive({ useHandCursor: true });
      let pressed = false;
      card.on('pointerdown', () => { pressed = true; });
      card.on('pointerout', () => { pressed = false; });
      card.on('pointerup', () => {
        if (pressed) this.choose(id, current);
        pressed = false;
      });
      this.put(card);
    });
    const yours = current ? `Your fish: ${fishName(current)}` : 'Pick your fish';
    const caption = this.choosing ? `${yours}  ·  choosing ${fishName(this.choosing.id)}…` : yours;
    this.put(label(this, UI.stage.w / 2, P.captionY, caption, { size: L.small, bold: true, color: UI.colors.onAccent }));
  }

  /** Before the room answers, or after the visit is over: a sentence and the one thing that helps (`over.ts`). */
  private board(status: Status): void {
    const B = L.board;
    const cx = UI.stage.w / 2;
    this.put(panel(this, cx - B.w / 2, B.y, B.w, B.h));
    const { text, minor, action } = boardWords(status);
    const textY = action ? B.h * 0.3 : minor ? B.h * 0.4 : B.h / 2;
    this.put(wrapText(this, cx, B.y + textY, text, B.w - 2 * UI.pad, { size: UI.font.heading, bold: true }));
    if (minor) this.put(wrapText(this, cx, B.y + (action ? B.h * 0.5 : B.h * 0.62), minor, B.w - 2 * UI.pad, { size: L.small, color: UI.colors.muted }));
    if (action) {
      this.put(keepPress(this, `board-${action.kind}`, button(this, cx, B.y + B.h * 0.76, action.caption, () => runBoardAction(this, action.kind, this.visit, this.room), { w: 300, h: L.touch })));
    }
  }

  /** Close room asks once: it sends everyone in the room away. */
  private askClose(): void {
    if (this.confirm) return;
    this.confirm = confirmBox(this, {
      text: 'Close the room for everyone?',
      minor: 'Everyone in it goes back, and nobody can join it again.',
      yes: 'Close room',
      no: 'Keep it open',
      depth: L.depth + 10,
      onYes: () => {
        this.dropConfirm();
        this.visit?.live.end();
      },
      onNo: () => this.dropConfirm(),
    });
  }

  private dropConfirm(): void {
    this.confirm?.destroy();
    this.confirm = null;
  }

  /** Taps on the water, through the camera, in the sea's own units: the fish goes when the server's swim comes. */
  private tapWater(pointer: { x: number; y: number }, over: unknown[]): void {
    if (this.ended || !this.visit || over.length > 0 || upright(this)) return;
    const sea = this.visit.live.state.sea;
    if (sea === null) return;
    const p = stagePoint(this.cameras.main, pointer.x, pointer.y);
    if (p.y < C.sea.waterline) return;
    const x = (p.x * sea.width) / UI.stage.w;
    const y = (p.y * sea.height) / UI.stage.h;
    if (Number.isFinite(x) && Number.isFinite(y)) this.visit.live.tap({ x, y });
  }

  private choose(id: string, current: string | null): void {
    if (this.visit?.live.look(id)) this.choosing = id === current ? null : { id, since: this.time.now };
  }

  private setMode(plays: boolean): void {
    if (this.visit?.live.mode(plays)) this.switching = { plays, since: this.time.now };
  }

  /** Back: the visit ends here, then Home, which reads the room again. */
  private leave(): void {
    visitsOf(this).end();
    this.scene.start(SCENE.home, { fresh: false });
  }

  /** A text goes half a step above the plate or panel it sits on, whichever was made first. */
  private put<T extends Drawn>(o: T): T {
    o.setDepth(o instanceof Phaser.GameObjects.Text ? L.depth + 0.5 : L.depth);
    this.ui.push(o);
    return o;
  }
}

/** The game has left the lobby: a question, a pause or a ranking. Its screens are the round scene's. */
function gameStarted(s: RoomState): boolean {
  if (s.status.kind === 'over') return s.status.why === 'ended';
  return s.status.kind === 'in-room' && s.phase !== null && s.phase !== 'lobby';
}

/**
 * Bakes the eight looks when the lobby opens and holds them for the whole visit, so a fish made later (a look
 * changed, the round scene's fish) finds its textures ready. Let go when the visit closes; a scene the game already
 * destroyed has nothing left to let go of.
 */
function holdLooks(scene: Phaser.Scene, visit: RoomVisit): Phaser.GameObjects.GameObject[] {
  const held = FISH_IDS.map(id => fishPortrait(scene, id, L.picker.portrait));
  visit.own(() => {
    if (scene.sys.displayList) for (const h of held) h.destroy();
  });
  return held;
}
