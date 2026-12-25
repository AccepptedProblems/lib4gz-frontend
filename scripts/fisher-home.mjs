#!/usr/bin/env node
// Saves pictures of Tangerine Fisher's home as a teacher sees it: the quizzes with their icon pager and the finished
// games as one list that scrolls and loads more.
//
//   npm run build
//   node scripts/fisher-home.mjs <output folder> [moment ...]
//
// Moments: first (page 1 of the quizzes with the chevron pager, Previous off and Next on; the finished list at its top:
// 12 games loaded, 6 in view, the scroll thumb showing) and second (after pressing the quizzes' Next chevron: Previous on,
// Next off on the short last page; and after scrolling the finished list to its end with wheel events, so the next batch
// of 5 has loaded and the list shows rows beyond the first 12).
// Sizes: 1600 by 900 and a phone's 800 by 450 held sideways, as fisher-rounds.mjs. Files are named <moment>-<desktop|phone>.png.
//
// The game draws in a canvas, so there is no DOM to wait on. The page is ready when the fixtures have answered both
// first requests (and, for `second`, the two that carry a cursor) and a short settle time has passed. Next is pressed, and
// the wheel turned over the finished list, through the DevTools Protocol at their places on the stage (numbers of
// `C.ui.home` in constants.ts).
//
// It serves the existing build from dist/lib4gz-fe/browser on a local port, starts headless Brave (CHROME_BIN
// overrides the path) with a throwaway profile, and drives it over the DevTools Protocol: a fake signed-in teacher,
// every /api/ request answered here from small fixtures (the real backend is never reached; an /api/ call with no
// fixture fails the run). It fails if a request leaves for any host but the two font hosts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MOMENTS = ['first', 'second'];
const SIZES = [
  { name: 'desktop', width: 1600, height: 900, deviceScaleFactor: 1.25, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } },
  { name: 'phone', width: 800, height: 450, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } },
];
const OUT = process.argv[2];
const ASKED = process.argv.slice(3);
if (!OUT || ASKED.some(m => !MOMENTS.includes(m))) {
  console.error(`usage: node scripts/fisher-home.mjs <output folder> [${MOMENTS.join('|')} ...]`);
  process.exit(2);
}
const ROOT = fileURLToPath(new URL('../dist/lib4gz-fe/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const COURSE = 'crs_home';
const BASE = `/api/v1/courses/${COURSE}/games/tangerine-fisher`;
// In stage units (1600 by 900), with no open room: the quizzes' Next chevron (column x + width - chevronRight, top + 34)
// and the middle of the finished list's view (x 840 to 1540, y 210 to 690).
const NEXT = [40 + 740 - 46, 140 + 34];
const LIST_MIDDLE = [840 + 350, 210 + 240];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const answered = []; // /api/ requests answered from fixtures
const unknown = []; // /api/ requests with no fixture
const paged = []; // the paged requests answered since the last navigation: "quizzes", "quizzes?cursor", "finished", ...
const blocked = [];
const passedThrough = [];
const fulfilledIds = new Set();
const responseHosts = new Set();

const QUIZ_TITLES = ['Sea and sky', 'Rivers and lakes', 'Fractions at the market', 'The solar system', 'Verbs in the past', 'Our school year'];
const LAST_TITLES = ['Mountains of the world', 'Fish and their homes', 'Spelling bee'];
const GAME_TITLES = ['Sea and sky', 'Rivers and lakes', 'Fractions at the market', 'The solar system', 'Verbs in the past', 'Our school year', 'Mountains of the world', 'Fish and their homes', 'Spelling bee', 'Animals of the farm', 'Weather and seasons', 'Our town'];
const LAST_GAMES = ['Shapes and solids', 'Money and prices', 'Plants and seeds', 'Maps and directions', 'Stories of long ago'];
const quizRow = (title, i) => ({ id: `fqz_${i}`, title, questionCount: i % 4 === 3 ? 0 : 8 + i, updatedAt: 0 });
const gameRow = (title, i) => ({ id: `frm_${i}`, quizTitle: title, finishedAt: Date.UTC(2026, 10, 30 - i), endedEarly: i % 5 === 2, players: 3 + i });

function fixture(method, path, query) {
  if (method === 'GET' && path === `/api/v1/courses/${COURSE}/syllabus`) {
    const user = { id: 'usr_home', name: 'Cô Mai', email: 'mai@example.test', avatarUrl: null };
    return { status: 200, body: { course: {
      id: COURSE, code: 'HOME', title: 'Home pictures', description: null, visibility: 'PRIVATE', createdBy: user, settings: {}, createdAt: 0, updatedAt: 0,
      myEnrollment: { id: 'enr_home', role: 'TEACHER', status: 'ACTIVE', joinedAt: 0 },
    }, modules: [] } };
  }
  if (method === 'GET' && path === '/api/v1/users/me') {
    return { status: 200, body: { id: 'usr_home', username: 'mai', email: 'mai@example.test', name: 'Cô Mai', avatarUrl: null, role: 'TEACHER', emailVerified: true, googleConnected: false } };
  }
  if (method === 'GET' && path === '/api/v1/notifications/unseen-count') return { status: 200, body: { count: 3 } };
  if (method === 'GET' && path === `/api/v1/courses/${COURSE}/last-updates`) return { status: 200, body: { courseId: COURSE, lastUpdates: {} } };
  if (method === 'GET' && path === `${BASE}/rooms/open`) return { status: 200, body: { room: null } };
  for (const [column, tail, first, last, make, limit] of [['quizzes', '/quizzes', QUIZ_TITLES, LAST_TITLES, quizRow, '6'], ['finished', '/rooms/finished', GAME_TITLES, LAST_GAMES, gameRow, '12']]) {
    if (method === 'GET' && path === BASE + tail) {
      if (query.get('limit') !== limit) return null;
      const cursor = query.get('cursor');
      paged.push(cursor ? `${column}?cursor` : column);
      if (!cursor) return { status: 200, body: { items: first.map(make), nextCursor: `${column}_page2` } };
      if (cursor === `${column}_page2`) return { status: 200, body: { items: last.map((t, i) => make(t, i + first.length)), nextCursor: null } };
      return null;
    }
  }
  return null;
}

function serve() {
  const server = createServer((req, res) => {
    let path = '/';
    try { path = decodeURIComponent((req.url || '/').split('?')[0]); } catch { /* a bad escape serves the index */ }
    let file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(ROOT, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

function freePort() {
  return new Promise(ok => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

const sleep = ms => new Promise(ok => setTimeout(ok, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.waiting = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.id) {
        const w = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if (m.error) w.fail(new Error(`${w.method}: ${m.error.message}`)); else w.ok(m.result);
      } else (this.handlers.get(m.method) || []).forEach(h => h(m.params));
    });
  }
  send(method, params = {}) {
    const id = this.next++;
    return new Promise((ok, fail) => { this.waiting.set(id, { ok, fail, method }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  on(method, h) { this.handlers.set(method, [...(this.handlers.get(method) || []), h]); }
}

async function main() {
  if (!existsSync(join(ROOT, 'index.html'))) throw new Error(`no build in ${ROOT}: run npm run build first`);
  mkdirSync(resolve(OUT), { recursive: true });
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = mkdtempSync(join(tmpdir(), 'fisher-home-'));
  const debugPort = await freePort();
  let brave;
  let ws;
  const stop = async () => {
    try { ws?.close(); } catch { /* already closed */ }
    if (brave && brave.exitCode === null) {
      brave.kill('SIGTERM');
      for (let i = 0; i < 20 && brave.exitCode === null; i++) await sleep(100);
      if (brave.exitCode === null) brave.kill('SIGKILL');
    }
    server.close();
    server.closeAllConnections?.();
    rmSync(profile, { recursive: true, force: true });
  };
  process.on('SIGINT', () => stop().then(() => process.exit(130)));
  process.on('SIGTERM', () => stop().then(() => process.exit(143)));

  try {
    brave = spawn(BRAVE, [
      '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
      '--disable-background-networking', '--disable-component-update', '--no-pings', '--disable-default-apps',
      '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--metrics-recording-only',
      '--disable-breakpad', '--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication',
      '--mute-audio', '--hide-scrollbars', '--window-size=1600,900', 'about:blank',
    ], { stdio: 'ignore' });
    let spawnError = null;
    brave.on('error', err => { spawnError = err; });

    let target;
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(150);
      if (spawnError) break;
      try {
        const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
        target = list.find(t => t.type === 'page');
      } catch { /* not up yet */ }
    }
    if (spawnError) throw new Error(`the browser did not start: ${spawnError.message}`);
    if (!target) throw new Error('the browser did not start');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => { ws.addEventListener('open', ok); ws.addEventListener('error', () => fail(new Error('no DevTools socket'))); });
    const cdp = new Cdp(ws);

    cdp.on('Fetch.requestPaused', async p => {
      const url = new URL(p.request.url);
      const reply = (method, params) => cdp.send(method, { requestId: p.requestId, ...params }).catch(() => undefined);
      if (url.pathname.startsWith('/api/')) {
        const f = p.request.method === 'OPTIONS' ? { status: 204, body: '' }
          : fixture(p.request.method, url.pathname, url.searchParams) ?? (unknown.push(`${p.request.method} ${url.pathname}${url.search}`), { status: 404, body: { errors: [{ reason: 'The home pictures have no fixture for this.' }] } });
        if (p.networkId) fulfilledIds.add(p.networkId);
        answered.push(`${p.request.method} ${url.pathname}${url.search} -> ${f.status}`);
        return reply('Fetch.fulfillRequest', {
          responseCode: f.status,
          responseHeaders: [
            { name: 'content-type', value: 'application/json' },
            { name: 'access-control-allow-origin', value: '*' },
            { name: 'access-control-allow-headers', value: '*' },
            { name: 'access-control-allow-methods', value: '*' },
          ],
          body: Buffer.from(f.body === '' ? '' : JSON.stringify(f.body)).toString('base64'),
        });
      }
      if (url.origin === origin) return reply('Fetch.continueRequest');
      if (FONT_HOSTS.has(url.hostname)) {
        passedThrough.push(url.hostname);
        return reply('Fetch.continueRequest');
      }
      blocked.push(`${p.request.method} ${url.origin}${url.pathname}`);
      return reply('Fetch.failRequest', { errorReason: 'BlockedByClient' });
    });
    cdp.on('Network.responseReceived', p => {
      if (fulfilledIds.has(p.requestId)) return;
      const u = new URL(p.response.url);
      if (!/^https?:$/.test(u.protocol)) return;
      responseHosts.add(u.origin);
    });
    cdp.on('Page.javascriptDialogOpening', () => cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined));
    cdp.on('Runtime.exceptionThrown', p => console.log('page exception:', p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    const farFuture = Date.now() + 24 * 3600 * 1000;
    const session = {
      access_token: 'home-access', token_expiry: String(farFuture), refresh_token: 'home-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify({ id: 'usr_home', username: 'mai', email: 'mai@example.test', name: 'Cô Mai', avatarUrl: null, role: 'TEACHER', emailVerified: true, googleConnected: false }),
      user_name: 'Cô Mai', user_role: 'TEACHER',
    };
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session)}; for (const k in s) localStorage.setItem(k, s[k]); }`,
    });
    const value = async expression => (await cdp.send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    /** Waits until the fixtures have answered the paged requests named, one each, since the page was opened. */
    const waitPaged = async names => {
      for (let i = 0; i < 200; i++) {
        if (names.every(n => paged.includes(n))) return;
        await sleep(100);
      }
      throw new Error(`the fixtures never answered ${names.join(' and ')} (answered: ${paged.join(', ') || 'none'})`);
    };
    /** A stage point as a page point, through the canvas's place on the page. */
    const onPage = async ([sx, sy]) => {
      const c = await value("(() => { const r = document.querySelector('app-tangerine-fisher canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
      return { x: c.x + (sx / 1600) * c.w, y: c.y + (sy / 900) * c.h };
    };
    /** A turn of the mouse wheel over a stage point. */
    const wheel = async (at, deltaY) => {
      const { x, y } = await onPage(at);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
    };
    /** A press and release of the mouse at a stage point. */
    const press = async at => {
      const { x, y } = await onPage(at);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };

    for (const size of SIZES) {
      for (const moment of ASKED.length ? ASKED : MOMENTS) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.deviceScaleFactor, mobile: size.mobile, screenOrientation: size.screenOrientation });
        // the device's own screen: headless Brave reports the host's monitor whatever the metrics say, and the game
        // covers itself only on a phone-sized screen
        const screenSize = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `Object.defineProperty(screen, 'width', { configurable: true, get: () => ${size.width} }); Object.defineProperty(screen, 'height', { configurable: true, get: () => ${size.height} });`,
        })).identifier;
        paged.length = 0;
        await cdp.send('Page.navigate', { url: `${origin}/course/${COURSE}/games/tangerine-fisher` });
        await waitPaged(['quizzes', 'finished']);
        await waitFor(value, "!!document.querySelector('app-tangerine-fisher canvas')", 'the canvas');
        await sleep(1500); // the canvas has no DOM: a settle time after the data landed, for Boot and the first frames
        if (moment === 'second') {
          await press(NEXT);
          await waitPaged(['quizzes?cursor']);
          await sleep(300);
          // the finished list: wheel down until the next batch has been asked for, then on to its end
          for (let i = 0; i < 40 && !paged.includes('finished?cursor'); i++) {
            await wheel(LIST_MIDDLE, 150);
            await sleep(100);
          }
          await waitPaged(['finished?cursor']);
          await sleep(500);
          for (let i = 0; i < 20; i++) {
            await wheel(LIST_MIDDLE, 200);
            await sleep(60);
          }
          await sleep(1000);
        }
        await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: screenSize });
        const rect = await value("(() => { const r = document.querySelector('app-tangerine-fisher .stage').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()");
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...rect, scale: 1 }, captureBeyondViewport: true });
        const file = resolve(OUT, `${moment}-${size.name}.png`);
        writeFileSync(file, Buffer.from(shot.data, 'base64'));
        console.log(`saved ${file} (stage ${Math.round(rect.width)} x ${Math.round(rect.height)} css px)`);
      }
    }

    console.log(`answered ${answered.length} /api/ request(s) from fixtures:`);
    [...new Set(answered)].forEach(a => console.log(`  ${a}`));
    console.log(`blocked ${blocked.length} request(s) to other hosts:`);
    blocked.forEach(b => console.log(`  ${b}`));
    console.log(`let through to the font hosts: ${passedThrough.length}`);
    const leaked = [...responseHosts].filter(h => h !== origin && !FONT_HOSTS.has(new URL(h).hostname));
    console.log(`hosts that answered: ${[...responseHosts].join(', ') || '(none)'}`);
    if (leaked.length) throw new Error(`a request reached a non-local host: ${leaked.join(', ')}`);
    if (unknown.length) throw new Error(`/api/ call(s) with no fixture: ${[...new Set(unknown)].join(', ')}`);
  } finally {
    await stop();
  }
}

async function waitFor(value, expression, what) {
  for (let i = 0; i < 100; i++) {
    if (await value(expression).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`never saw ${what}`);
}

main().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
