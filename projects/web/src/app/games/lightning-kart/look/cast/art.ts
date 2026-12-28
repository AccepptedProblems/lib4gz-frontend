import { BACKS } from './backs';
import { CastId, HEADS } from './heads';
import { kartRearBack, kartRearFront, KartPaint, kartSideBack, kartSideFront, kartSteering } from './karts';
import { OUTFITS } from './outfits';
import { fist, INK, oval, Pen, tube } from './pen';

export type { CastId } from './heads';
export type { KartPaint, KartShape } from './karts';

export interface Art {
  svg: string;
  box: readonly [x: number, y: number, w: number, h: number];
}

/** Every side picture and every rear picture shares one box, with the ground at 0, so a driver or kart can be swapped without moving anything. */
export const SIDE_BOX = [-376, -604, 720, 632] as const;
export const REAR_BOX = [-228, -604, 456, 632] as const;
export const FACE_BOXES: Record<CastId, readonly [x: number, y: number, size: number]> = {
  zuri: [-130, -168, 260], otto: [-152, -176, 304], skip: [-132, -186, 298], bao: [-138, -240, 330], tuft: [-160, -176, 320], noor: [-138, -152, 302],
  nan: [-136, -228, 316], kai: [-146, -202, 306], jet: [-164, -178, 292], max: [-134, -186, 290], mai: [-168, -210, 338], tock: [-154, -186, 308],
  hop: [-138, -146, 276], zip: [-136, -188, 276], boom: [-150, -186, 300], bones: [-160, -174, 320],
};

const LARGE_FACE_BOXES: Record<CastId, readonly [x: number, y: number, size: number]> = {
  zuri: [-178, -226, 326], otto: [-155, -190, 310], skip: [-150, -194, 318], bao: [-146, -240, 332], tuft: [-160, -170, 320], noor: [-146, -170, 306],
  nan: [-142, -236, 330], kai: [-148, -200, 306], jet: [-164, -178, 292], max: [-130, -190, 326], mai: [-172, -212, 346], tock: [-160, -190, 320],
  hop: [-140, -146, 280], zip: [-138, -188, 280], boom: [-190, -272, 380], bones: [-160, -184, 320],
};

const REAR_HEAD_Y = -324;

function sideView(p: Pen, id: CastId, kart: KartPaint): void {
  const o = OUTFITS[id], { scale, dy = 0, pose } = o.head;
  o.behind?.(p);
  kartSideBack(p, kart);
  p.sh('M-104,-228C-116,-196 -112,-160 -116,-128L-12,-128C-14,-160 -14,-200 -26,-228Z', o.top[0], { s: o.top[1], o: [-10, -4], x: o.chest });
  p.sh(tube([[-34, -206, 34], [36, -218, 31], [82, -274, 27]]), o.arm[0], { s: o.arm[1], o: [-6, -4] });
  fist(p, 86, -280, 208, o.glove, 1);
  kartSteering(p);
  p.sh('M-98,-236C-80,-224 -48,-224 -30,-236L-30,-214C-48,-204 -80,-204 -100,-214Z', o.collar[0], { s: o.collar[1] });
  p.g(`translate(-52 ${-312 + dy}) rotate(3) scale(${scale})`, () => HEADS[id](p, pose));
  p.sh(tube([[-88, -200, 36], [-42, -164, 32], [6, -170, 27]]), o.arm[0], { s: o.arm[1] });
  fist(p, 6, -170, -100, o.glove, -1);
  kartSideFront(p, kart);
}

function rearView(p: Pen, id: CastId, kart: KartPaint): void {
  const o = OUTFITS[id];
  kartRearBack(p);
  for (const f of [-1, 1]) p.sh(tube([[f * 52, -218, 42], [f * 96, -196, 38], [f * 88, -150, 32]]), o.arm[0], { s: o.arm[1] });
  p.sh('M-62,-240C-76,-200 -72,-160 -76,-120L76,-120C72,-160 76,-200 62,-240Z', o.top[0], { s: o.top[1], o: [-10, -4], x: o.back });
  if (id === 'zuri') for (const f of [-1, 1]) p.sh(oval(f * 92, -258, 11), '#FFC933', { lw: 3 });
  p.g(`translate(0 ${REAR_HEAD_Y + (o.head.dy ?? 0)}) scale(${o.head.scale})`, () => BACKS[id](p));
  kartRearFront(p, kart);
}

function sheet(uid: string, box: Art['box'], draw: (p: Pen) => void, contour = 7, tiny = false): Art {
  const k = tiny ? 2.1 : 1;
  const edge = new Pen(uid, { mode: 'ink', extra: contour, k, tiny });
  const pen = new Pen(uid, { k, tiny });
  draw(edge);
  draw(pen);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${box[2]}" height="${box[3]}">${edge}${pen}</svg>`, box };
}

export function sideArt(id: CastId, kart: KartPaint): Art {
  return sheet('s', SIDE_BOX, (p) => sideView(p, id, kart));
}

export function rearArt(id: CastId, kart: KartPaint): Art {
  return sheet('r', REAR_BOX, (p) => rearView(p, id, kart));
}

export function kartArt(kart: KartPaint): Art {
  return sheet('k', [-376, -420, 720, 448], (p) => { kartSideBack(p, kart); kartSteering(p); kartSideFront(p, kart); });
}

export function faceArt(id: CastId, tiny = false): Art {
  const [x, y, s] = (tiny ? FACE_BOXES : LARGE_FACE_BOXES)[id];
  return sheet('f', [x - 8, y - 8, s + 16, s + 16], (p) => HEADS[id](p), tiny ? 12 : 7, tiny);
}

export function flameArt(): Art {
  return sheet('b', [-52, -40, 104, 156], (p) => {
    p.sh('M-26,-8C-26,-30 26,-30 26,-8C28,18 42,26 38,56C30,50 26,46 22,42C22,64 14,84 2,102C-6,86 -14,72 -16,48C-22,54 -28,56 -36,58C-34,34 -26,22 -26,-8Z', '#2F8CFF', { s: '#1A56D6', o: [-5, -5], ink: INK });
    p.fl('M-17,-6C-17,-22 17,-22 17,-6C18,18 20,40 3,70C-14,44 -18,18 -17,-6Z', '#6FE0FF');
    p.fl('M-9,-4C-9,-14 9,-14 9,-4C10,12 10,24 2,40C-8,24 -10,12 -9,-4Z', '#FFFFFF');
  }, 5);
}
