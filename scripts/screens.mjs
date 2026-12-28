#!/usr/bin/env node
// Saves pictures of the course and teacher screens as a signed-in teacher sees them (and the sign-in screen with nobody
// signed in), so a change to the look can be compared before and after.
//
//   npm run build
//   node scripts/screens.mjs <output folder> [moment ...] [--census] [--layout]
//
// --census also writes <picture name>.json beside each picture: the styles of its text and typing boxes (scripts/type-census.mjs).
// --layout also writes <picture name>.layout.json: each page column's gaps and width (scripts/layout-census.mjs), and
// <moment>-wide.layout.json: the same in a 1920 by 1080 window, with no picture (at 1440 a wide column beside a sidebar
// fills its area, so it cannot be seen off centre), and <moment>-narrow.layout.json, 710 by 800: the burger shows and the
// narrower columns are centred. It fails the run, one line per broken rule, when a column is off
// centre, starts on another line than the burger, lacks the page's gutter, is not the width its name says or names another than its moment's (WIDTHS), or when a
// moment other than login, attempt and the design system's has no column.
//
// Moments (routes in projects/web/src/app/app.routes.ts): login, dashboard, profile, lesson-summary, lesson-exercises,
// lesson-submissions, lesson-submissions-sheet (the first exercise opened and its first question pressed, so the side
// sheet of hand-ins is open), attempt (an exercise attempt whose first exercise is multiple choice), manage-material,
// manage-material-empty (no module yet), manage-material-add (the title box of a new module), manage-material-outline (Fast Create with a paste),
// manage-enrollment, manage-lesson (lesson detail), manage-editor (exercise editor), manage-game-questions,
// manage-submissions (the lessons with hand-ins), manage-submissions-students (one lesson, By student),
// manage-submissions-mark-all (the question "Mark all as reviewed" asks first),
// manage-submissions-student (one student's lesson: the review and the answers), manage-submissions-questions (one
// lesson, By question, its first question, a multiple choice one, chosen), manage-submissions-long (By question in a lesson of
// 24 questions, scrolled down its answers) and manage-submissions-long-list (the same, its list opened on a phone), course-home (the course's home as a student
// sees it while the course has no lesson yet, else the app goes on to the first lesson), course-games (the Games page)
// course-notes (the Hall of notes, with a post of every kind), course-notes-open (a note of it with its comments),
// note-format, comment-format and comment-edit-format (text selected in the box of a note, a new comment and an edited
// comment, so the formatting bar shows), note-pictures-full (a note edited with its four pictures), comment-actions (a
// comment's bar with its menu open),
// manage-fisher-quizzes (Tangerine Fisher's quiz list) and bell (the dashboard with the notification panel open; opening it
// clears the bell's number, which the other moments with a navbar show). design-system (the index), design-system-color, design-system-button and
// design-system-dialog (a dialog open) are pages of the design system, seen signed out.
// lesson-exercises, attempt, course-home, course-games and the moments of notes and comments are seen as a student (`learner`), the rest as the teacher.
// Sizes: 1440 by 900 and a phone's 390 by 844. Files are named <moment>-<desktop|phone>.png: 76 files for the 38 moments.
// manage-submissions-student and manage-submissions-questions are taller (their `height`), so the whole screen is in one
// picture: the manage area scrolls inside the window.
//
// Fixtures: one course, one module, one lesson with three exercises (multiple choice, text answer, open answer) and four
// students with hand-ins, two of them still a draft. Every screen's answers, marks, comments, counts and photos come from
// one table of who answered what, so the screens agree. A moment is ready when a text of its fixtures shows on the page, plus a short
// settle time.
//
// It serves the existing build from dist/web/browser on a local port, starts headless Brave (CHROME_BIN
// overrides the path) with a throwaway profile, and drives it over the DevTools Protocol: a fake signed-in teacher or student,
// every /api/ request answered here from small fixtures (the real backend is never reached; an /api/ call with no
// fixture fails the run). It fails if a request leaves for any host but the two font hosts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_CENSUS } from './type-census.mjs';
import { LAYOUT_CENSUS, checkLayout } from './layout-census.mjs';

const COURSE = 'crs_pic';
const LESSON = 'les_pic';
const L = `/course/${COURSE}/lesson/${LESSON}`;
const M = `/course/${COURSE}/manage`;
// twoLessons: the module holds a second lesson, so the lesson screen shows its Previous and Next bar
// route: where to go; text: shown once the screen has its data; show: scrolled into view before the picture; steps: [selector to click or script to run, selector awaited after]
// types `text` in a box and selects `word` of it
const selectIn = (box, word, text) => `(() => {
  const area = document.querySelector('${box} textarea');
  const text = ${JSON.stringify(text ?? null)};
  if (text !== null) { area.value = text; area.dispatchEvent(new Event('input', { bubbles: true })); }
  area.focus();
  const at = area.value.indexOf('${word}');
  area.setSelectionRange(at, at + ${word.length});
})()`;
// a paste into Fast Create with a line of each kind the preview words
const OUTLINE = 'Here is your outline:\n1. Unit 1: Stories\n- Reading a story\n- Writing your own story\n\n2. Unit 2: Poems\n- Rhyme and rhythm\n- Thơ lục bát\n- Rhyme and rhythm';
const OPEN_NOTE = ['.post__comments', '.layer .comments__list'];
const EDIT_NOTE = [['.layer .post__kebab', '.layer .post__edit'], ['.layer .post__edit', 'app-board-composer textarea']];
const MOMENTS = {
  login: { route: '/login', text: 'Sign in', signedIn: false },
  dashboard: { route: '/', text: 'Math Club' },
  profile: { route: '/profile', text: '@mai' },
  'lesson-summary': { route: `${L}/summary`, text: 'Linh Tran', twoLessons: true },
  'lesson-exercises': { route: `${L}/exercises`, text: 'Reading check', learner: true },
  'lesson-submissions': { route: `${L}/submissions`, text: 'Reflection essay' },
  'lesson-submissions-sheet': { route: `${L}/submissions`, text: 'Reading check', steps: [['.exercise-card--clickable', '.question-item'], ['.question-item', '.submission-message']] },
  attempt: { route: `${L}/attempt`, text: 'Who is the main character', learner: true, show: '.answer-review__comment' },
  'manage-material': { route: `${M}/material`, text: 'Reading a story' },
  'manage-material-empty': { route: `${M}/material`, text: 'No modules yet', noModules: true },
  'manage-material-add': { route: `${M}/material`, text: 'Reading a story', steps: [['.material-header__add button', '.module-add-form']] },
  'manage-material-outline': { route: `${M}/material`, text: 'Reading a story', height: { desktop: 1250, phone: 1450 }, steps: [
    [{ run: `document.querySelector('.material-header__actions button').click()` }, '.outline textarea'],
    [{ run: selectIn('.outline', 'Here', OUTLINE) }, '.preview'],
  ] },
  'manage-submissions': { route: `${M}/submissions`, text: 'handed in' },
  'manage-submissions-students': { route: `${M}/submissions/lesson/${LESSON}`, text: 'exercises handed in' },
  'manage-submissions-mark-all': { route: `${M}/submissions/lesson/${LESSON}`, text: 'exercises handed in', steps: [['.student-list__head button', '[role="dialog"]']] },
  'manage-submissions-student': { route: `${M}/submissions/lesson/${LESSON}/student/usr_linh`, text: 'left to review', height: { desktop: 1800, phone: 2330 } },
  'manage-submissions-questions': { route: `${M}/submissions/lesson/${LESSON}?view=questions`, text: 'Open hand-in', height: { desktop: 1200, phone: 1500 } },
  'manage-submissions-long': { route: `${M}/submissions/lesson/${LESSON}?view=questions&q=q_ex_long_14`, text: 'Open hand-in', longLesson: true, steps: [[{ run: `document.querySelector('.page-scroll:has(app-submissions-questions)').scrollTop = 500` }, '.split']] },
  'manage-submissions-long-list': { route: `${M}/submissions/lesson/${LESSON}?view=questions&q=q_ex_long_14`, text: 'Open hand-in', longLesson: true, steps: [[{ run: `document.querySelector('.stepper__pick button')?.click()` }, '.list']] },
  'manage-enrollment': { route: `${M}/enrollment`, text: 'Bao Le' },
  'manage-lesson': { route: `${M}/material/lesson/${LESSON}`, text: 'Reflection essay' },
  'manage-editor': { route: `${M}/exercise/ex_mc/edit?lessonId=${LESSON}`, text: 'Who is the main character' },
  'manage-game-questions': { route: `${M}/game-questions`, text: 'What is the capital of France' },
  'course-home': { route: `/course/${COURSE}`, text: 'Select a lesson from the sidebar', learner: true, noLessons: true },
  'course-games': { route: `/course/${COURSE}/games`, text: 'Pick a game to play', learner: true },
  'course-notes': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, height: { desktop: 3000, phone: 2900 } },
  'course-notes-open': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, steps: [OPEN_NOTE] },
  'note-format': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, steps: [OPEN_NOTE, ...EDIT_NOTE, [{ run: selectIn('app-board-composer', 'main character') }, '.tools']] },
  'note-pictures-full': { route: `/course/${COURSE}/notes?note=bnt_feed_7`, text: 'You have seen every note', learner: true, steps: EDIT_NOTE },
  'comment-format': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, steps: [OPEN_NOTE, [{ run: selectIn('.composer', 'hungry', 'The fox is only hungry.') }, '.tools']] },
  'comment-edit-format': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, steps: [OPEN_NOTE, ['.comment__edit-button', '.comment__edit textarea'], [{ run: selectIn('.comment__edit', 'crow') }, '.tools']] },
  'comment-actions': { route: `/course/${COURSE}/notes`, text: 'You have seen every note', learner: true, steps: [OPEN_NOTE, ['.comment__more', '.comment__menu']] },
  'manage-fisher-quizzes': { route: `${M}/fisher-quizzes`, text: 'Animals and their homes' },
  bell: { route: '/', text: 'Math Club', steps: [['.bell-btn', '.line']] },
  'design-system': { route: '/design-system', text: 'Page column', signedIn: false, height: { desktop: 4500, phone: 9000 } },
  'design-system-color': { route: '/design-system/styles/color', text: 'Whiteboard', signedIn: false, height: { desktop: 3800, phone: 4600 } },
  'design-system-button': { route: '/design-system/components/button', text: 'In a template', signedIn: false, height: { desktop: 3600, phone: 5000 } },
  'design-system-dialog': { route: '/design-system/components/dialog', text: 'In a template', signedIn: false, steps: [[{ run: `[...document.querySelectorAll('app-ds-example button')].at(-1).click()` }, '[role="dialog"]']] },
};
const SIZES = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'phone', width: 390, height: 844, mobile: true },
];
const CENSUS = process.argv.includes('--census');
const LAYOUT = process.argv.includes('--layout');
// --layout's other windows, measured only
const MEASURED = [
  { name: 'wide', width: 1920, height: 1080, mobile: false },
  { name: 'narrow', width: 710, height: 800, mobile: false },
];
// moments --layout allows to have no page column
const NO_COLUMN = new Set(['login', 'attempt', 'design-system', 'design-system-color', 'design-system-button', 'design-system-dialog']);
// the width each other moment's column must name; a moment not listed is wide
const WIDTHS = {
  profile: 'form', 'manage-lesson': 'reading', 'manage-editor': 'reading',
  'course-notes': 'feed', 'course-notes-open': 'feed', 'note-format': 'feed', 'note-pictures-full': 'feed',
  'comment-format': 'feed', 'comment-edit-format': 'feed', 'comment-actions': 'feed',
};
const [OUT, ...ASKED] = process.argv.slice(2).filter(a => a !== '--census' && a !== '--layout');
if (!OUT || ASKED.some(m => !(m in MOMENTS))) {
  console.error(`usage: node scripts/screens.mjs <output folder> [${Object.keys(MOMENTS).join('|')} ...] [--census] [--layout]`);
  process.exit(2);
}
const ROOT = fileURLToPath(new URL('../dist/web/browser', import.meta.url));
const BRAVE = process.env.CHROME_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const answered = []; // /api/ requests answered from fixtures
const offLayout = []; // --layout's broken rules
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
  ex_mc: ['SUBMITTED', 'SUBMITTED', 'SUBMITTED', 'SUBMITTED'],
  ex_text: ['SUBMITTED', 'SUBMITTED', 'DRAFT', 'SUBMITTED'],
  ex_open: ['SUBMITTED', 'DRAFT', 'SUBMITTED', 'SUBMITTED'],
};

const OPTIONS = [
  ['Anna', 'The old fisherman', 'The village mayor'],
  ['A storm at sea', 'A lost key', 'A birthday party'],
  ['Be patient and keep trying', 'Always travel alone', 'Never trust a stranger'],
];
const MC_CONTENT = ['Who is the main character of the story?', 'What problem does the story begin with?', 'What lesson does the story teach?'];
const TEXT_CONTENT = ['Write one sentence about the setting.', 'Name two things the main character wants.'];
// the server makes an open answer's one question from the exercise's title
const OPEN_CONTENT = ['Reflection essay'];
const CONTENT = { ex_mc: MC_CONTENT, ex_text: TEXT_CONTENT, ex_open: OPEN_CONTENT };
// the right option of each multiple choice question
const KEY = [1, 0, 0];

const question = (exId, i, content, meta) => ({ id: `q_${exId}_${i}`, exerciseId: exId, content, orderIndex: i, meta, visibility: 'VISIBLE', createdAt: T0, updatedAt: T0 });
// set per moment: who is signed in, the course's teacher or one of its students
let learner = false;
// set per moment: the course has its module but no lesson in it
let noLessons = false;
// set per moment: the course has no module
let noModules = false;
// set per moment: the module holds a second lesson
let twoLessons = false;
let longLesson = false;
// a student's view of the multiple choice questions: options carry the text only
const mcQuestionsStudent = () => MC_CONTENT.map((c, i) => question('ex_mc', i, c, { options: OPTIONS[i].map(text => ({ text })) }));
// the editor's view: options carry the right answer
const mcQuestionsEditor = () => MC_CONTENT.map((c, i) => question('ex_mc', i, c, { options: OPTIONS[i].map((text, k) => ({ text, isCorrect: k === KEY[i] })) }));
const textQuestions = () => TEXT_CONTENT.map((c, i) => question('ex_text', i, c, {}));
const openQuestions = () => OPEN_CONTENT.map((c, i) => question('ex_open', i, c, {}));
const QUESTIONS = { ex_mc: () => (learner ? mcQuestionsStudent() : mcQuestionsEditor()), ex_text: textQuestions, ex_open: openQuestions };

const EX = [
  { id: 'ex_mc', title: 'Reading check', type: 'MULTIPLE_CHOICE', orderIndex: 0, questionCount: 3, settings: {} },
  { id: 'ex_text', title: 'Short answers', type: 'TEXT_ANSWER', orderIndex: 1, questionCount: 2, settings: {} },
  { id: 'ex_open', title: 'Reflection essay', type: 'OPEN_ANSWER', orderIndex: 2, questionCount: 1, settings: { allowPhotos: true } },
].map((e, i) => ({
  lessonId: LESSON, createdAt: T0, updatedAt: T0, submissionCount: 4,
  mySubmissionStatus: i === 0 ? 'DRAFT' : null, mySubmissionId: i === 0 ? 'sub_mine' : null, ...e,
}));

// ---- the one story of who answered what: every screen's answers, marks, comments and counts come from here -----------
// the option each student picked for the three multiple choice questions, students in the order of STUDENTS
const MC_PICKS = [[1, 1, 0], [0, 0, 1], [2, 2, 0], [1, 0, 0]];
const TEXT_ANSWERS = ['The story happens in a small fishing village.', 'She wants to find her lost boat and to make new friends.'];
const OPEN_ANSWER = 'Last winter I wanted to learn the guitar. My fingers hurt and the songs sounded bad, but I practised every day and now I can play three songs.';
// keys are <student>:<exercise>:<question>
const COMMENTS = {
  '0:ex_mc:1': 'Read the first page again.\nWhat did the fisherman lose?',
  '0:ex_open:0': 'Lovely pictures. Which song do you like best?',
  '1:ex_mc:0': 'Who does the story follow?',
};
// marks set by hand; multiple choice is marked by the key, except the one the teacher took back
const TEACHER_MARKS = { '0:ex_text:1': 'RIGHT', '3:ex_text:0': 'RIGHT', '3:ex_text:1': 'WRONG', '3:ex_open:0': 'RIGHT' };
const UNMARKED = '2:ex_mc:0';
// photos are small drawings written into their addresses, so nothing is fetched
const drawing = body => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320">${body}</svg>`)}`;
const PHOTOS = {
  '0:ex_open': [
    drawing('<rect width="320" height="320" fill="#bfe3f5"/><circle cx="240" cy="80" r="40" fill="#f6c445"/><path d="M0 320 110 150 190 250 240 190 320 320Z" fill="#3f8f5b"/>'),
    drawing('<rect width="320" height="320" fill="#f3e2c7"/><circle cx="160" cy="215" r="75" fill="#a0522d"/><circle cx="160" cy="130" r="50" fill="#a0522d"/><circle cx="160" cy="185" r="25" fill="#3b2414"/><rect x="148" y="20" width="24" height="100" fill="#3b2414"/>'),
  ],
};
const photosOf = (s, exId) => (PHOTOS[`${s}:${exId}`] ?? []).map((url, i) => ({
  id: `att_${s}_${exId}_${i}`, kind: 'IMAGE', contentType: 'image/svg+xml', sizeBytes: url.length, url, urlExpiresAt: Date.now() + 6 * 3600 * 1000, createdAt: T0,
}));

function answerOf(s, exId, qi) {
  const key = `${s}:${exId}:${qi}`;
  const byKey = exId === 'ex_mc' && key !== UNMARKED && STATUSES[exId][s] !== 'DRAFT';
  const mark = byKey ? (MC_PICKS[s][qi] === KEY[qi] ? 'RIGHT' : 'WRONG') : TEACHER_MARKS[key] ?? null;
  return {
    id: `ans_${exId}_${s}_${qi}`, questionId: `q_${exId}_${qi}`, questionContent: CONTENT[exId][qi],
    answer: exId === 'ex_mc' ? OPTIONS[qi][MC_PICKS[s][qi]] : exId === 'ex_text' ? TEXT_ANSWERS[qi] : OPEN_ANSWER,
    teacherComment: COMMENTS[key] ?? null, mark, markSource: byKey ? 'KEY' : mark && 'TEACHER',
    answeredAt: T0, createdAt: T0, updatedAt: T0,
  };
}
const answersOf = (s, exId) => CONTENT[exId].map((_, qi) => answerOf(s, exId, qi));
const handIn = (s, exId) => {
  const status = STATUSES[exId][s];
  return {
    id: `sub_${exId}_${s}`, exerciseId: exId, user: STUDENTS[s], status, createdAt: T0 + s * DAY, updatedAt: T0 + s * DAY,
    submittedAt: status === 'DRAFT' ? null : T0 + s * DAY, approvedAt: null, attachments: photosOf(s, exId), answers: answersOf(s, exId),
  };
};
const handedIn = s => Object.keys(STATUSES).filter(exId => STATUSES[exId][s] !== 'DRAFT');
// what a set of answers counts to
const tallyOf = answers => ({
  toMark: answers.filter(a => !a.mark).length, right: answers.filter(a => a.mark === 'RIGHT').length,
  wrong: answers.filter(a => a.mark === 'WRONG').length, comments: answers.filter(a => a.teacherComment).length,
});
function submissionsOf(exId, withAnswers) {
  return STUDENTS.map((_, s) => {
    const { attachments, answers, ...sub } = handIn(s, exId);
    return withAnswers ? { ...sub, attachments, answers } : sub;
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

const FISHER_QUIZZES = [
  ['Animals and their homes', 8], ['Verbs in the past', 12], ['Story words', 1],
].map(([title, questionCount], i) => ({ id: `fq_${i}`, title, questionCount, updatedAt: T0 - i * DAY }));

// ---- the student's side: Linh, the first student, who has handed in all three exercises and been reviewed
const LEARNER_ME = { ...STUDENTS[0], username: 'linh', role: 'USER', emailVerified: true, googleConnected: false };
const me = () => (learner ? LEARNER_ME : ME);
// she has handed in every exercise, so the lesson is complete from the first read (else the app celebrates over the picture)
const courseBody = () => (learner ? {
  ...COURSE_BODY, myEnrollment: { id: 'enr_0', role: 'LEARNER', status: 'ACTIVE', joinedAt: T0 },
  progress: { ...COURSE_BODY.progress, completedLessons: 1 },
} : COURSE_BODY);
const lessonBody = () => (learner ? { ...LESSON_BASE, completed: true, completedExerciseCount: 3 } : LESSON_BASE);
const exercisesBody = () => (learner ? EX.map(e => ({ ...e, mySubmissionStatus: STATUSES[e.id][0], mySubmissionId: `sub_${e.id}_0` })) : EX);
const REVIEW = {
  lessonId: LESSON, userId: STUDENTS[0].id, writtenBy: teacher, updatedAt: T0,
  content: 'Good work, Linh. You followed the story well and you picked the main character at once.\n\nNext time, read the beginning twice before you choose what the problem is.',
};

// ---- the lesson's whiteboard: one note in each of the five frame colours, at both ends of the tilt ------------------
const boardNote = (id, x, y, tilt, color, user, reactionCount, commentCount) => ({
  id, x, y, tilt, color, author: { id: user.id, name: user.name, avatarUrl: null }, reactionCount, commentCount, createdAt: T0,
});
const BOARD_NOTES = [
  boardNote('bnt_1', 300, 260, -3.2, 'YELLOW', STUDENTS[0], 3, 2),
  boardNote('bnt_2', 760, 420, 2.4, 'PINK', STUDENTS[1], 0, 0),
  boardNote('bnt_3', 1240, 300, -1.1, 'BLUE', teacher, 5, 12),
  boardNote('bnt_4', 540, 980, 4, 'GREEN', { id: 'usr_long', name: 'Nguyen Hoang Bao Chau' }, 1, 0),
  boardNote('bnt_5', 1880, 1380, -4, 'ORANGE', STUDENTS[2], 0, 4),
];
const BOARD = { width: 2000, height: 1500, noteSize: 240, gap: 20, maxNotes: 15, maxNotesPerPerson: 2, myNoteCount: 1, notes: BOARD_NOTES };

// ---- the Hall of notes: short on its colour, one picture, long, three pictures, four, two, and a list ------------------
const picture = (id, sky, hill) => ({
  id, kind: 'IMAGE', contentType: 'image/svg+xml', sizeBytes: 900, createdAt: T0,
  url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${sky}"/><path d="M0 440 220 200 400 400 580 240 800 460V600H0z" fill="${hill}"/></svg>`)}`,
});
const PICTURES = [picture('att_1', '#bfe3f5', '#2f6b57'), picture('att_2', '#f7cfa8', '#6e3b47'), picture('att_3', '#cfd8f3', '#3a4678'), picture('att_4', '#d9efd0', '#3f7038')];
const person = ({ id, name }) => ({ id, name, avatarUrl: null });
const reaction = (emoji, count, mine = false) => ({ emoji, count, mine, people: STUDENTS.slice(0, count).map(person) });
const feedNote = (n, color, user, content, pictures, reactions, commentCount, more = {}) => ({
  lessonTitle: 'Reading a story',
  note: {
    ...boardNote(`bnt_feed_${n}`, 500, 500, 0, color, user, reactions.reduce((sum, r) => sum + r.count, 0), commentCount),
    lessonId: LESSON, content, mentions: [person(STUDENTS[0])], attachments: PICTURES.slice(0, pictures), reactions,
    editedAt: null, canEdit: false, canDelete: false, canMove: false, ...more,
  },
});
const LONG = Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1}: read the beginning twice before you choose what the problem of the story is.`).join('\n\n');
const FEED = [
  feedNote(1, 'PINK', STUDENTS[0], 'The fox is the main character, not the crow! 🦊', 0, [reaction('LIKE', 3, true), reaction('LOVE', 2)], 2, { canEdit: true, canDelete: true, canMove: true, editedAt: T0 }),
  feedNote(2, 'BLUE', STUDENTS[1], 'I drew the place where the story begins.', 1, [reaction('WOW', 2)], 0),
  feedNote(3, 'GREEN', teacher, `Well done, <@usr_linh>.\n\n${LONG}`, 0, [], 12),
  feedNote(4, 'ORANGE', { id: 'usr_long', name: 'Nguyen Hoang Bao Chau' }, 'Three scenes, in order.', 3, [reaction('LIKE', 1)], 1),
  feedNote(5, 'YELLOW', STUDENTS[2], 'Why does the crow drop the cheese?', 0, [], 0),
  feedNote(6, 'GREEN', STUDENTS[3], 'Two more, and four below.', 2, [], 0),
  feedNote(7, 'BLUE', STUDENTS[3], '- one\n- two', 4, [], 0, { canEdit: true }),
];
const feedComment = (n, user, content, more = {}) => ({
  id: `bcm_${n}`, noteId: 'bnt_feed_1', author: person(user), content, mentions: [], attachments: [], reactions: [], replyTo: null,
  replyToDeleted: false, editedAt: null, createdAt: T0, canEdit: false, canDelete: false, ...more,
});

// ---- reviewing: By student's two lists and Linh's lesson -------------------------------------------------------------
const reviewRow = s => ({
  user: STUDENTS[s], exercisesHandedIn: handedIn(s).length, exerciseCount: 3,
  ...tallyOf(handedIn(s).flatMap(exId => answersOf(s, exId))),
});
const reviewLists = () => {
  const rows = STUDENTS.map((_, s) => reviewRow(s));
  return { toReview: rows.filter(r => r.toMark > 0), reviewed: rows.filter(r => r.toMark === 0) };
};
const studentReview = () => ({
  user: STUDENTS[0], toReview: reviewLists().toReview.length, previousUserId: null, nextUserId: STUDENTS[1].id, review: REVIEW,
  exercises: EX.map(e => ({ id: e.id, title: e.title, type: e.type, orderIndex: e.orderIndex, questions: QUESTIONS[e.id](), submission: handIn(0, e.id) })),
});

// By question: every question with its numbers over the students who handed it in, and their answers to the first one
const handedInBy = exId => STUDENTS.map((_, s) => s).filter(s => STATUSES[exId][s] !== 'DRAFT');
const reviewQuestions = () => ({
  exercises: EX.map(e => ({
    id: e.id, title: e.title, type: e.type, orderIndex: e.orderIndex,
    questions: QUESTIONS[e.id]().map((q, qi) => {
      const answers = handedInBy(e.id).map(s => answerOf(s, e.id, qi));
      const { toMark, comments } = tallyOf(answers);
      const tally = e.id !== 'ex_mc' ? null : q.meta.options.map(o => ({ text: o.text, count: answers.filter(a => a.answer === o.text).length }));
      return { question: q, answers: answers.length, toMark, comments, tally };
    }),
  })),
});
const longReviewQuestions = () => ({
  exercises: ['a', 'b'].map((part, p) => ({
    id: `ex_long_${part}`, type: 'TEXT_ANSWER', orderIndex: p,
    title: `${p ? 'II' : 'I'}. Use the traditional square of opposition to find the answers to these problems. When a statement is given as false, simply enter an “F” into the square and compute, if possible, the other truth values.`,
    questions: Array.from({ length: 12 }, (_, i) => ({
      question: question('ex_long', p * 12 + i, `If “All fashion fads are products of commercial brainwashing” is ${i % 2 ? 'false' : 'true'}, what is the truth value of the following statements?\na. No fashion fads are products of commercial brainwashing.\nb. Some fashion fads are products of commercial brainwashing.`, {}),
      answers: 4, toMark: i % 3 ? 4 : 0, comments: i % 4, tally: null,
    })),
  })),
});
const longReviewAnswers = () => STUDENTS.map((user, s) => ({
  user, submissionId: `sub_long_${s}`, attachments: [],
  answer: { ...answerOf(0, 'ex_mc', 0), id: `ans_long_${s}`, questionId: 'q_ex_long_14', answer: 'a. F\nb. T\nc. F', mark: null, markSource: null, teacherComment: null },
}));
const reviewAnswers = () => handedInBy('ex_mc').map(s => ({
  user: STUDENTS[s], submissionId: `sub_ex_mc_${s}`, attachments: [], answer: answerOf(s, 'ex_mc', 0),
}));

// ---- the bell: two unread lines, an announcement and five read lines, one of every type --------------------------------------------------
const line = (id, type, read, params, actors = [teacher], actorCount = actors.length) => ({
  id, kind: 'NOTIFICATION', type, courseId: COURSE, lessonId: LESSON, actors: actors.map(({ id, name }) => ({ id, name })), actorCount,
  params: { courseTitle: 'English Grade 6', ...params }, title: null, body: null, link: null, at: T0, read,
});
const NOTIFICATIONS = [
  line('ntf_1', 'SUBMISSION_HANDED_IN', false, { lessonTitle: 'Reading a story' }, STUDENTS.slice(0, 2), 30),
  line('ntf_2', 'ENROLLMENT_REQUESTED', false, {}, [STUDENTS[3]]),
  {
    id: 'anc_1', kind: 'ANNOUNCEMENT', type: null, courseId: null, lessonId: null, actors: [], actorCount: 0, params: {},
    title: 'Planned maintenance', body: 'The app will be closed on Sunday from 6 to 7 in the morning.', link: null, at: T0, read: false,
  },
  line('ntf_3', 'ANSWERS_REVIEWED', true, { lessonTitle: 'Reading a story' }),
  line('ntf_4', 'SUBMISSION_APPROVED', true, { exerciseTitle: 'Short answers' }),
  line('ntf_5', 'REVISION_REQUESTED', true, { exerciseTitle: 'Short answers' }),
  line('ntf_6', 'LESSON_REVIEWED', true, { lessonTitle: 'Reading a story' }),
  line('ntf_7', 'ENROLLMENT_APPROVED', true, {}),
];

const ok = body => ({ status: 200, body });

function fixture(method, path, query) {
  const exact = p => path === p;
  if (method === 'POST' && /^\/api\/v1\/lessons\/[^/]+\/visit$/.test(path)) return { status: 204, body: '' };
  if (method === 'POST' && exact('/api/v1/notifications/seen')) return { status: 204, body: '' };
  if (method !== 'GET') return null;
  if (exact('/api/v1/notifications')) return ok({ items: NOTIFICATIONS, nextCursor: 'older' });
  if (exact('/api/v1/users/me')) return ok(me());
  if (exact('/api/v1/notifications/unseen-count')) return ok({ count: 3 });
  if (exact('/api/v1/users/me/courses')) return ok({ created: [COURSE_BODY], enrolled: [OTHER_COURSE] });
  if (exact(`/api/v1/courses/${COURSE}`)) return ok(courseBody());
  if (twoLessons && exact(`/api/v1/courses/${COURSE}/syllabus`)) {
    const second = { ...lessonBody(), id: 'les_two', title: 'Writing a story', orderIndex: 1 };
    return ok({ course: courseBody(), modules: [{ ...MODULE, lessonCount: 2, lessons: [lessonBody(), second] }] });
  }
  // a negative token: the client neither reads nor writes its cached syllabus, so no other moment's one gets in or out
  if ((noLessons || noModules || twoLessons) && exact(`/api/v1/courses/${COURSE}/last-updates`)) return ok({ courseId: COURSE, lastUpdates: { SYLLABUS: -1 } });
  if (noModules && exact(`/api/v1/courses/${COURSE}/syllabus`)) return ok({ course: courseBody(), modules: [] });
  if (noLessons && exact(`/api/v1/courses/${COURSE}/syllabus`)) return ok({ course: courseBody(), modules: [{ ...MODULE, lessonCount: 0, submissionCount: 0, lessons: [] }] });
  if (exact(`/api/v1/courses/${COURSE}/last-updates`)) return ok({ courseId: COURSE, lastUpdates: {} });
  if (exact(`/api/v1/courses/${COURSE}/games/tangerine-fisher/quizzes`)) return ok({ items: FISHER_QUIZZES, nextCursor: null });
  if (exact(`/api/v1/courses/${COURSE}/syllabus`)) return ok({ course: courseBody(), modules: [{ ...MODULE, lessons: [lessonBody()] }] });
  if (exact(`/api/v1/courses/${COURSE}/modules`)) return ok([MODULE]);
  if (exact('/api/v1/modules/mod_pic')) return ok(MODULE);
  if (exact('/api/v1/modules/mod_pic/lessons')) return ok([lessonBody()]);
  if (exact(`/api/v1/lessons/${LESSON}`)) return ok({ ...lessonBody(), module: { id: MODULE.id, title: MODULE.title, orderIndex: 0 }, summary: SUMMARY, exercises: exercisesBody() });
  if (exact(`/api/v1/lessons/${LESSON}/summary`)) return ok(SUMMARY);
  if (exact(`/api/v1/lessons/${LESSON}/board`)) return ok(BOARD);
  if (exact(`/api/v1/courses/${COURSE}/board-notes`)) return ok(query.get('cursor') ? { items: FEED.slice(3), nextCursor: null } : { items: FEED.slice(0, 3), nextCursor: 'older' });
  if (exact('/api/v1/board-notes/bnt_feed_1')) return ok(FEED[0].note);
  if (exact('/api/v1/board-notes/bnt_feed_1/comments')) return ok({ items: [feedComment(2, teacher, 'Look at who wants the cheese.'), feedComment(1, STUDENTS[1], 'I thought it was the crow.', { canEdit: true, canDelete: true })], nextCursor: null });
  if (exact('/api/v1/board-notes/bnt_feed_7')) return ok(FEED[6].note);
  if (exact('/api/v1/board-notes/bnt_feed_7/comments')) return ok({ items: [], nextCursor: null });
  if (exact(`/api/v1/lessons/${LESSON}/exercises`)) {
    const expand = (query.get('expand') || '').split(',');
    if (expand.includes('myMarks')) {
      return ok(EX.map(e => {
        const { right, wrong, comments } = tallyOf(answersOf(0, e.id));
        return { ...e, mySubmissionStatus: STATUSES[e.id][0], myRightCount: right, myMarkedCount: right + wrong, myCommentCount: comments };
      }));
    }
    if (!expand.includes('questions')) return ok(EX);
    return ok(EX.map(e => ({
      ...e, questions: QUESTIONS[e.id](),
      mySubmission: learner ? handIn(0, e.id) : e.id === 'ex_mc' ? { id: 'sub_mine', exerciseId: 'ex_mc', user: teacher, status: 'DRAFT', createdAt: T0, updatedAt: T0, submittedAt: null, approvedAt: null, attachments: [], answers: [{ id: 'ans_mine', questionId: 'q_ex_mc_0', questionContent: MC_CONTENT[0], answer: OPTIONS[0][1], teacherComment: null, mark: null, markSource: null, answeredAt: T0, createdAt: T0, updatedAt: T0 }] } : null,
    })));
  }
  if (exact(`/api/v1/lessons/${LESSON}/reviews/me`)) return ok(REVIEW);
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
  if (exact(`/api/v1/courses/${COURSE}/review/lessons`)) return ok({ toReview: 3, lessons: [{ lessonId: LESSON, lessonTitle: 'Reading a story', moduleTitle: MODULE.title, handedIn: 4, toReview: 3, notHandedIn: 1 }] });
  if (exact(`/api/v1/lessons/${LESSON}/review/students`)) return ok({ items: reviewLists()[query.get('list')], nextCursor: null });
  if (exact(`/api/v1/lessons/${LESSON}/review/students/usr_linh`)) return ok(studentReview());
  if (longLesson && exact(`/api/v1/lessons/${LESSON}/review/questions`)) return ok(longReviewQuestions());
  if (longLesson && exact('/api/v1/questions/q_ex_long_14/review/answers')) return ok({ items: longReviewAnswers(), nextCursor: null });
  if (exact(`/api/v1/lessons/${LESSON}/review/questions`)) return ok(reviewQuestions());
  if (exact('/api/v1/questions/q_ex_mc_0/review/answers')) return ok({ items: reviewAnswers(), nextCursor: null });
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
    // user_id keys the client's cache: without it one moment's person could be shown the other's cached course
    const session = () => ({
      access_token: 'pic-access', token_expiry: String(farFuture), refresh_token: 'pic-refresh', refresh_token_expiry: String(farFuture),
      user: JSON.stringify(me()), user_id: me().id, user_name: me().name, user_role: me().role,
    });
    const sessionScript = () => `if (location.origin === ${JSON.stringify(origin)}) { const s = ${JSON.stringify(session())}; for (const k in s) localStorage.setItem(k, s[k]); }`;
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

    // writes <name>-<size>.layout.json and keeps the broken rules
    const measure = async (name, size) => {
      const report = await value(LAYOUT_CENSUS);
      writeFileSync(resolve(OUT, `${name}-${size.name}.layout.json`), JSON.stringify(report, null, 2));
      const excepted = NO_COLUMN.has(name);
      for (const failure of checkLayout(report, { excepted, named: excepted ? undefined : WIDTHS[name] ?? 'wide' })) {
        offLayout.push(failure);
        console.error(`layout: ${name} ${size.name}: ${failure}`);
      }
    };

    for (const size of SIZES) {
      for (const name of ASKED.length ? ASKED : Object.keys(MOMENTS)) {
        const moment = MOMENTS[name];
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: moment.height?.[size.name] ?? size.height, deviceScaleFactor: 1, mobile: size.mobile });
        // makes a phone's `(hover: none)` true
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: size.mobile });
        learner = moment.learner === true;
        noLessons = moment.noLessons === true;
        noModules = moment.noModules === true;
        twoLessons = moment.twoLessons === true;
        longLesson = moment.longLesson === true;
        if (sessionId) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: sessionId });
        sessionId = null;
        if (moment.signedIn === false) {
          await cdp.send('Page.navigate', { url: `${origin}/login` });
          await sleep(500);
          await value('localStorage.clear()');
        } else {
          sessionId = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: sessionScript() })).identifier;
        }
        await cdp.send('Page.navigate', { url: `${origin}${moment.route}` });
        await waitFor(hasText(moment.text), `"${moment.text}" on ${name}`);
        for (const [clickSel, awaited] of moment.steps ?? []) {
          await sleep(300);
          if (clickSel.run) {
            await value(clickSel.run);
          } else {
            await waitFor(`!!document.querySelector(${JSON.stringify(clickSel)})`, clickSel);
            await value(`document.querySelector(${JSON.stringify(clickSel)}).click()`);
          }
          await waitFor(`!!document.querySelector(${JSON.stringify(awaited)})`, awaited);
        }
        // brought to the middle, clear of the sticky header and footer
        if (moment.show) await value(`document.querySelector(${JSON.stringify(moment.show)}).scrollIntoView({ block: 'center' })`);
        await sleep(1000); // fonts, icons and transitions
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const file = resolve(OUT, `${name}-${size.name}.png`);
        writeFileSync(file, Buffer.from(shot.data, 'base64'));
        if (CENSUS) writeFileSync(resolve(OUT, `${name}-${size.name}.json`), JSON.stringify(await value(TYPE_CENSUS), null, 2));
        if (LAYOUT) {
          await measure(name, size);
          if (size.name === 'desktop') {
            for (const { width, height, mobile, name: size } of MEASURED) {
              await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
              await sleep(500);
              await measure(name, { name: size });
            }
          }
        }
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
    if (offLayout.length) throw new Error(`${offLayout.length} layout failure(s)`);
  } finally {
    await stop();
  }
}

main().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
