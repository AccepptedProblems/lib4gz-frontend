import { badge, BOLT, ell, INK, oval, Pen, pf, ps, tube } from './pen';

export type KartShape = 'classic' | 'rocket' | 'tank' | 'beetle' | 'hotrod' | 'tub' | 'bones';

export interface KartPaint {
  shape: KartShape;
  body: string;
  trim: string;
  accent: string;
}

const TYRE = '#574E7D', TYRE_S = '#3A3160', TREAD = '#2B2347', METAL = '#8E9CC8', METAL_S = '#5F6CA0', PALE = '#D5DDF2';

function mix(a: string, b: string, t: number): string {
  const at = (c: string, i: number): number => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
const dark = (c: string): string => mix(c, '#5A2A78', 0.36);
const light = (c: string): string => mix(c, '#FFFFFF', 0.34);

function wheel(p: Pen, x: number, y: number, r: number, dx: number, dy: number, hub: string): void {
  p.union([oval(x + dx, y + dy, r * 0.88, r), oval(x + dx / 2, y + dy / 2, r * 0.88, r)], TREAD, { lw: 1.9 });
  p.sh(oval(x, y, r * 0.88, r), TYRE, { s: TYRE_S, o: [-6, -6] });
  p.sh(oval(x, y, r * 0.54, r * 0.61), hub, { s: dark(hub), o: [-4, -5] });
  p.sh(oval(x, y, r * 0.2, r * 0.23), '#FFFFFF', { lw: 3 });
}

function skull(p: Pen, x: number, y: number, s: number): void {
  p.g(`translate(${x} ${y}) scale(${s})`, () => {
    p.sh('M-40,-6C-42,-34 -22,-46 0,-46C22,-46 42,-34 40,-6C40,8 32,12 24,16L24,34L-24,34L-24,16C-32,12 -40,8 -40,-6Z', '#FFF9E8', { s: '#D3C9E6', o: [-5, -6], x: ell(-16, -6, 11, 13, '#3A2458') + ell(16, -6, 11, 13, '#3A2458') + pf('M0,6L6,16L-6,16Z', '#3A2458') + ps('M-10,20V36M0,20V36M10,20V36', INK, 3) });
  });
}

function duck(p: Pen, x: number, y: number, s: number): void {
  p.g(`translate(${x} ${y}) scale(${s})`, () => {
    p.sh('M-40,6C-46,-16 -20,-22 -4,-14C-12,-44 40,-50 36,-18C44,14 28,26 0,26C-24,26 -36,20 -40,6Z', '#FFD028', { s: '#F29A12', o: [-5, -6] });
    p.sh('M32,-26L52,-22L34,-12Z', '#FF7A3D', { lw: 3 });
    p.fl(oval(20, -28, 4), INK);
  });
}

function stripeWing(p: Pen, k: KartPaint): void {
  p.sh('M-292,-208L-190,-256L-124,-248L-222,-196Z', k.trim, { s: dark(k.trim), o: [-3, -10], x: pf('M-252,-190L-158,-262L-140,-262L-232,-188Z', k.body) });
  p.sh('M-222,-196L-124,-248L-124,-236L-222,-182Z', dark(k.trim));
  p.sh('M-306,-246C-306,-254 -300,-256 -292,-254L-220,-240C-212,-238 -208,-232 -208,-224L-208,-176C-208,-168 -214,-166 -222,-168L-294,-184C-302,-186 -306,-192 -306,-200Z', k.accent, { s: dark(k.accent), o: [-7, -7] });
  badge(p, -258, -211, 23, k.body);
}

const SIDE_REAR: Record<KartShape, (p: Pen, k: KartPaint) => void> = {
  classic: (p, k) => {
    p.sh('M-176,-196L-122,-222L-122,-262L-136,-268L-176,-252Z', k.accent, { s: dark(k.accent) });
    for (const x of [-206, -164]) p.sh(`M${x},-206L${x + 14},-210L${x + 40},-120L${x + 22},-116Z`, METAL, { s: METAL_S, o: [-5, 0] });
    stripeWing(p, k);
  },
  rocket: (p, k) => {
    p.sh('M-262,-160L-318,-184C-330,-186 -334,-86 -320,-84L-262,-98Z', METAL, { s: METAL_S, o: [0, -14] });
    p.sh('M-128,-150C-160,-190 -196,-256 -262,-286C-270,-288 -276,-282 -272,-274C-256,-226 -250,-180 -246,-116Z', k.trim, { s: dark(k.trim), o: [-6, -8], x: pf('M-290,-300L-200,-300L-226,-240L-290,-240Z', k.accent) });
  },
  tank: (p, k) => {
    p.sh(tube([[-222, -120, 18], [-218, -212, 18], [-168, -250, 18], [-116, -236, 18], [-110, -150, 18]]), METAL, { s: METAL_S, o: [-4, -5] });
    p.sh(oval(-236, -168, 44, 46), TYRE, { s: TYRE_S, o: [-6, -6] });
    p.sh(oval(-236, -168, 21, 22), k.accent, { s: dark(k.accent) });
  },
  beetle: (p, k) => {
    p.sh('M-262,-96C-280,-176 -226,-238 -160,-226C-132,-220 -120,-190 -118,-136Z', k.body, { s: dark(k.body), o: [-8, -12], x: ps('M-226,-92C-240,-150 -214,-200 -178,-232M-176,-92C-186,-150 -168,-196 -140,-226', k.trim, 19) });
    for (const [x, y] of [[-236, -276], [-184, -290]]) { p.ln(`M${x + 38},-216C${x + 30},-250 ${x + 20},${y + 18} ${x},${y}`, INK, 7, { solid: true }); p.sh(oval(x, y, 12), k.trim, { lw: 3 }); }
  },
  hotrod: (p, k) => {
    for (const [i, x] of [-228, -190, -152].entries()) p.sh(`M${x},-120L${x - 28},-${230 + i * 12}C${x - 26},-${244 + i * 12} ${x + 2},-${246 + i * 12} ${x + 4},-${232 + i * 12}L${x + 28},-120Z`, PALE, { s: METAL, o: [-7, 0], x: ps(`M${x - 40},-${206 + i * 12}L${x + 40},-${214 + i * 12}`, k.trim, 9) });
  },
  tub: (p) => {
    p.sh(tube([[-206, -110, 14], [-212, -300, 14], [-196, -372, 14], [-150, -388, 14], [-118, -372, 14]]), METAL, { s: METAL_S, o: [-3, -4] });
    p.sh('M-152,-366C-148,-392 -92,-392 -84,-362L-76,-344L-160,-344Z', PALE, { s: METAL, o: [-5, -5] });
    for (const x of [-142, -118, -94]) p.sh(`M${x},-330C${x + 8},-318 ${x + 8},-310 ${x},-308C${x - 8},-310 ${x - 8},-318 ${x},-330Z`, '#7FD0FF', { lw: 2.6 });
  },
  bones: (p, k) => {
    for (const x of [-206, -164]) p.sh(`M${x},-206L${x + 14},-210L${x + 40},-120L${x + 22},-116Z`, k.body, { s: dark(k.body), o: [-5, 0] });
    p.union([tube([[-286, -214, 24], [-140, -246, 24]]), oval(-292, -226, 17), oval(-288, -198, 17), oval(-136, -260, 17), oval(-128, -234, 17)], k.body, { lw: 1.9 });
  },
};

export function kartSideBack(p: Pen, k: KartPaint): void {
  if (p.color) p.raw('<ellipse cx="10" cy="0" rx="286" ry="17" fill="#10264D" fill-opacity=".2" stroke="none"/>');
  wheel(p, 250, -84, 44, 24, -9, k.accent);
  SIDE_REAR[k.shape](p, k);
  if (k.shape === 'bones') {
    p.union([tube([[-222, -112, 26], [-60, -162, 24], [120, -150, 22], [286, -106, 20]])], k.body, { lw: 1.9 });
  } else if (k.shape === 'tub') {
    p.sh('M-262,-160C-262,-184 -240,-192 -210,-192L190,-184C216,-184 226,-172 224,-156C160,-140 -200,-140 -262,-160Z', k.body, { s: dark(k.body), o: [0, -14] });
  } else {
    p.sh('M-232,-120L-150,-178C-60,-190 40,-186 100,-172C180,-160 240,-140 300,-112L214,-62L-226,-62Z', light(k.body), { s: k.body, o: [0, -26] });
  }
  p.sh('M-128,-138C-124,-168 40,-172 66,-150C76,-136 40,-122 -40,-122C-90,-122 -126,-126 -128,-138Z', mix(dark(k.body), INK, 0.6));
  p.sh('M-134,-136C-150,-184 -142,-226 -122,-234C-98,-238 -90,-214 -86,-130Z', TYRE, { s: TYRE_S });
}

const POD = 'M-240,-92C-250,-116 -240,-138 -210,-142L-120,-146C-84,-146 -64,-128 -30,-124L96,-118C146,-112 190,-98 214,-74L216,-42C150,-26 -130,-24 -226,-40C-238,-54 -242,-74 -240,-92Z';
const NOSE = 'M206,-86C232,-108 268,-124 296,-126C318,-120 322,-92 312,-78L228,-36C212,-46 204,-66 206,-86Z';

function pod(p: Pen, k: KartPaint, x = ''): void {
  p.sh(POD, k.body, { s: dark(k.body), o: [-5, -15], x: ps('M-226,-118C-200,-132 -150,-134 -116,-132', light(k.body), 7) + x });
}
const band = (k: KartPaint): string => pf('M-250,-52C-120,-38 120,-38 230,-56L230,-46C120,-28 -120,-28 -250,-42Z', k.trim);

function bumper(p: Pen, fill = TYRE, shade = TYRE_S): void {
  p.sh('M212,-40L320,-92C330,-94 334,-80 326,-74L222,-22C210,-20 204,-34 212,-40Z', fill, { s: shade, o: [0, -7] });
}

const SIDE_FRONT: Record<KartShape, (p: Pen, k: KartPaint) => void> = {
  classic: (p, k) => {
    pod(p, k, band(k));
    p.sh(NOSE, k.body, { s: dark(k.body), o: [-5, -9], x: pf('M200,-58L330,-122L330,-104L206,-40Z', k.trim) });
    bumper(p);
  },
  rocket: (p, k) => {
    pod(p, k, pf('M-260,-72L240,-92L240,-74L-260,-52Z', k.trim));
    p.sh('M198,-112C254,-126 306,-108 336,-70C300,-40 250,-30 204,-34C192,-58 190,-90 198,-112Z', k.trim, { s: dark(k.trim), o: [-6, -12] });
    p.sh('M186,-114L206,-116L212,-34L192,-32Z', k.accent, { s: dark(k.accent), o: [-4, 0] });
  },
  tank: (p, k) => {
    p.sh('M-250,-134Q-250,-150 -234,-150L-96,-150L-66,-130L180,-126Q206,-124 212,-104L216,-34L-250,-34Z', k.body, { s: dark(k.body), o: [-6, -16], x: pf('M-260,-60H230V-46H-260Z', k.trim) });
    for (const x of [-226, -196, 156, 186]) p.sh(oval(x, -112, 6), PALE, { lw: 2.6 });
    p.sh('M206,-120L290,-140Q316,-142 318,-118L318,-74L224,-32L206,-40Z', k.body, { s: dark(k.body), o: [-6, -10] });
    p.sh('M212,-56L322,-112Q338,-114 338,-92Q338,-76 324,-70L224,-16Q208,-14 208,-34Z', METAL, { s: METAL_S, o: [0, -10] });
  },
  beetle: (p, k) => {
    p.sh('M-262,-96C-256,-142 -196,-158 -120,-148C-70,-126 40,-132 104,-124C180,-126 280,-126 316,-76C314,-40 240,-26 200,-26L-226,-30C-256,-40 -264,-70 -262,-96Z', k.body, { s: dark(k.body), o: [-5, -16], x: ps('M-250,-160L-226,-20M112,-140L92,-20M214,-140L196,-20', k.trim, 20) });
    p.sh(oval(286, -92, 19, 20), '#FFF6C8', { s: '#F2C95A', o: [-4, -4] });
  },
  hotrod: (p, k) => {
    pod(p, k, pf('M-60,-20C-20,-60 20,-40 60,-84C70,-56 100,-70 126,-104C132,-70 170,-70 230,-86V-10H-60Z', k.trim) + pf('M20,-20C50,-46 70,-34 100,-62C112,-42 150,-48 230,-58V-10H20Z', k.accent));
    p.sh('M200,-92L318,-104C336,-100 338,-64 322,-56L206,-34C198,-52 196,-72 200,-92Z', k.body, { s: dark(k.body), o: [-5, -10], x: ps('M296,-120V-40M308,-120V-40M320,-120V-40', PALE, 5) });
  },
  tub: (p, k) => {
    p.sh('M-250,-142L206,-138C222,-138 226,-120 218,-104C202,-54 160,-32 110,-30L-150,-32C-206,-34 -240,-64 -254,-116C-258,-132 -258,-142 -250,-142Z', k.body, { s: dark(k.body), o: [-6, -14], x: [[-150, -70], [-70, -52], [30, -76], [110, -56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${k.trim}"/>`).join('') });
    p.sh('M-262,-156C-262,-166 -254,-168 -246,-168L206,-160C232,-160 232,-132 206,-132L-246,-136C-258,-136 -262,-144 -262,-156Z', '#FFFFFF', { s: '#C4D2F0', o: [0, -10] });
    p.sh('M212,-86L290,-108C306,-106 308,-70 296,-64L218,-34Z', METAL, { s: METAL_S, o: [0, -12] });
    duck(p, 176, -184, 0.86);
  },
  bones: (p, k) => {
    p.union([tube([[-232, -70, 30], [0, -54, 28], [214, -60, 26]]), tube([[-232, -118, 24], [-150, -138, 22], [-90, -120, 22]])], k.body, { lw: 1.9 });
    for (const x of [-196, -150, -104, 24, 66, 108]) p.sh(tube([[x, -132, 15], [x + 16, -92, 15], [x + 2, -50, 15]]), k.body, { s: dark(k.body), o: [-4, -4] });
    p.sh('M-60,-116H44V-40H-60Z', k.trim, { s: dark(k.trim), o: [-5, -5] });
    skull(p, 268, -86, 1.12);
  },
};

export function kartSideFront(p: Pen, k: KartPaint): void {
  SIDE_FRONT[k.shape](p, k);
  if (k.shape !== 'tub' && k.shape !== 'beetle') {
    p.g('translate(-34 -84) skewY(2)', () => {
      p.sh('M-44,-30H44Q52,-30 52,-22V22Q52,30 44,30H-44Q-52,30 -52,22V-22Q-52,-30 -44,-30Z', '#FFFFFF', { s: '#C4D2F0', o: [-5, -5] });
      p.sh(BOLT, '#FFD028', { s: '#F29A12', o: [-3, -2], lw: 3 });
    });
  }
  p.sh('M-250,-88L-284,-96C-292,-98 -294,-80 -286,-76L-250,-66Z', METAL, { s: METAL_S, o: [0, -7] });
  const big = k.shape === 'tank' || k.shape === 'hotrod' ? 68 : 60;
  wheel(p, -168, -big - 2, big, 24, -9, k.accent);
  wheel(p, 132, -48, 48, 22, -9, k.accent);
}

function tyre(p: Pen, x: number, y: number, w: number, h: number): void {
  const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
  p.sh(`M${l},${t + 22}Q${l},${t} ${l + 22},${t}H${r - 22}Q${r},${t} ${r},${t + 22}V${b - 22}Q${r},${b} ${r - 22},${b}H${l + 22}Q${l},${b} ${l},${b - 22}Z`, TYRE, { s: TYRE_S, o: [-9, -9], x: ps(`M${l},${y - h * 0.2}H${r}M${l},${y + 2}H${r}M${l},${y + h * 0.24}H${r}`, TREAD, 5) });
}

export function kartRearBack(p: Pen): void {
  if (p.color) p.raw('<ellipse cx="0" cy="-4" rx="214" ry="18" fill="#10264D" fill-opacity=".2" stroke="none"/>');
  tyre(p, -146, -84, 52, 92);
  tyre(p, 146, -84, 52, 92);
}

const TAIL = 'M-116,-134C-60,-148 60,-148 116,-134C130,-112 130,-60 118,-34C60,-22 -60,-22 -118,-34C-130,-60 -130,-112 -116,-134Z';

function tail(p: Pen, k: KartPaint, x = ''): void {
  p.sh(TAIL, k.body, { s: dark(k.body), o: [-9, -9], x: x + ps('M-100,-122C-80,-128 -60,-130 -40,-131', light(k.body), 7) });
}

function plate(p: Pen): void {
  p.g('translate(0 -84)', () => {
    p.sh('M-40,-32H40Q48,-32 48,-24V24Q48,32 40,32H-40Q-48,32 -48,24V-24Q-48,-32 -40,-32Z', '#FFFFFF', { s: '#C4D2F0', o: [-5, -5] });
    p.sh(BOLT, '#FFD028', { s: '#F29A12', o: [-3, -2], lw: 3 });
  });
}

function bar(p: Pen, fill = TYRE, shade = TYRE_S): void {
  p.sh('M-134,-46H134Q142,-46 142,-38V-30Q142,-20 132,-20H-132Q-142,-20 -142,-30V-38Q-142,-46 -134,-46Z', fill, { s: shade, o: [0, -9] });
}

const REAR: Record<KartShape, (p: Pen, k: KartPaint) => void> = {
  classic: (p, k) => {
    tail(p, k);
    bar(p);
    for (const f of [-1, 1]) p.sh(`M${f * 66 - 8},-190H${f * 66 + 8}L${f * 60 + 8},-126H${f * 60 - 8}Z`, METAL, { s: METAL_S, o: [-5, 0] });
    p.sh('M-172,-214C-60,-222 60,-222 172,-214V-180C60,-188 -60,-188 -172,-180Z', k.trim, { s: dark(k.trim), o: [0, -12], x: pf('M-172,-203C-60,-211 60,-211 172,-203V-196C60,-204 -60,-204 -172,-196Z', k.body) });
    for (const f of [-1, 1]) p.sh(`M${f * 168 - 12},-242Q${f * 168},-250 ${f * 168 + 12},-242V-166Q${f * 168},-158 ${f * 168 - 12},-166Z`, k.accent, { s: dark(k.accent), o: [-5, -4] });
    plate(p);
  },
  rocket: (p, k) => {
    for (const f of [-1, 1]) p.g(`scale(${f} 1)`, () => p.sh('M84,-124C112,-150 136,-196 148,-238C158,-242 166,-236 166,-226C166,-180 152,-130 122,-94Z', k.trim, { s: dark(k.trim), o: [-6 * f, -6], x: pf('M120,-260H180V-206H120Z', k.accent) }));
    tail(p, k, pf('M-130,-112H130V-94H-130Z', k.trim));
    bar(p);
    p.sh('M-12,-120L-8,-214Q0,-224 8,-214L12,-120Z', k.trim, { s: dark(k.trim), o: [-5, 0] });
    plate(p);
  },
  tank: (p, k) => {
    p.sh(tube([[-104, -120, 17], [-98, -210, 17], [-60, -232, 17], [60, -232, 17], [98, -210, 17], [104, -120, 17]]), METAL, { s: METAL_S, o: [-4, -5] });
    p.sh('M-128,-146H128Q140,-146 140,-134V-36H-140V-134Q-140,-146 -128,-146Z', k.body, { s: dark(k.body), o: [-9, -10], x: pf('M-150,-116H150V-104H-150Z', k.trim) });
    for (const x of [-116, 116]) p.sh(oval(x, -130, 6), PALE, { lw: 2.6 });
    p.sh('M-150,-54H150Q162,-54 162,-42V-26Q162,-14 150,-14H-150Q-162,-14 -162,-26V-42Q-162,-54 -150,-54Z', METAL, { s: METAL_S, o: [0, -10] });
    plate(p);
  },
  beetle: (p, k) => {
    p.sh('M-136,-44C-148,-134 -92,-182 0,-184C92,-182 148,-134 136,-44C80,-22 -80,-22 -136,-44Z', k.body, { s: dark(k.body), o: [-9, -10], x: ps('M-150,-132C-60,-164 60,-164 150,-132M-150,-66C-60,-92 60,-92 150,-66', k.trim, 21) });
    for (const f of [-1, 1]) { p.ln(`M${f * 44},-178C${f * 60},-196 ${f * 86},-204 ${f * 112},-206`, INK, 7, { solid: true }); p.sh(oval(f * 116, -206, 12), k.trim, { lw: 3 }); }
    bar(p);
  },
  hotrod: (p, k) => {
    for (const f of [-1, 1]) for (const x of [78, 108]) p.sh(`M${f * x - 11},-110V-212Q${f * x},-224 ${f * x + 11},-212V-110Z`, PALE, { s: METAL, o: [-6, 0], x: pf(`M${f * x - 20},-196h40v12h-40Z`, k.trim) });
    tail(p, k, pf('M-130,-26C-110,-90 -90,-70 -76,-112C-60,-74 -40,-92 -28,-60L28,-60C40,-92 60,-74 76,-112C90,-70 110,-90 130,-26Z', k.trim));
    bar(p, PALE, METAL);
    plate(p);
  },
  tub: (p, k) => {
    p.sh('M-134,-140H134C134,-80 116,-30 70,-28H-70C-116,-30 -134,-80 -134,-140Z', k.body, { s: dark(k.body), o: [-9, -9], x: [[-86, -100], [-40, -62], [44, -96], [84, -62], [2, -112]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${k.trim}"/>`).join('') });
    p.sh('M-138,-160H138Q152,-160 152,-146Q152,-132 138,-132H-138Q-152,-132 -152,-146Q-152,-160 -138,-160Z', '#FFFFFF', { s: '#C4D2F0', o: [0, -9] });
    duck(p, 0, -92, 1);
  },
  bones: (p, k) => {
    p.union([tube([[-112, -40, 26], [112, -40, 26]]), tube([[-96, -46, 20], [-112, -120, 20], [-60, -148, 20], [60, -148, 20], [112, -120, 20], [96, -46, 20]])], k.body, { lw: 1.9 });
    p.sh('M-84,-128H84V-58H-84Z', k.trim, { s: dark(k.trim), o: [-6, -6] });
    p.union([tube([[-150, -198, 22], [150, -198, 22]]), ...[-1, 1].flatMap((f) => [oval(f * 158, -212, 16), oval(f * 158, -184, 16)])], k.body, { lw: 1.9 });
    for (const f of [-1, 1]) p.sh(`M${f * 60 - 8},-190H${f * 60 + 8}V-146H${f * 60 - 8}Z`, k.body, { s: dark(k.body), o: [-5, 0] });
    skull(p, 0, -88, 1);
  },
};

export function kartRearFront(p: Pen, k: KartPaint): void {
  REAR[k.shape](p, k);
  if (k.shape !== 'bones') for (const f of [-1, 1]) p.sh(`M${f * 88 - 18},-110H${f * 88 + 18}V-92H${f * 88 - 18}Z`, '#FF8A3D', { s: '#D9502B', o: [-3, -4], lw: 3 });
  const w = k.shape === 'hotrod' || k.shape === 'tank' ? 86 : 72;
  tyre(p, -176, -64, w, 128);
  tyre(p, 176, -64, w, 128);
  for (const f of [-1, 1]) {
    p.sh(oval(f * 86, -54, 24, 23), PALE, { s: METAL, o: [-4, -4] });
    p.sh(oval(f * 86, -54, 14, 13), TREAD, { lw: 3 });
  }
}

export function kartSteering(p: Pen): void {
  p.sh(tube([[88, -122, 11], [44, -168, 10]]), METAL, { lw: 3 });
  p.g('translate(38 -178) rotate(-58)', () => {
    p.ln(oval(0, 0, 42, 18), INK, 14, { solid: true });
    p.ln(oval(0, 0, 42, 18), TYRE, 8);
  });
}
