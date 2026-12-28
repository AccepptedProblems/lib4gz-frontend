import { CastId, HeadPose } from './heads';
import { band, bow, Glove, INK, oval, Pen, pf, Point, ps, puff, tube } from './pen';

type Pair = [fill: string, shade: string];

export interface Outfit {
  top: Pair;
  arm: Pair;
  glove: Glove;
  collar: Pair;
  /** Drawn inside the chest, clipped to it: the pattern of the shirt from the side and from behind. */
  chest?: string;
  back?: string;
  head: { scale: number; dy?: number; pose?: HeadPose };
  /** Whatever flies or sits behind the driver from the side. */
  behind?: (p: Pen) => void;
}

const WHITE: Glove = { g: '#FFFFFF', gs: '#C4D2F0', c: '#FFC933', cs: '#E8962A' };
const lines = (x0: number, x1: number, ys: number[], col: string, w: number): string => ps(ys.map((y) => `M${x0},${y}L${x1},${y}`).join(''), col, w);

function scarf(p: Pen, pts: Point[], [fill, shade]: Pair, x?: string): void {
  p.sh(tube(pts), fill, { s: shade, o: [-2, -7], x });
}

export const OUTFITS: Record<CastId, Outfit> = {
  zuri: {
    top: ['#F2437A', '#BE2468'], arm: ['#F2437A', '#BE2468'], glove: WHITE, collar: ['#FFFFFF', '#C4D2F0'], head: { scale: 0.96, pose: { wind: true, turn: 9 } },
    chest: band(-124, 0, -160, 5, 12, 9), back: band(-90, 90, -176, 4, 16, 10),
    behind: (p) => {
      p.ln('M-196,-238C-230,-300 -236,-352 -262,-392', '#FFFFFF', 3.5, { solid: true });
      p.ln('M-300,-352C-330,-336 -318,-312 -346,-300', '#FFFFFF', 4.5, { solid: true });
      for (const [x, y, r, c] of [[-318, -336, -40, '#FFC933'], [-344, -302, 20, '#F2437A']] as [number, number, number, string][]) { const b = bow(x, y, r, 0.72); p.g(b.t, () => p.sh(b.d, c)); }
      p.g('translate(-268 -412) rotate(38) scale(.86)', () => {
        p.sh('M0,-84L68,-18L0,92L-68,-18Z', '#FFC933', { x: pf('M0,-84L68,-18L0,-18Z', '#17B8B0') + pf('M0,-18L-68,-18L0,92Z', '#F98A3C') + pf('M0,-18L68,-18L0,92Z', '#FFFFFF') + pf('M0,92L68,-18L54,-18L0,70Z', '#C4D2F0') });
        p.ln('M0,-84L0,92M-68,-18L68,-18', INK, 3.2);
      });
    },
  },
  otto: { top: ['#E03A35', '#A81E3A'], arm: ['#FFF1D6', '#E3C39C'], glove: { g: '#8A5A3A', gs: '#62392C', c: '#FFC933', cs: '#E8962A' }, collar: ['#FFF1D6', '#E3C39C'], head: { scale: 0.88, dy: 4 }, back: pf('M-40,-250L-20,-250L30,-110L10,-110ZM40,-250L20,-250L-30,-110L-10,-110Z', '#FFF1D6') },
  skip: { top: ['#A5673B', '#74402F'], arm: ['#8FD43A', '#4FA23B'], glove: { g: '#8FD43A', gs: '#4FA23B', c: '#FFFFFF', cs: '#C4D2F0' }, collar: ['#FF6B3D', '#C93E3A'], head: { scale: 0.92, dy: 6 }, back: ps('M-44,-210C-20,-196 20,-196 44,-210M-50,-176C-20,-162 20,-162 50,-176', '#74402F', 6) },
  bao: { top: ['#FFC62E', '#E88F1F'], arm: ['#FFC62E', '#E88F1F'], glove: { g: '#FFFFFF', gs: '#C4D2F0', c: '#3FB4F2', cs: '#1F7FCB' }, collar: ['#2B3A86', '#1B2258'], head: { scale: 0.96 }, chest: lines(-124, 0, [-150], '#FFF3B0', 11), back: lines(-90, 90, [-168], '#FFF3B0', 13) },
  tuft: { top: ['#3B5BE8', '#2436A6'], arm: ['#FFF8EC', '#CFC3EA'], glove: { g: '#FF7A3D', gs: '#D04A35', c: '#FFFFFF', cs: '#C4D2F0' }, collar: ['#FFF8EC', '#CFC3EA'], head: { scale: 1, dy: 8 }, chest: band(-124, 0, -160, 5, 12, 9), back: band(-90, 90, -176, 4, 16, 10),
    behind: (p) => p.sh(puff(-66, -176, 58, 54, 10, { phase: 0.2 }), '#FFF8EC', { s: '#CFC3EA', o: [-8, -8] }),
  },
  noor: { top: ['#FFFFFF', '#BFCDEE'], arm: ['#FFFFFF', '#BFCDEE'], glove: { g: '#FF7A5C', gs: '#D44A4C', c: '#FFC933', cs: '#E8962A' }, collar: ['#12A88F', '#08766F'], head: { scale: 0.92, dy: -2 }, chest: pf('M-124,-156H0V-140H-124Z', '#FF7A5C'), back: pf('M-90,-180H90V-160H-90Z', '#FF7A5C') },
  nan: {
    top: ['#B22F66', '#7E1E55'], arm: ['#B22F66', '#7E1E55'], glove: { g: '#FFFFFF', gs: '#C4D2F0', c: '#FF9F5A', cs: '#D9683B' }, collar: ['#FFE9C9', '#E0BE95'], head: { scale: 0.92, dy: -2 }, chest: ps('M-124,-170L-104,-158L-84,-170L-64,-158L-44,-170L-24,-158L-4,-170', '#FF9F5A', 6), back: ps('M-80,-186L-60,-172L-40,-186L-20,-172L0,-186L20,-172L40,-186L60,-172L80,-186', '#FF9F5A', 7),
    behind: (p) => scarf(p, [[-70, -224, 26], [-128, -250, 30], [-186, -236, 32], [-240, -266, 28], [-276, -262, 16]], ['#FFE9C9', '#E0BE95'], ps('M-112,-200L-116,-290M-156,-200L-158,-290M-198,-200L-202,-290M-240,-210L-250,-310', '#FF9F5A', 12)),
  },
  kai: { top: ['#16A9DB', '#0B78B8'], arm: ['#C98755', '#9F5F41'], glove: { g: '#FF7A2F', gs: '#CF4F22', c: '#FFFFFF', cs: '#C4D2F0' }, collar: ['#FFFFFF', '#C4D2F0'], head: { scale: 0.96 }, chest: ps('M-124,-150C-104,-166 -84,-134 -64,-150C-44,-166 -24,-134 -4,-150', '#FFFFFF', 7), back: ps('M-90,-172C-66,-190 -44,-156 -20,-172C4,-190 26,-156 50,-172C66,-184 80,-172 90,-166', '#FFFFFF', 8) },
  jet: { top: ['#FFFFFF', '#C4CDEA'], arm: ['#4B4770', '#322E55'], glove: { g: '#4B4770', gs: '#322E55', c: '#C6F135', cs: '#83BE26' }, collar: ['#C6F135', '#83BE26'], head: { scale: 0.96 }, chest: pf('M-124,-176L0,-150V-130L-124,-156Z', '#C6F135'), back: pf('M-14,-250H14V-110H-14Z', '#C6F135') },
  max: { top: ['#FFFFFF', '#C4D2F0'], arm: ['#C58A5C', '#9A5F45'], glove: { g: '#FFD23F', gs: '#E09A28', c: '#E8503A', cs: '#B52F35' }, collar: ['#E8503A', '#B52F35'], head: { scale: 0.96, dy: 2 }, chest: lines(-124, 0, [-200, -176, -152], '#3FA0E6', 10), back: lines(-90, 90, [-216, -190, -164], '#3FA0E6', 11) },
  mai: {
    top: ['#8B5FE0', '#5F3CB4'], arm: ['#8B5FE0', '#5F3CB4'], glove: { g: '#FFFFFF', gs: '#CDC6F0', c: '#FFC933', cs: '#E8962A' }, collar: ['#FFFFFF', '#CDC6F0'], head: { scale: 0.92, dy: 0 }, back: ps('M0,-250L0,-110', '#FFC933', 5),
    behind: (p) => p.sh('M-92,-212C-146,-240 -190,-214 -232,-236C-256,-248 -276,-238 -292,-246C-288,-206 -262,-186 -228,-190C-190,-194 -140,-176 -100,-184Z', '#8B5FE0', { s: '#5F3CB4', o: [-3, -11], x: ps('M-120,-206C-170,-214 -210,-200 -262,-218', '#B79AF2', 5) }),
  },
  tock: { top: ['#6FD9B4', '#3BA38E'], arm: ['#8E9CC8', '#5F6CA0'], glove: { g: '#FFFFFF', gs: '#C4D2F0', c: '#E98A4B', cs: '#B4562F' }, collar: ['#D5DDF2', '#8E9CC8'], head: { scale: 0.86, dy: 6 }, chest: pf('M-92,-196H-42V-158H-92Z', '#FFFBEF'), back: pf('M-34,-222H34V-172H-34Z', '#3BA38E') },
  hop: { top: ['#F4566A', '#BE2F58'], arm: ['#8CCB3F', '#4E9438'], glove: WHITE, collar: ['#FFFFFF', '#C4D2F0'], head: { scale: 0.96, dy: 4 }, chest: pf(oval(-64, -170, 18), '#FFFFFF'), back: pf(oval(0, -186, 26), '#FFFFFF') },
  zip: {
    top: ['#FFDF8C', '#E8A958'], arm: ['#FFDF8C', '#E8A958'], glove: { g: '#FF7A3D', gs: '#D04A35', c: '#FFFFFF', cs: '#C4D2F0' }, collar: ['#FF9A3D', '#CF6A2C'], head: { scale: 1, dy: 6 },
    back: pf('M-90,-260H90V-100H-90Z', '#E94C9D') + ps('M0,-178C10,-196 32,-186 30,-164C26,-136 -20,-132 -34,-160C-50,-198 -18,-228 20,-222C56,-216 72,-184 66,-150', '#FF9A3D', 13),
    behind: (p) => p.sh(oval(-146, -222, 82, 78), '#E94C9D', { s: '#AE2A80', o: [-10, -9], x: ps('M-146,-222C-136,-238 -118,-230 -120,-212C-124,-190 -160,-186 -174,-208C-190,-238 -164,-270 -132,-266C-92,-262 -78,-220 -98,-186', '#FF9A3D', 14) }),
  },
  boom: { top: ['#2F62C8', '#1F3F92'], arm: ['#2F62C8', '#1F3F92'], glove: { g: '#FFFFFF', gs: '#C4D2F0', c: '#FFD23F', cs: '#E09A28' }, collar: ['#EE4A4A', '#B02A4A'], head: { scale: 0.9, dy: -2 }, chest: lines(-90, -34, [-204, -184, -164, -144], '#FFD23F', 6), back: ps('M-70,-240L60,-120', '#FFD23F', 13) },
  bones: {
    top: ['#443C68', '#2A2348'], arm: ['#443C68', '#2A2348'], glove: { g: '#FFF9E8', gs: '#D3C9E6', c: '#FFC933', cs: '#E0862A' }, collar: ['#FFC933', '#E0862A'], head: { scale: 0.96 }, chest: lines(-90, -34, [-200, -182, -164, -146], '#FFF9E8', 8), back: pf('M-90,-260H90V-100H-90Z', '#19C2B4') + pf('M-8,-222L-26,-180H-10L-18,-146L20,-190H4L14,-222Z', '#FFF9E8'),
    behind: (p) => p.sh('M-84,-226C-134,-250 -176,-216 -222,-232C-250,-242 -270,-226 -296,-234C-290,-186 -262,-160 -222,-164C-180,-168 -130,-150 -96,-160Z', '#19C2B4', { s: '#0E8890', o: [-3, -13], x: ps('M-116,-206C-164,-206 -206,-190 -262,-206', '#7BEBDD', 5) }),
  },
};
