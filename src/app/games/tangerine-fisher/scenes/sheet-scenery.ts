import Phaser from 'phaser';
import { C } from '../constants';
import { createAngler, anglerOffset, AnglerPose } from '../look/angler';
import { createFish, depthOf, Fish, sizeOf } from '../look/fish';
import { createHook, HookMode, tagWideAt } from '../look/hook';
import { createJelly } from '../look/jelly';
import { createSchool } from '../look/jelly';
import { HOOK_EYE, LAYER } from '../look/layers';
import { createMark, createNet, Net, NetOutcome, PACK_SCALE, packFish } from '../look/net';
import { createOctopus, OctopusPose } from '../look/octopus';
import { createSea } from '../look/sea';
import { clip, label, plate, stageScale } from '../look/ui';
import type { Live } from './sheet';

const UI = C.ui;
type Add = (...l: Live[]) => void;

const slot = (i: number): { x: number; y: number } => ({ x: 125 + 150 * (i % 10), y: 560 + 110 * Math.floor(i / 10) });

/** The second screen of the contact sheet: the sea, the anglers, the hooks and tags, the octopus, the jellyfish and the net. */
export function sceneryScreen(scene: Phaser.Scene): Live[] {
  const live: Live[] = [];
  const add: Add = (...l) => { live.push(...l); };
  const text = (x: number, y: number, s: string, size = 18, originX = 0.5, color: string = UI.colors.onAccent): Phaser.GameObjects.Text => label(scene, x, y, s, { size, color, bold: true, originX });

  // Band 1: the bare sea with its shore, the anglers, and (below) the whole sea under the school
  text(20, 24, 'The bare sea (18%)', 18, 0);
  const sea = createSea(scene, C.sea);
  sea.object.setPosition(20, 42).setScale(0.18);
  scene.add.existing(sea.object);
  add(sea);
  anglers(scene, add, text);

  // Band 2: hooks with tags
  hooks(scene, add, text);

  // Band 3: octopus, jellyfish, school
  octopi(scene, add, text);
  jellies(scene, add, text);

  // Band 4: the net
  nets(scene, add, text);

  // Last: the panels shown by a camera of their own, which need every other object out of their way
  const views: View[] = [];
  hookRow(scene, add, text, views);
  wholeSea(scene, add, text, views);
  layers(scene, add, text, views);
  pulled(scene, add, text, views);
  closeViews(scene, views);
  return live;
}

function anglers(scene: Phaser.Scene, add: Add, text: (x: number, y: number, s: string, size?: number, originX?: number, color?: string) => Phaser.GameObjects.Text): void {
  // each row stands in a container drawn at 78%, so three rows of full-size people fit
  const K = 0.78;
  const X0 = 640;
  const Y0 = 10;
  const cols = [150, 340, 530, 720];
  const feet = [160, 323, 486];
  const rows: { caption: string; note: string; pose: (i: number) => AnglerPose; look: (i: number) => -1 | 0 | 1 }[] = [
    { caption: 'Idle', note: '', pose: () => 'idle', look: () => 0 },
    { caption: 'Asking', note: 'The grandmother asks:\na raised hand and a "?".\nThe three others turn to her.', pose: i => (i === 1 ? 'asking' : 'idle'), look: i => (i === 1 ? 0 : i < 1 ? 1 : -1) },
    { caption: 'Casting', note: 'Each casts a line to\nits hook. The grand-\ndaughter casts the net.', pose: () => 'cast', look: () => 0 },
  ];
  rows.forEach((row, r) => {
    const y = Y0 + feet[r] * K;
    plate(scene, X0, y - 108, 940, 118, 0xd2f2ff, 0.5, 0xffffff).setDepth(-80);
    plate(scene, X0, y - 6, 940, 14, 0x58b85c, 0.95, 0x2f8a46).setDepth(-79);
    text(X0 + 8, y - 96, row.caption, 20, 0, UI.colors.text).setDepth(-40);
    if (row.note) text(1420, y - 60, row.note, 15, 0, UI.colors.text).setDepth(-40);
    const parts: Phaser.GameObjects.GameObject[] = [];
    cols.forEach((x, i) => {
      const hook = { x: x + anglerOffset(i), y: feet[r] + 30 + HOOK_EYE };
      const a = createAngler(scene, i, { x, y: feet[r] }, hook);
      a.setState({ pose: row.pose(i), look: row.look(i) });
      parts.push(a.object, a.line);
      add(a);
    });
    if (r === 2) {
      const net = createAngler(scene, 3, { x: 905, y: feet[r] }, { x: 905, y: feet[r] + 100 });
      net.setState({ pose: 'net' });
      parts.push(net.object, net.line);
      add(net);
      text(X0 + 905 * K, y + 22, 'Net cast', 16);
    }
    scene.add.container(X0, Y0, parts).setScale(K).setDepth(-50);
  });
}

/** 200 characters that end where a sentence ends, so a tag that shows them all is plainly whole. */
const LONG = `${'Một đáp án rất dài, để thử việc xếp chữ cho vừa tấm thẻ. '.repeat(3)}Hết rồi, không cắt chữ nào cả`;

function hooks(scene: Phaser.Scene, add: Add, text: (x: number, y: number, s: string, size?: number, originX?: number, color?: string) => Phaser.GameObjects.Text): void {
  const specs: { caption: string; answer: string; mode: HookMode }[] = [
    { caption: 'wraps, Vietnamese', answer: 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam', mode: 'carrying' },
    { caption: '200 characters, whole', answer: LONG, mode: 'carrying' },
    { caption: 'reveal: dimmed', answer: 'Sông Hồng', mode: 'dimmed' },
    { caption: 'empty', answer: '', mode: 'carrying' },
    { caption: 'short', answer: 'Paris', mode: 'carrying' },
    { caption: '200 "W", smaller type', answer: 'W'.repeat(200), mode: 'carrying' },
  ];
  const k = 0.45;
  // the hooks stand where the server puts them, so a tall tag has the real room above it
  const y = HOOKS[0].y;
  specs.forEach((s, i) => {
    const x = 720 + i * 150;
    const hook = createHook(scene, { x: 0, y });
    hook.setState({ answer: s.answer, mode: s.mode });
    scene.add.container(x, 535 - y * k, [hook.object, hook.tag]).setScale(k);
    add(hook);
    text(x, 562, s.caption, 14);
  });
}

type Text = (x: number, y: number, s: string, size?: number, originX?: number, color?: string) => Phaser.GameObjects.Text;

/** The swim area, the waterline and the hooks as the server sends them. */
const SWIM = { left: 20, right: 1580, top: 200, bottom: 880 };
const HOOKS = [260, 620, 980, 1340].map(x => ({ x, y: 330 }));

function octopi(scene: Phaser.Scene, add: Add, text: Text): void {
  // each is drawn at a scale that keeps it inside its band: its mantle 112 up, its arms 230 down, times its growth
  const specs: { x: number; pose: OctopusPose; streak: number | null; caption: string; k: number }[] = [
    { x: 62, pose: 'arriving', streak: null, caption: 'arriving', k: 0.4 },
    { x: 190, pose: 'holding', streak: 0, caption: 'holds 1x', k: 0.4 },
    { x: 350, pose: 'holding', streak: 10, caption: 'holds 3x', k: 0.16 },
    { x: 520, pose: 'spitting', streak: 5, caption: 'spits out 2x', k: 0.26 },
  ];
  for (const s of specs) {
    const o = createOctopus(scene);
    o.setPose(s.pose);
    const g = s.streak === null ? 1 : sizeOf(s.streak);
    o.setGrowth(g);
    const parts: Phaser.GameObjects.GameObject[] = [];
    const items: Live[] = [o];
    let fish: Fish | null = null;
    if (s.streak !== null) {
      fish = createFish(scene, s.streak === 10 ? 'koi' : s.streak === 5 ? 'tangerine' : 'angel');
      fish.setState({ name: '', streak: s.streak, slimed: s.pose === 'spitting' });
      if (s.pose === 'spitting') {
        // half out of the mouth, turned along the way out
        const out = o.leaving(g);
        fish.setPosition(out.x, out.y);
        fish.object.setRotation(o.spit.angle);
      } else fish.setPosition(o.belly.x, o.belly.y);
      // a held fish shows through the mantle, under the octopus; a spat one is over it, so it reads as leaving
      if (s.pose !== 'spitting') parts.push(fish.object);
      items.push(fish);
    }
    parts.push(o.object);
    if (fish && s.pose === 'spitting') parts.push(fish.object);
    if (fish) parts.push(fish.label);
    scene.add.container(s.x, 600 + 112 * g * s.k, parts).setScale(s.k);
    add(...items);
    text(s.x, 586, s.caption, 15);
  }
}

function jellies(scene: Phaser.Scene, add: Add, text: Text): void {
  [0, 1, 2].forEach(way => {
    const j = createJelly(scene, way, 0.7);
    j.object.setPosition(650 + way * 80, 650);
    scene.add.existing(j.object);
    add(j);
  });
  text(730, 594, 'three colourways', 15);
}

function nets(scene: Phaser.Scene, add: Add, text: Text): void {
  // each tile holds the whole stage under the net's highest reach, so a net near the surface stays in its tile
  const k = 0.11;
  const top = -250;
  const origin = 770 - top * k;
  const area = { left: 0, right: 1600, top: 460, bottom: 880 };
  const specs: { caption: string; progress: number; safe?: boolean; outcome?: NetOutcome }[] = [
    { caption: 'just cast', progress: 0.04 },
    { caption: 'half way', progress: 0.5 },
    { caption: 'near the surface', progress: 0.88 },
    { caption: 'safe: loose', progress: 0.5, safe: true },
    { caption: 'torn: fish free', progress: 0.45, outcome: 'torn' },
  ];
  const streaks = [0, 3, 10, 0, 5, 0, 10, 2, 0, 6];
  specs.forEach((s, n) => {
    const x = 20 + n * 190;
    const parts: Phaser.GameObjects.GameObject[] = [];
    parts.push(plate(scene, 0, top, 1600, 900 - top, 0x0b6fa8, 0.55, 0xffffff));
    parts.push(plate(scene, 0, 186, 1600, 8, 0xffffff, 0.7, 0xffffff));
    const hand = { x: 1275, y: 100 };
    const fish: { f: Fish; slot: number }[] = [];
    const count = 15;
    const slots = [...Array.from({ length: 10 }, (_, i) => 20 + i), 11, 13, 14, 16, 18];
    slots.slice(0, count).forEach((sl, i) => {
      const f = createFish(scene, ['tangerine', 'clown', 'puffer', 'angel', 'koi', 'guppy', 'tang', 'betta'][i % 8]);
      f.setState({ name: '', streak: i < 10 ? streaks[i] : 0 });
      fish.push({ f, slot: sl });
    });
    fish.forEach(({ f }) => parts.push(f.object, f.label));
    const net: Net = createNet(scene, area, C.sea.waterline);
    net.setProgress(s.progress);
    net.setSafe(!!s.safe);
    net.setAnchor(hand);
    net.setOutcome(s.outcome ?? 'none');
    parts.push(net.object);
    scene.add.container(x, origin, parts).setScale(k);
    const tornAt = { v: -1 };
    add(
      { tick: (t, motion) => {
        net.tick(t, motion);
        if (tornAt.v < 0) tornAt.v = t;
        fish.forEach(({ f, slot: sl }) => {
          const p = slot(sl);
          if (s.outcome === 'torn') f.setPosition(p.x, p.y - s.progress * 690 + Math.min(1, (t - tornAt.v) / 1300) * 60);
          else f.setPosition(p.x, p.y - net.lift);
          f.tick(t, motion);
        });
      }, destroy: () => { net.destroy(); fish.forEach(({ f }) => f.destroy()); } },
    );
    text(x + 2, 762, s.caption, 14, 0);
  });
}

/**
 * A panel shown by a camera of its own over part of the stage at real proportions. Everything in it
 * is built the way a scene builds: straight on the scene's display list at its `LAYER` depth, no
 * Container. `closeViews` keeps every object that is in a panel out of every other camera.
 */
interface View { cam: Phaser.Cameras.Scene2D.Camera; mine: Phaser.GameObjects.GameObject[] }

function openView(scene: Phaser.Scene, views: View[], at: { x: number; y: number }, region: { x: number; y: number; w: number; h: number }, k: number): { view: View; put: (...o: Phaser.GameObjects.GameObject[]) => void } {
  const ratio = stageScale(scene);
  plate(scene, at.x - 3, at.y - 3, region.w * k + 6, region.h * k + 6, 0x0b6fa8, 0.55, 0xffffff);
  const cam = scene.cameras.add(at.x * ratio, at.y * ratio, region.w * k * ratio, region.h * k * ratio);
  cam.setZoom(k * ratio).centerOn(region.x + region.w / 2, region.y + region.h / 2);
  const view: View = { cam, mine: [] };
  views.push(view);
  return { view, put: (...o) => { o.forEach(x => { scene.add.existing(x); view.mine.push(x); }); } };
}

/** Each camera ignores what is not its own, and the main one ignores what is in any panel. */
function closeViews(scene: Phaser.Scene, views: View[]): void {
  const all = scene.children.list.slice();
  const inView = new Set(views.flatMap(v => v.mine));
  scene.cameras.main.ignore([...inView]);
  views.forEach(v => v.cam.ignore(all.filter(o => !v.mine.includes(o))));
}

/**
 * The layers as a scene builds them, over a part of the stage: a few fish of mixed sizes, the
 * school over them, two hooks with their tags and the player's own 3x fish with its name in front.
 * Fish and names are hidden by the school; the hooks, the lines, the tags and the own fish are not.
 */
function layers(scene: Phaser.Scene, add: Add, text: Text, views: View[]): void {
  const region = { x: 400, y: 120, w: 800, h: 450 };
  const k = 0.4;
  const at = { x: 940, y: 602 };
  const { put } = openView(scene, views, at, region, k);
  const items: Live[] = [];
  const sea = createSea(scene, C.sea);
  put(sea.object);
  items.push(sea);
  // two anglers casting over their hooks
  [1, 2].forEach(i => {
    const a = createAngler(scene, i, { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY }, HOOKS[i]);
    a.setState({ pose: 'cast' });
    put(a.object, a.line);
    items.push(a);
  });
  // fish of mixed sizes: smaller on top of bigger by depthOf
  [[470, 420, 'tangerine', 0], [560, 500, 'puffer', 10], [760, 470, 'koi', 3], [880, 400, 'betta', 0], [1000, 520, 'clown', 5], [1120, 430, 'guppy', 7], [690, 360, 'angel', 2]].forEach(([x, y, id, streak]) => {
    const f = createFish(scene, id as string);
    f.setState({ name: 'Ánh', streak: streak as number });
    f.setPosition(x as number, y as number);
    f.object.setDepth(depthOf(streak as number));
    put(f.object, f.label);
    items.push(f);
  });
  const school = createSchool(scene, SWIM, C.sea.waterline);
  school.show();
  put(school.object);
  items.push(school);
  [{ p: HOOKS[1], answer: 'Sông Mê Kông', mode: 'locked' as HookMode }, { p: HOOKS[2], answer: 'Hà Nội', mode: 'carrying' as HookMode }].forEach(({ p, answer, mode }) => {
    const h = createHook(scene, p);
    h.setState({ answer, mode });
    put(h.object, h.tag);
    items.push(h);
  });
  const own = createFish(scene, 'clown');
  own.setState({ name: 'Lan', streak: 10 });
  own.setPosition(HOOKS[1].x + 20, HOOKS[1].y + 120);
  own.object.setDepth(LAYER.own + depthOf(10));
  own.label.setDepth(LAYER.ownLabel);
  put(own.object, own.label);
  items.push(own);
  add(...items);
  text(at.x + (region.w * k) / 2, 590, 'true layers, as a scene builds them', 13);
}

/**
 * A hook row at real proportions: the shore, the four anglers, and the tags, one of them a
 * 200-character answer shown whole. A tall tag grows upward over the shore, in front of the angler
 * behind it; that angler is the one asking, and its bubble stays clear of the tag.
 */
function hookRow(scene: Phaser.Scene, add: Add, text: Text, views: View[]): void {
  const region = { x: 95, y: 0, w: 1410, h: 380 };
  const k = 0.42;
  const at = { x: 20, y: 336 };
  const { put } = openView(scene, views, at, region, k);
  const items: Live[] = [];
  const sea = createSea(scene, C.sea);
  put(sea.object);
  items.push(sea);
  const answers: { answer: string; mode: HookMode }[] = [
    { answer: 'Paris', mode: 'carrying' },
    { answer: LONG, mode: 'carrying' },
    { answer: 'Sông Mê Kông', mode: 'locked' },
    { answer: 'Hà Nội', mode: 'right' },
  ];
  const ASKER = 1;
  const anglers = [0, 1, 2, 3].map(i => {
    const a = createAngler(scene, i, { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY }, HOOKS[i]);
    a.setState({ pose: i === ASKER ? 'asking' : 'cast' });
    put(a.object, a.line);
    items.push(a);
    return a;
  });
  const fish = createFish(scene, 'clown');
  fish.setState({ name: 'Lan', streak: 10 });
  fish.setPosition(HOOKS[2].x + 10, HOOKS[2].y + 40);
  fish.object.setDepth(LAYER.own + depthOf(10));
  fish.label.setDepth(LAYER.ownLabel);
  put(fish.object, fish.label);
  items.push(fish);
  answers.forEach((a, i) => {
    const h = createHook(scene, HOOKS[i], undefined, { wide: tagWideAt(HOOKS[i].x, HOOKS.map(p => p.x)) });
    h.setState(a);
    put(h.object, h.tag);
    items.push(h);
    if (i === ASKER) anglers[i].setState({ avoid: h.tagBox });
  });
  add(...items);
  text(at.x + (region.w * k) / 2, at.y + region.h * k + 14, 'a hook row at real proportions: the 200-character answer whole, over the shore, the asker\'s bubble clear of it', 13);
}

/** The whole sea at real proportions under the school: the shore, the waterline, the jellyfish down to the seabed. */
function wholeSea(scene: Phaser.Scene, add: Add, text: Text, views: View[]): void {
  const region = { x: 0, y: 0, w: UI.stage.w, h: UI.stage.h };
  const k = 0.18;
  const at = { x: 320, y: 42 };
  const { put } = openView(scene, views, at, region, k);
  const sea = createSea(scene, C.sea);
  put(sea.object);
  const school = createSchool(scene, SWIM, C.sea.waterline);
  school.show();
  put(school.object);
  add(sea, school);
  text(at.x + (region.w * k) / 2, at.y + region.h * k + 14, 'the whole sea under the school', 13);
}

/**
 * A net round that was not won, at real proportions: the sack hanging from the granddaughter's rope,
 * its neck at the waterline, the whole class of 30 fish at half size packed in it, one of them 3x,
 * and one marked as the player's own.
 */
function pulled(scene: Phaser.Scene, add: Add, text: Text, views: View[]): void {
  const region = { x: 1000, y: 0, w: 600, h: 520 };
  const k = 0.5;
  const at = { x: 1270, y: 600 };
  const { put } = openView(scene, views, at, region, k);
  const items: Live[] = [];
  const sea = createSea(scene, C.sea);
  put(sea.object);
  items.push(sea);
  let hand = { x: 1275, y: 100 };
  [2, 3].forEach(i => {
    const a = createAngler(scene, i, { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY }, HOOKS[i]);
    a.setState(i === 3 ? { pose: 'net' } : { pose: 'idle' });
    put(a.object, a.line);
    items.push(a);
    if (i === 3) hand = a.hand;
  });
  const MINE = 9;
  const streaks = Array.from({ length: 30 }, (_, i) => (i === 0 ? 10 : i === 1 ? 5 : i === MINE ? 3 : [0, 0, 1, 0, 2, 0, 0, 4, 0, 0][i % 10]));
  const fish = streaks.map((streak, i) => {
    const f = createFish(scene, ['tangerine', 'clown', 'puffer', 'angel', 'koi', 'guppy', 'tang', 'betta'][i % 8]);
    f.setState({ name: i === MINE ? 'Lan' : '', streak });
    f.setScale(PACK_SCALE);
    f.label.setVisible(i === MINE); // only the player's own name shows
    f.object.setDepth(i === MINE ? LAYER.own + depthOf(streak) : depthOf(streak));
    if (i === MINE) f.label.setDepth(LAYER.ownLabel);
    put(f.object, f.label);
    items.push(f);
    return f;
  });
  const net = createNet(scene, { left: 0, right: 1600, top: 460, bottom: 880 }, C.sea.waterline);
  net.setAnchor(hand);
  net.setOutcome('pulled');
  put(net.object);
  const mark = createMark(scene);
  put(mark.object);
  const packed = packFish(streaks.map((streak, i) => ({ size: sizeOf(streak), mine: i === MINE })), net.pack);
  items.push({
    tick: (t, motion) => {
      net.tick(t, motion);
      mark.tick(t, motion);
      fish.forEach((f, i) => {
        const p = net.carry(packed[i]);
        f.setPosition(p.x, p.y);
        f.object.setRotation(net.swing);
        f.tick(t, motion);
      });
      const m = net.carry(packed[MINE]);
      mark.place(m.x, m.y, sizeOf(streaks[MINE]), PACK_SCALE);
    },
    destroy: () => { net.destroy(); mark.destroy(); },
  });
  add(...items);
  text(at.x + (region.w * k) / 2, at.y + region.h * k + 12, 'pulled out: 30 fish at half size, one 3x, mine ringed', 13);
}
