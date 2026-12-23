#!/usr/bin/env node
// Saves pictures of Tangerine Fisher's quiz editor: nine moments at three sizes.
//
//   npm run build
//   node scripts/fisher-editor.mjs <output folder> [moment ...] [--census] [--layout]
//
// --census also writes <picture name>.json beside each picture: the styles of its text and typing boxes (scripts/type-census.mjs).
// --layout also writes <picture name>.layout.json: the question column's width (scripts/layout-census.mjs). It fails when
// the column is wider than the reading width, or narrower than both that and its cell. Its gaps are not checked: the
// canvas shares its row with the settings.
//
// Moments: choice (a quiz of 12, a choice question chosen), fill (a fill question chosen), not-saved (one question
// emptied, so it is unfinished and its faults show), menu (the Add menu open), fast (Fast Create's sheet after an Add
// of a paste with two good and two refused questions: the warnings show, the refused stay in the box, Clear shows), empty
// (a quiz with no question: Fast Create's paste box in the centre, a paste typed in it, so its Add and Clear show), empty-fast (the same after pressing the list's Fast
// Create: the paste box has focus), title-failed (a rename the server refuses: its sentence and Retry under the title),
// notice (a delete the server refuses: the question comes back and the page shows the sentence with Dismiss).
// A rename to "Rivers and seas" and a delete of the third question are refused by the fixtures, as for someone who is
// not a teacher of the course.
// Sizes: 1440 by 900, 800 by 450 and a phone's 390 by 844. Files are named <moment>-<width>x<height>.png.
//
// It serves the existing build from dist/lib4gz-fe/browser on a local port, starts headless Brave (CHROME_BIN
// overrides the path) with a throwaway profile, and drives it over the DevTools Protocol: a fake signed-in session,
// every /api/ request answered here from small fixtures (the real backend is never reached). It fails if a request
// leaves for any host but the two font hosts. No npm dependency: Node's own fetch and WebSocket.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_CENSUS } from './type-census.mjs';
import { LAYOUT_CENSUS, checkLayout } from './layout-census.mjs';

const MOMENTS = ['choice', 'fill', 'not-saved', 'menu', 'fast', 'empty', 'empty-fast', 'title-failed', 'notice'];
const REFUSED_TITLE = 'Rivers and seas';
const SIZES = [
  { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  { width: 800, height: 450, deviceScaleFactor: 2, mobile: true },
  { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
];
const CENSUS = process.argv.includes('--census');
const LAYOUT = process.argv.includes('--layout');
const [OUT, ...ASKED] = process.argv.slice(2).filter(a => a !== '--census' && a !== '--layout');
if (!OUT || ASKED.some(m => !MOMENTS.includes(m))) {
  console.error(`usage: node scripts/fisher-editor.mjs <output folder> [${MOMENTS.join('|')} ...] [--census] [--layout]`);
  process.exit(2);
}
const ROOT = fileURLToPath(new URL('../dist/lib4gz-fe/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const COURSE = 'crs_editor';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const PASTE = `1. Which animal lays the largest eggs?
a) Chicken
*b) Ostrich
c) Emu
d) Penguin

2. Which of these is a fish?
a) Shark
b) Dolphin
c) Whale
d) Seal

3. The Pacific is the ___ ocean on Earth.
= largest | biggest

4. Name a planet with rings.
= Saturn`;
let added = 0;
const answered = [];
const blocked = [];
const passedThrough = [];
const fulfilledIds = new Set();
const responseHosts = new Set();
const offLayout = []; // --layout's broken rules

// Page code. The census compares a content box with the parent's inner box. Here the column is a box with its own
// padding (the empty state's card) or sits in a grid beside the settings, so each one's width is its whole box and its
// room is its cell: the grid's first track, else the parent's inner width. In the order of the census's records.
const COLUMN_BOXES = `[...document.querySelectorAll('[data-page-width]')].filter(el => el.checkVisibility() && el.offsetWidth && el.offsetHeight).map(el => {
  const around = getComputedStyle(el.parentElement);
  const inner = el.parentElement.clientWidth - parseFloat(around.paddingLeft) - parseFloat(around.paddingRight);
  return { width: el.getBoundingClientRect().width, parentWidth: around.display === 'grid' ? parseFloat(around.gridTemplateColumns) : inner, gutter: 0 };
})`;

const TEXTS = [
  ['choice', 'Which animal is the largest that has ever lived?', ['Blue whale', 'African elephant', 'Megalodon', 'Whale shark'], 0],
  ['fill', 'The capital of France is ___.', ['Paris', 'paris'], null],
  ['choice', 'How many legs does an octopus have?', ['Six', 'Eight', 'Ten', 'Twelve'], 1],
  ['choice', 'Which planet is known as the red planet?', ['Venus', 'Jupiter', 'Mars', 'Mercury'], 2],
  ['fill', 'Water boils at ___ degrees Celsius at sea level.', ['100', 'one hundred'], null],
  ['choice', 'Which ocean is the deepest?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3],
  ['choice', 'What do bees make?', ['Milk', 'Honey', 'Silk', 'Wax only'], 1],
  ['fill', 'The chemical symbol for gold is ___.', ['Au'], null],
  ['choice', 'Which of these is a mammal?', ['Shark', 'Dolphin', 'Tuna', 'Octopus'], 1],
  ['choice', 'How many continents are there?', ['Five', 'Six', 'Seven', 'Eight'], 2],
  ['choice', 'Which gas do plants take in to make their food from sunlight, water and air?', ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Helium'], 1],
  ['fill', 'A baby frog is called a ___.', ['tadpole', 'polliwog'], null],
];

function quiz(id) {
  const questions = id === 'fqz_empty' ? [] : TEXTS.map(([kind, text, answers, right], i) => ({
    id: `fqn_${i + 1}`, kind, text, options: kind === 'choice' ? answers : [], correctIndex: right,
    accepted: kind === 'fill' ? answers : [], seconds: [20, 30, 20, 10, 60, 20, 20, 30, 20, 20, 30, 20][i], orderIndex: i,
  }));
  return { id, courseId: COURSE, title: id === 'fqz_empty' ? 'A new quiz' : 'Sea and sky: twelve questions for the end of term', questions, createdAt: 0, updatedAt: 0 };
}

function fixture(method, path, body) {
  const m = path.match(/^\/api\/v1\/courses\/crs_editor\/games\/tangerine-fisher\/quizzes\/(fqz_[a-z]+)(\/.*)?$/);
  if (m && method === 'GET' && !m[2]) return { status: 200, body: quiz(m[1]) };
  if (m && method === 'PUT' && !m[2] && body?.title === REFUSED_TITLE) {
    return { status: 403, body: { errors: [{ reason: 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.' }] } };
  }
  if (m && method === 'PUT' && !m[2]) return { status: 200, body: { ...quiz(m[1]), title: body?.title } };
  if (m && method === 'DELETE' && m[2] === '/questions/fqn_3') {
    return { status: 403, body: { errors: [{ reason: 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.' }] } };
  }
  if (m && method === 'POST' && m[2] === '/questions') return { status: 201, body: { ...body, id: `fqn_new${++added}`, orderIndex: 99 } };
  if (m && method === 'PUT' && m[2]?.startsWith('/questions/fqn_')) return { status: 200, body: { ...body, id: m[2].split('/')[2], orderIndex: 0 } };
  if (m && method === 'PUT' && m[2] === '/questions/order') return { status: 200, body: quiz(m[1]) };
  return { status: 404, body: { errors: [{ reason: 'The editor pictures have no fixture for this.' }] } };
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
  const profile = mkdtempSync(join(tmpdir(), 'fisher-editor-'));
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
    // the browser can still be writing here: a leftover folder must not fail the run or hide its error
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (err) { console.warn(`left ${profile}: ${err.message}`); }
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
      '--mute-audio', '--hide-scrollbars', '--window-size=1440,900', 'about:blank',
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
        let body = null;
        try { body = p.request.postData ? JSON.parse(p.request.postData) : null; } catch { /* not JSON */ }
        const f = p.request.method === 'OPTIONS' ? { status: 204, body: '' } : fixture(p.request.method, url.pathname, body);
        if (p.networkId) fulfilledIds.add(p.networkId);
        answered.push(`${p.request.method} ${url.pathname} -> ${f.status}`);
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
      access_token: 'editor-access', token_expiry: String(farFuture), refresh_token: 'editor-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify({ id: 'usr_editor', username: 'editor', email: 'editor@example.test', name: 'Editor Teacher', avatarUrl: null, role: 'TEACHER', emailVerified: true, googleConnected: false }),
      user_name: 'Editor Teacher', user_role: 'TEACHER',
    };
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session)}; for (const k in s) localStorage.setItem(k, s[k]); }`,
    });

    const evaluate = async expression => (await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
    const waitFor = async (expression, what) => {
      for (let i = 0; i < 80; i++) {
        if (await evaluate(expression).catch(() => false)) return;
        await sleep(100);
      }
      throw new Error(`never saw ${what}`);
    };

    for (const size of SIZES) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, screenOrientation: size.width > size.height ? { type: 'landscapePrimary', angle: 0 } : { type: 'portraitPrimary', angle: 0 } });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: size.mobile });
      for (const moment of ASKED.length ? ASKED : MOMENTS) {
        const empty = moment.startsWith('empty');
        const quizId = empty ? 'fqz_empty' : 'fqz_demo';
        await cdp.send('Page.navigate', { url: `${origin}/course/${COURSE}/manage/fisher-quizzes/${quizId}` });
        await waitFor(empty ? "!!document.querySelector('.empty textarea')" : "!!document.querySelector('#q-text')", 'the editor');
        await evaluate('document.fonts.ready.then(() => true)');
        if (moment === 'fill') {
          await evaluate("document.querySelectorAll('.card__pick')[1].click(), true");
        } else if (moment === 'not-saved') {
          await evaluate("document.querySelectorAll('.card__pick')[2].click(), true");
          await sleep(100);
          await evaluate(`(() => { const t = document.querySelector('#q-text'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true }));
            const a = document.querySelector('[aria-label="Answer 4"]'); a.value = ''; a.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
          await sleep(1000);
        } else if (moment === 'fast') {
          await evaluate("document.querySelector('.add__fast').click(), true");
          await waitFor("!!document.querySelector('.side-sheet textarea')", 'the Fast Create sheet');
          await evaluate(`(() => { const t = document.querySelector('.side-sheet textarea'); t.value = ${JSON.stringify(PASTE)};
            t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
          await sleep(100);
          await evaluate("[...document.querySelectorAll('.side-sheet button')].find(b => b.textContent.trim().startsWith('Add 2')).click(), true");
          await sleep(600);
        } else if (moment === 'empty') {
          await evaluate(`(() => { const t = document.querySelector('.empty textarea'); t.value = ${JSON.stringify(PASTE)};
            t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
          await waitFor("!!document.querySelector('.empty .fast__clear')", 'the Clear in the centre');
        } else if (moment === 'menu') {
          await evaluate("document.querySelector('.add__toggle').click(), true");
        } else if (moment === 'empty-fast') {
          await evaluate("document.querySelector('.add__fast').click(), true");
        } else if (moment === 'title-failed') {
          await evaluate(`(() => { const t = document.querySelector('#quiz-title'); t.focus(); t.value = ${JSON.stringify(REFUSED_TITLE)};
            t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); t.blur(); return true; })()`);
          await waitFor("!!document.querySelector('#title-error')", 'the refused rename');
        } else if (moment === 'notice') {
          await evaluate("document.querySelectorAll('.card__pick')[2].click(), true");
          await sleep(100);
          await evaluate("document.querySelector('.delete button').click(), true");
          await waitFor("!!document.querySelector('.dialog')", 'the delete dialog');
          await evaluate("[...document.querySelectorAll('.dialog button')].find(b => b.textContent.trim() === 'Delete').click(), true");
          await waitFor("!!document.querySelector('.page-error')", 'the refused delete');
        }
        await sleep(400);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const file = join(resolve(OUT), `${moment}-${size.width}x${size.height}.png`);
        writeFileSync(file, Buffer.from(shot.data, 'base64'));
        if (CENSUS) writeFileSync(file.replace(/\.png$/, '.json'), JSON.stringify(await evaluate(TYPE_CENSUS), null, 2));
        if (LAYOUT) {
          const boxes = await evaluate(COLUMN_BOXES);
          const report = (await evaluate(LAYOUT_CENSUS)).map((column, i) => ({ ...column, ...boxes[i] }));
          writeFileSync(file.replace(/\.png$/, '.layout.json'), JSON.stringify(report, null, 2));
          for (const failure of checkLayout(report, { gaps: false, gutter: false })) {
            offLayout.push(failure);
            console.error(`layout: ${moment} ${size.width}x${size.height}: ${failure}`);
          }
        }
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth');
        console.log(`saved ${file}${overflow ? '  (the page scrolls sideways)' : ''}`);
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
    if (offLayout.length) throw new Error(`${offLayout.length} layout failure(s)`);
  } finally {
    await stop();
  }
}

main().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
