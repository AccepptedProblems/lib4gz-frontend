#!/usr/bin/env node
// Saves one screen of Tangerine Fisher's contact sheet as a PNG: screen 1 (the fish, the
// default), 3 (inked, rainbow, own and turning), 4 (thirty fish) or 2 (everything else).
//
//   npm run build
//   node scripts/fisher-sheet.mjs <output.png> [1|2|3|4]
//
// It serves the existing build from dist/lib4gz-fe/browser on a local port, starts headless Brave
// (CHROME_BIN overrides the path) with a throwaway profile, and drives it over the DevTools
// Protocol: a fake signed-in session, every /api/ request answered here from small fixtures (the
// real backend is never reached), the game opened at ?sheet=<screen>, its canvas saved when the sheet
// says it is ready. No npm dependency: Node's own fetch and WebSocket.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2];
const SCREEN = process.argv[3] ?? '1';
if (!OUT || !['1', '2', '3', '4'].includes(SCREEN)) {
  console.error('usage: node scripts/fisher-sheet.mjs <output.png> [1|2|3|4]');
  process.exit(2);
}
const ROOT = fileURLToPath(new URL('../dist/lib4gz-fe/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const PAGE = `/course/crs_sheet/games/tangerine-fisher?sheet=${SCREEN}`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const answered = []; // /api/ requests answered from fixtures
const blocked = []; // aborted
const passedThrough = []; // let through to a non-local host (the font hosts only)
const fulfilledIds = new Set();
const responseHosts = new Set(); // hosts that really answered, as the browser saw it

/** The fixtures: the one call the course layout makes, and a plain 404 for the rest. */
function fixture(path) {
  const user = { id: 'usr_sheet', name: 'Sheet Teacher', email: 'sheet@example.test', avatarUrl: null };
  if (/^\/api\/v1\/courses\/crs_sheet\/syllabus$/.test(path)) {
    return {
      status: 200,
      body: {
        course: {
          id: 'crs_sheet', code: 'SHEET', title: 'Contact sheet', description: null, visibility: 'PRIVATE',
          createdBy: user, settings: {}, createdAt: 0, updatedAt: 0,
          myEnrollment: { id: 'enr_sheet', role: 'TEACHER', status: 'ACTIVE', joinedAt: 0 },
        },
        modules: [],
      },
    };
  }
  return { status: 404, body: { errors: [{ reason: 'The contact sheet has no fixture for this.' }] } };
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
  const profile = mkdtempSync(join(tmpdir(), 'fisher-sheet-'));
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
    cdp.on('Runtime.exceptionThrown', p => console.log('page exception:', p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1.25, mobile: false });
    const farFuture = Date.now() + 24 * 3600 * 1000;
    const session = {
      access_token: 'sheet-access', token_expiry: String(farFuture), refresh_token: 'sheet-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify({ id: 'usr_sheet', username: 'sheet', email: 'sheet@example.test', name: 'Sheet Teacher', avatarUrl: null, role: 'TEACHER', emailVerified: true, googleConnected: false }),
      user_name: 'Sheet Teacher', user_role: 'TEACHER',
    };
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session)}; for (const k in s) localStorage.setItem(k, s[k]); }`,
    });
    await cdp.send('Page.navigate', { url: origin + PAGE });

    const ready = async () => (await cdp.send('Runtime.evaluate', { expression: "document.documentElement.dataset.fisherSheet === 'ready'", returnByValue: true })).result.value;
    let ok = false;
    for (let i = 0; i < 240 && !ok; i++) {
      await sleep(250);
      ok = await ready().catch(() => false);
    }
    if (!ok) throw new Error('the sheet never said it was ready');
    await sleep(600); // a few more frames, so the rainbow has moved at least once
    const url = (await cdp.send('Runtime.evaluate', {
      expression: "document.querySelector('canvas').toDataURL('image/png')", returnByValue: true,
    })).result.value;
    const png = Buffer.from(url.split(',')[1], 'base64');
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width < 1600) throw new Error(`the canvas is only ${width} px wide`);
    writeFileSync(resolve(OUT), png);
    console.log(`saved ${resolve(OUT)} (${width} x ${height})`);

    console.log(`answered ${answered.length} /api/ request(s) from fixtures:`);
    answered.forEach(a => console.log(`  ${a}`));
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
