#!/usr/bin/env node
// Saves pictures of Tangerine Fisher's round screens: a scripted game played through a fake socket in the page
// (`?demo=rounds&moment=<name>`, see the game's demo.ts), one picture per moment, at a computer's size and a phone's
// held sideways.
//
//   npm run build
//   node scripts/fisher-rounds.mjs <output folder> [moment ...]
//
// It serves the existing build from dist/lib4gz-fe/browser on a local port, starts headless Brave (CHROME_BIN
// overrides the path) with a throwaway profile, and drives it over the DevTools Protocol: a fake signed-in session,
// every /api/ request answered here from small fixtures (the real backend is never reached), no live server at all.
// Each picture is the game's stage as the page shows it, the net round's typing bar included. Some moments press the
// host's buttons, ask for less motion or hold the phone upright first (EXTRA below). No npm dependency.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MOMENTS = [
  'hook-lead', 'hook-play', 'hook-host', 'hook-reveal', 'hook-next', 'net-play', 'net-torn', 'net-pulled', 'pause', 'ranking',
  'host-plays', 'host-paused', 'host-pausing', 'end-confirm', 'reconnecting', 'other-tab', 'room-closed', 'refused',
  'not-understood', 'signed-out', 'unreachable', 'sideways', 'early-end', 'reduced-reveal',
  'net-sending', 'net-sent', 'net-keyboard', 'hook-long', 'class-of-30', 'break', 'net-swim',
  'menu-host-30', 'menu-player-30', 'menu-host-3', 'menu-player-3', 'menu-break-rejoin', 'start-count',
  'hook-two-lead', 'hook-two-play', 'hook-two-reveal', 'hook-three-play', 'hook-three-host', 'hook-three-reveal',
  'late-pick', 'late-watch', 'hook-locked', 'hook-nobody',
];
// What a moment needs beyond loading: presses on the stage (in stage units, 1600 by 900) once it is ready, the
// person's wish for less motion, a phone held upright (one picture of the whole page, at a phone's size), and a
// longer wait (the lobby gives up on an unreachable server only after its 40 s wake window), an answer typed and
// sent in the bar, and a phone's keyboard (a visual viewport that shows only the top of the page).
const EXTRA = {
  // the gear in the corner, then the menu's Pause and the gear again (a press on the scrim closes the menu)
  'host-pausing': { clicks: [[52, 52], [445, 727], [52, 52]] },
  'end-confirm': { clicks: [[52, 52], [1155, 727]] }, // the gear, then the menu's End game
  'menu-host-30': { clicks: [[52, 52]] },
  'menu-player-30': { clicks: [[52, 52]] },
  'menu-host-3': { clicks: [[52, 52]] },
  'menu-player-3': { clicks: [[52, 52]] },
  'menu-break-rejoin': { clicks: [[52, 52]] },
  'reduced-reveal': { reduced: true },
  sideways: { portrait: true },
  unreachable: { waitMs: 60_000 },
  'net-sending': { answer: 'Hà Nội' },
  'net-sent': { answer: 'Hà Nội' },
  'net-keyboard': { keyboard: true },
};
const PORTRAIT = { name: 'phone-upright', width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } };
const OUT = process.argv[2];
const ASKED = process.argv.slice(3);
if (!OUT || ASKED.some(m => !MOMENTS.includes(m))) {
  console.error(`usage: node scripts/fisher-rounds.mjs <output folder> [${MOMENTS.join('|')} ...]`);
  process.exit(2);
}
const SIZES = [
  { name: 'desktop', width: 1600, height: 900, deviceScaleFactor: 1.25, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } },
  { name: 'phone', width: 800, height: 450, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } },
];
const ROOT = fileURLToPath(new URL('../dist/lib4gz-fe/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const page = moment => `/course/crs_sheet/games/tangerine-fisher?demo=rounds&moment=${moment}`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const answered = []; // /api/ requests answered from fixtures
const blocked = []; // aborted
const passedThrough = []; // let through to a non-local host (the font hosts only)
const fulfilledIds = new Set();
const responseHosts = new Set(); // hosts that really answered, as the browser saw it

/** The fixtures: the one call the course layout makes, and a plain 404 for the rest. */
function fixture(path) {
  const user = { id: 'usr_teacher', name: 'Cô Mai', email: 'mai@example.test', avatarUrl: null };
  if (/^\/api\/v1\/courses\/crs_sheet\/syllabus$/.test(path)) {
    return {
      status: 200,
      body: {
        course: {
          id: 'crs_sheet', code: 'SHEET', title: 'Rounds demo', description: null, visibility: 'PRIVATE',
          createdBy: user, settings: {}, createdAt: 0, updatedAt: 0,
          myEnrollment: { id: 'enr_sheet', role: 'STUDENT', status: 'ACTIVE', joinedAt: 0 },
        },
        modules: [],
      },
    };
  }
  return { status: 404, body: { errors: [{ reason: 'The rounds demo has no fixture for this.' }] } };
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
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = mkdtempSync(join(tmpdir(), 'fisher-rounds-'));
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
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // the browser's helpers may still be writing
  };
  process.on('SIGINT', () => stop().then(() => process.exit(130)));
  process.on('SIGTERM', () => stop().then(() => process.exit(143)));

  try {
    brave = spawn(BRAVE, [
      '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
      // the browser process's own traffic, which interception of the page cannot see
      '--disable-background-networking', '--disable-component-update', '--no-pings', '--disable-default-apps',
      '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--metrics-recording-only',
      '--disable-breakpad', '--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication',
      '--mute-audio', '--hide-scrollbars', '--window-size=1600,900', 'about:blank',
    ], { stdio: 'ignore' });
    let spawnError = null;
    brave.on('error', err => { spawnError = err; }); // a bad CHROME_BIN: reported below, after the clean-up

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
        const f = p.request.method === 'OPTIONS' ? { status: 204, body: '' } : fixture(url.pathname);
        if (p.networkId) fulfilledIds.add(p.networkId);
        answered.push(`${p.request.method} ${url.pathname} -> ${f.status}`);
        const body = Buffer.from(f.body === '' ? '' : JSON.stringify(f.body)).toString('base64');
        return reply('Fetch.fulfillRequest', {
          responseCode: f.status,
          responseHeaders: [
            { name: 'content-type', value: 'application/json' },
            { name: 'access-control-allow-origin', value: '*' },
            { name: 'access-control-allow-headers', value: '*' },
            { name: 'access-control-allow-methods', value: '*' },
          ],
          body,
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
    cdp.on('Network.requestWillBeSent', () => undefined);
    cdp.on('Network.responseReceived', p => {
      if (fulfilledIds.has(p.requestId)) return; // answered here, never left the machine
      const u = new URL(p.response.url);
      if (!/^https?:$/.test(u.protocol)) return;
      responseHosts.add(u.origin);
    });
    cdp.on('Runtime.consoleAPICalled', p => { if (p.type === 'error') console.log('page error:', p.args.map(a => a.value ?? a.description).join(' ')); });
    cdp.on('Runtime.exceptionThrown', p => console.log('page exception:', p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    const farFuture = Date.now() + 24 * 3600 * 1000;
    const session = {
      access_token: 'demo-access', token_expiry: String(farFuture), refresh_token: 'demo-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify({ id: 'usr_lan', username: 'lan', email: 'lan@example.test', name: 'Lan', avatarUrl: null, role: 'STUDENT', emailVerified: true, googleConnected: false }),
      user_name: 'Lan', user_role: 'STUDENT',
    };
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session)}; for (const k in s) localStorage.setItem(k, s[k]); }`,
    });
    const value = async expression => (await cdp.send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    mkdirSync(resolve(OUT), { recursive: true });
    const metrics = size => ({
      width: size.width, height: size.height, deviceScaleFactor: size.deviceScaleFactor, mobile: size.mobile, screenOrientation: size.screenOrientation,
    });
    /** A press and release of the mouse at a stage point, through the canvas's place on the page. */
    const press = async ([sx, sy]) => {
      const c = await value("(() => { const r = document.querySelector('app-tangerine-fisher canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
      const x = c.x + (sx / 1600) * c.w;
      const y = c.y + (sy / 900) * c.h;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    for (const size of SIZES) {
      for (const moment of ASKED.length ? ASKED : MOMENTS) {
        const extra = EXTRA[moment] ?? {};
        // an upright phone has one picture, of the whole page, taken with the phone size's turn
        if (extra.portrait && size.name !== 'phone') continue;
        const shown = extra.portrait ? PORTRAIT : size;
        await cdp.send('Emulation.setDeviceMetricsOverride', metrics(shown));
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: extra.reduced ? 'reduce' : 'no-preference' }] });
        // a computer has a mouse (`(pointer: fine)`: tags show their key's number); a phone a finger (touch emulation makes the pointer coarse: none)
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: shown.mobile, maxTouchPoints: 1 });
        // the device's own screen: headless Brave reports the host's monitor whatever the metrics say, and the game
        // covers itself only on a phone-sized screen
        const screenSize = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `Object.defineProperty(screen, 'width', { configurable: true, get: () => ${shown.width} }); Object.defineProperty(screen, 'height', { configurable: true, get: () => ${shown.height} });`,
        })).identifier;
        // a keyboard over the lower 55% of the page, as a phone's visual viewport reports it
        const keyboard = extra.keyboard ? (await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: 'const vv = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, width: innerWidth, height: Math.round(innerHeight * 0.45), scale: 1 }); Object.defineProperty(window, "visualViewport", { configurable: true, get: () => vv });',
        })).identifier : null;
        await cdp.send('Page.navigate', { url: origin + page(moment) });
        await sleep(300);
        let ok = false;
        const started = Date.now();
        while (!ok && Date.now() - started < (extra.waitMs ?? 20_000)) {
          await sleep(125);
          ok = await value("document.documentElement.dataset.fisherDemo === 'ready'").catch(() => false);
        }
        if (!ok) throw new Error(`${moment} never said it was ready`);
        await sleep(150);
        for (const at of extra.clicks ?? []) {
          await press(at);
          await sleep(400);
        }
        if (extra.answer) {
          await value(`(() => { const f = document.querySelector('.fisher-answer'); const i = f.querySelector('input'); i.value = ${JSON.stringify(extra.answer)}; i.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('submit', { cancelable: true })); })()`);
          await sleep(800);
        }
        if (keyboard) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: keyboard });
        await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: screenSize });
        const rect = extra.portrait
          ? { x: 0, y: 0, width: shown.width, height: shown.height }
          : await value("(() => { const r = document.querySelector('app-tangerine-fisher .stage').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()");
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...rect, scale: 1 }, captureBeyondViewport: true });
        const file = resolve(OUT, `${moment}-${shown.name}.png`);
        writeFileSync(file, Buffer.from(shot.data, 'base64'));
        const field = await value("!!document.querySelector('.fisher-answer')");
        console.log(`saved ${file} (stage ${Math.round(rect.width)} x ${Math.round(rect.height)} css px${field ? ', typing bar shown' : ''})`);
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
  } finally {
    await stop();
  }
}

main().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
