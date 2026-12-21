#!/usr/bin/env node
// Saves pictures of the course and teacher screens as a signed-in teacher sees them (and the sign-in screen with nobody
// signed in), so a change to the look can be compared before and after.
//
//   npm run build
//   node scripts/screens.mjs <output folder> [moment ...]
//
// Moments (routes in src/app/app.routes.ts): login, dashboard, profile, lesson-summary, lesson-exercises,
// lesson-submissions, lesson-submissions-sheet (the first exercise opened and its first question pressed, so the side
// sheet of hand-ins is open), attempt (an exercise attempt whose first exercise is multiple choice), manage-material,
// manage-enrollment, manage-lesson (lesson detail), manage-editor (exercise editor) and manage-game-questions.
// Sizes: 1440 by 900 and a phone's 390 by 844. Files are named <moment>-<desktop|phone>.png.
//
// Fixtures: one course, one module, one lesson with three exercises (multiple choice, text answer, open answer) and four
// students with hand-ins in mixed statuses. A moment is ready when a text of its fixtures shows on the page, plus a short
// settle time.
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

const COURSE = 'crs_pic';
const LESSON = 'les_pic';
const L = `/course/${COURSE}/lesson/${LESSON}`;
const M = `/course/${COURSE}/manage`;
// route: where to go; text: shown once the screen has its data; steps: [selector to click, text or selector awaited after]
const MOMENTS = {
  login: { route: '/login', text: 'Sign in', signedIn: false },
  dashboard: { route: '/', text: 'Math Club' },
  profile: { route: '/profile', text: '@mai' },
  'lesson-summary': { route: `${L}/summary`, text: 'A story has characters' },
  'lesson-exercises': { route: `${L}/exercises`, text: 'Reading check' },
  'lesson-submissions': { route: `${L}/submissions`, text: 'Reflection essay' },
  'lesson-submissions-sheet': { route: `${L}/submissions`, text: 'Reading check', steps: [['.exercise-card--clickable', '.question-item'], ['.question-item', '.submission-message']] },
  attempt: { route: `${L}/attempt`, text: 'Who is the main character' },
  'manage-material': { route: `${M}/material`, text: 'Reading a story' },
  'manage-enrollment': { route: `${M}/enrollment`, text: 'Bao Le' },
  'manage-lesson': { route: `${M}/material/lesson/${LESSON}`, text: 'Reflection essay' },
  'manage-editor': { route: `${M}/exercise/ex_mc/edit?lessonId=${LESSON}`, text: 'Who is the main character' },
  'manage-game-questions': { route: `${M}/game-questions`, text: 'What is the capital of France' },
};
const SIZES = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'phone', width: 390, height: 844, mobile: true },
];
const OUT = process.argv[2];
const ASKED = process.argv.slice(3);
if (!OUT || ASKED.some(m => !(m in MOMENTS))) {
  console.error(`usage: node scripts/screens.mjs <output folder> [${Object.keys(MOMENTS).join('|')} ...]`);
  process.exit(2);
}
const ROOT = fileURLToPath(new URL('../dist/lib4gz-fe/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const answered = []; // /api/ requests answered from fixtures
const unknown = []; // /api/ requests with no fixture
const blocked = [];
const passedThrough = [];
const fulfilledIds = new Set();
const responseHosts = new Set();

// ---- fixtures --------------------------------------------------------------------------------------------------------
const T0 = Date.UTC(2026, 11, 1);
const DAY = 24 * 3600 * 1000;
const teacher = { id: 'usr_home', name: 'Cô Mai', email: 'mai@example.test', avatarUrl: null };
const ME = { ...teacher, username: 'mai', role: 'TEACHER', emailVerified: true, googleConnected: false };
const STUDENTS = [
  { id: 'usr_linh', name: 'Linh Tran', email: 'linh@example.test', avatarUrl: null },
  { id: 'usr_minh', name: 'Minh Pham', email: 'minh@example.test', avatarUrl: null },
  { id: 'usr_an', name: 'An Nguyen', email: 'an@example.test', avatarUrl: null },
  { id: 'usr_bao', name: 'Bao Le', email: 'bao@example.test', avatarUrl: null },
];
// one submission status per student, per exercise
const STATUSES = {
  ex_mc: ['APPROVED', 'SUBMITTED', 'NEEDS_REVISION', 'SUBMITTED'],
  ex_text: ['SUBMITTED', 'APPROVED', 'DRAFT', 'SUBMITTED'],
  ex_open: ['SUBMITTED', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION'],
};

const OPTIONS = [
  ['Anna', 'The old fisherman', 'The village mayor'],
  ['A storm at sea', 'A lost key', 'A birthday party'],
  ['Be patient and keep trying', 'Always travel alone', 'Never trust a stranger'],
];
const MC_CONTENT = ['Who is the main character of the story?', 'What problem does the story begin with?', 'What lesson does the story teach?'];
const TEXT_CONTENT = ['Write one sentence about the setting.', 'Name two things the main character wants.'];
const OPEN_CONTENT = ['Write a short paragraph about a time you kept trying.'];

const question = (exId, i, content, meta) => ({ id: `q_${exId}_${i}`, exerciseId: exId, content, orderIndex: i, meta, visibility: 'VISIBLE', createdAt: T0, updatedAt: T0 });
// a student's view of the multiple choice questions: options are plain strings
const mcQuestionsStudent = () => MC_CONTENT.map((c, i) => question('ex_mc', i, c, { options: OPTIONS[i] }));
// the editor's view: options carry the right answer
const mcQuestionsEditor = () => MC_CONTENT.map((c, i) => question('ex_mc', i, c, { options: OPTIONS[i].map((text, k) => ({ text, isCorrect: k === (i === 2 ? 0 : 1 - (i % 2)) })) }));
const textQuestions = () => TEXT_CONTENT.map((c, i) => question('ex_text', i, c, {}));
const openQuestions = () => OPEN_CONTENT.map((c, i) => question('ex_open', i, c, {}));
const QUESTIONS = { ex_mc: mcQuestionsStudent, ex_text: textQuestions, ex_open: openQuestions };

const EX = [
  { id: 'ex_mc', title: 'Reading check', type: 'MULTIPLE_CHOICE', orderIndex: 0, questionCount: 3, settings: {} },
  { id: 'ex_text', title: 'Short answers', type: 'TEXT_ANSWER', orderIndex: 1, questionCount: 2, settings: {} },
  { id: 'ex_open', title: 'Reflection essay', type: 'OPEN_ANSWER', orderIndex: 2, questionCount: 1, settings: { allowPhotos: true } },
].map((e, i) => ({
  lessonId: LESSON, createdAt: T0, updatedAt: T0, submissionCount: 4,
  mySubmissionStatus: i === 0 ? 'DRAFT' : null, mySubmissionId: i === 0 ? 'sub_mine' : null, ...e,
}));

function answerText(exId, qi, s) {
  if (exId === 'ex_mc') return OPTIONS[qi][(s + qi) % 3];
  if (exId === 'ex_text') return ['The story happens in a small fishing village.', 'She wants to find her lost boat and to make new friends.'][qi];
  return 'Last winter I wanted to learn the guitar. My fingers hurt and the songs sounded bad, but I practised every day and now I can play three songs.';
}
function submissionsOf(exId, withAnswers) {
  const qs = QUESTIONS[exId]();
  return STUDENTS.map((user, s) => {
    const status = STATUSES[exId][s];
    const sub = {
      id: `sub_${exId}_${s}`, exerciseId: exId, user, status, createdAt: T0 + s * DAY, updatedAt: T0 + s * DAY,
      submittedAt: status === 'DRAFT' ? null : T0 + s * DAY, approvedAt: status === 'APPROVED' ? T0 + s * DAY + 3600000 : null,
    };
    if (withAnswers) {
      sub.attachments = [];
      sub.answers = qs.map((q, qi) => ({
        id: `ans_${exId}_${s}_${qi}`, questionId: q.id, questionContent: q.content, answer: answerText(exId, qi, s),
        teacherComment: status === 'NEEDS_REVISION' && qi === 0 ? 'Please look at the text again.' : null, createdAt: T0, updatedAt: T0,
      }));
    }
    return sub;
  });
}

const LESSON_BASE = {
  id: LESSON, moduleId: 'mod_pic', title: 'Reading a story', orderIndex: 0, hasSummary: true, exerciseCount: 3,
  completed: false, completedExerciseCount: 1, createdAt: T0, updatedAt: T0, moduleTitle: 'Unit 1: Stories', submissionCount: 12,
};
const SUMMARY = {
  id: 'sum_pic', lessonId: LESSON, version: 2, createdAt: T0, updatedAt: T0, editedBy: teacher,
  content: 'A story has characters, a setting and a problem.\n\nFind who the story is about. Find where and when it happens. Decide what lesson it teaches.\n\nRead the story twice before you answer the questions.',
};
const MODULE = { id: 'mod_pic', courseId: COURSE, title: 'Unit 1: Stories', orderIndex: 0, lessonCount: 1, submissionCount: 12, createdAt: T0, updatedAt: T0 };
const COURSE_BODY = {
  id: COURSE, code: 'ENG6', title: 'English Grade 6', description: 'Reading, writing and speaking for grade 6.', visibility: 'PRIVATE',
  createdBy: teacher, settings: {}, createdAt: T0, updatedAt: T0, moduleCount: 1, enrollmentCount: 5, pendingEnrollmentCount: 1,
  myEnrollment: { id: 'enr_teacher', role: 'TEACHER', status: 'ACTIVE', joinedAt: T0 },
  progress: { completedLessons: 0, totalLessons: 1, lastVisitedLessonId: LESSON, lastVisitedLessonTitle: 'Reading a story', lastVisitedAt: T0 },
};
const OTHER_COURSE = {
  id: 'crs_other', code: 'MATH5', title: 'Math Club', description: 'Puzzles and number games.', visibility: 'PUBLIC',
  createdBy: { id: 'usr_other', name: 'Thầy Hùng', email: 'hung@example.test', avatarUrl: null }, settings: {}, createdAt: T0, updatedAt: T0,
  moduleCount: 3, enrollmentCount: 12, myEnrollment: { id: 'enr_other', role: 'LEARNER', status: 'ACTIVE', joinedAt: T0 },
  progress: { completedLessons: 2, totalLessons: 6, lastVisitedLessonId: 'les_other', lastVisitedLessonTitle: 'Fractions', lastVisitedAt: T0 },
};
const ENROLLMENTS = [
  ...STUDENTS.map((user, i) => ({ id: `enr_${i}`, courseId: COURSE, courseName: 'English Grade 6', user, role: 'LEARNER', status: i === 3 ? 'PENDING' : 'ACTIVE', joinedAt: i === 3 ? null : T0, createdAt: T0 + i * DAY, updatedAt: T0 })),
  { id: 'enr_teacher', courseId: COURSE, courseName: 'English Grade 6', user: teacher, role: 'TEACHER', status: 'ACTIVE', joinedAt: T0, createdAt: T0, updatedAt: T0 },
];
const GAME_QUESTIONS = [
  ['What is the capital of France?', ['Paris', 'Rome', 'Madrid'], 0],
  ['Which planet is closest to the sun?', ['Venus', 'Mercury', 'Mars'], 1],
  ['How many legs does a spider have?', ['Six', 'Eight', 'Ten'], 1],
  ['Which word is a verb?', ['Table', 'Quickly', 'Run'], 2],
].map(([content, options, correctIndex], i) => ({ id: `gq_${i}`, courseId: COURSE, moduleId: 'mod_pic', content, options, correctIndex, orderIndex: i, createdAt: T0, updatedAt: T0 }));

const ok = body => ({ status: 200, body });

function fixture(method, path, query) {
  const exact = p => path === p;
  if (method === 'POST' && /^\/api\/v1\/lessons\/[^/]+\/visit$/.test(path)) return { status: 204, body: '' };
  if (method !== 'GET') return null;
  if (exact('/api/v1/users/me')) return ok(ME);
  if (exact('/api/v1/users/me/courses')) return ok({ created: [COURSE_BODY], enrolled: [OTHER_COURSE] });
  if (exact(`/api/v1/courses/${COURSE}/last-updates`)) return ok({ courseId: COURSE, lastUpdates: {} });
  if (exact(`/api/v1/courses/${COURSE}`)) return ok(COURSE_BODY);
  if (exact(`/api/v1/courses/${COURSE}/syllabus`)) return ok({ course: COURSE_BODY, modules: [{ ...MODULE, lessons: [LESSON_BASE] }] });
  if (exact(`/api/v1/courses/${COURSE}/modules`)) return ok([MODULE]);
  if (exact('/api/v1/modules/mod_pic')) return ok(MODULE);
  if (exact('/api/v1/modules/mod_pic/lessons')) return ok([LESSON_BASE]);
  if (exact(`/api/v1/lessons/${LESSON}`)) return ok({ ...LESSON_BASE, module: { id: MODULE.id, title: MODULE.title, orderIndex: 0 }, summary: SUMMARY, exercises: EX });
  if (exact(`/api/v1/lessons/${LESSON}/summary`)) return ok(SUMMARY);
  if (exact(`/api/v1/lessons/${LESSON}/exercises`)) {
    const expand = (query.get('expand') || '').split(',');
    if (!expand.includes('questions')) return ok(EX);
    return ok(EX.map(e => ({
      ...e, questions: QUESTIONS[e.id](),
      mySubmission: e.id === 'ex_mc' ? { id: 'sub_mine', exerciseId: 'ex_mc', user: teacher, status: 'DRAFT', createdAt: T0, updatedAt: T0, submittedAt: null, approvedAt: null, attachments: [], answers: [{ id: 'ans_mine', questionId: 'q_ex_mc_0', questionContent: MC_CONTENT[0], answer: OPTIONS[0][1], teacherComment: null, createdAt: T0, updatedAt: T0 }] } : null,
    })));
  }
  if (exact(`/api/v1/lessons/${LESSON}/submissions`)) {
    return ok({ exercises: EX.map(e => ({ id: e.id, title: e.title, type: e.type, orderIndex: e.orderIndex, questions: QUESTIONS[e.id](), submissions: submissionsOf(e.id, true) })) });
  }
  let m = path.match(/^\/api\/v1\/exercises\/(ex_[a-z]+)$/);
  if (m) return ok(EX.find(e => e.id === m[1]));
  m = path.match(/^\/api\/v1\/exercises\/(ex_[a-z]+)\/questions$/);
  if (m) return ok(m[1] === 'ex_mc' ? mcQuestionsEditor() : QUESTIONS[m[1]]());
  m = path.match(/^\/api\/v1\/exercises\/(ex_[a-z]+)\/submissions$/);
  if (m) return ok(submissionsOf(m[1], false));
  if (exact(`/api/v1/courses/${COURSE}/enrollments`)) return ok({ items: ENROLLMENTS, nextCursor: null });
  if (exact(`/api/v1/courses/${COURSE}/game-questions/counts`)) return ok({ total: GAME_QUESTIONS.length, modules: [{ moduleId: 'mod_pic', count: GAME_QUESTIONS.length }] });
  if (exact(`/api/v1/courses/${COURSE}/game-questions`)) return ok({ items: GAME_QUESTIONS, nextCursor: null });
  return null;
}

// a fixture that throws counts as an /api/ call with no usable fixture: it fails the run after the browser is stopped
function safeFixture(method, path, query) {
  try {
    return fixture(method, path, query);
  } catch (err) {
    unknown.push(`${method} ${path} (fixture threw: ${err.message})`);
    return { status: 500, body: { errors: [{ reason: 'The screen pictures fixture failed.' }] } };
  }
}

// ---- server, browser -------------------------------------------------------------------------------------------------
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
  const profile = mkdtempSync(join(tmpdir(), 'screens-'));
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
        const f = p.request.method === 'OPTIONS' ? { status: 204, body: '' }
          : safeFixture(p.request.method, url.pathname, url.searchParams) ?? (unknown.push(`${p.request.method} ${url.pathname}${url.search}`), { status: 404, body: { errors: [{ reason: 'The screen pictures have no fixture for this.' }] } });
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
      access_token: 'pic-access', token_expiry: String(farFuture), refresh_token: 'pic-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify(ME), user_name: 'Cô Mai', user_role: 'TEACHER',
    };
    const sessionScript = `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session)}; for (const k in s) localStorage.setItem(k, s[k]); }`;
    let sessionId = null;
    const value = async expression => (await cdp.send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    const waitFor = async (expression, what) => {
      for (let i = 0; i < 150; i++) {
        if (await value(expression).catch(() => false)) return;
        await sleep(100);
      }
      const shown = await value('document.body.innerText.slice(0, 300)').catch(() => '');
      throw new Error(`never saw ${what}; the page shows: ${JSON.stringify(shown)}`);
    };
    const hasText = text => `document.body.innerText.includes(${JSON.stringify(text)})`;

    for (const size of SIZES) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: size.mobile });
      for (const name of ASKED.length ? ASKED : Object.keys(MOMENTS)) {
        const moment = MOMENTS[name];
        if (sessionId) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: sessionId });
        sessionId = null;
        if (moment.signedIn === false) {
          await cdp.send('Page.navigate', { url: `${origin}/login` });
          await sleep(500);
          await value('localStorage.clear()');
        } else {
          sessionId = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: sessionScript })).identifier;
        }
        await cdp.send('Page.navigate', { url: `${origin}${moment.route}` });
        await waitFor(hasText(moment.text), `"${moment.text}" on ${name}`);
        for (const [clickSel, awaited] of moment.steps ?? []) {
          await sleep(300);
          await waitFor(`!!document.querySelector(${JSON.stringify(clickSel)})`, clickSel);
          await value(`document.querySelector(${JSON.stringify(clickSel)}).click()`);
          await waitFor(`!!document.querySelector(${JSON.stringify(awaited)})`, awaited);
        }
        await sleep(1000); // fonts, icons and transitions
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const file = resolve(OUT, `${name}-${size.name}.png`);
        writeFileSync(file, Buffer.from(shot.data, 'base64'));
        console.log(`saved ${file}`);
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

main().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
