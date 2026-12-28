/**
 * The reader behind Fast Create on the Course Material tab. A paste is an outline: `1. Title` starts a
 * module, `- Title` a lesson in it. `outlinePrompt` in `fast-create-prompts.ts` asks an AI for this format.
 *
 * It also reads what a document or a less obedient AI writes: `Chương 1:`, `Unit 1:` or `I.` with `Bài 1:`,
 * `1.`, `1.1` or a bullet under it; bold, headings and code fences around any of it. Two rules decide:
 * - The kind of heading that comes first is the module's. What is numbered another way under it is a lesson.
 * - A module's lessons are its highest kind of line. Lower or further indented lines are details, not lessons.
 * What fits neither is given back as not read, and never put in a module it may not belong to.
 */

export interface OutlineModule {
  title: string;
  lessons: string[];
}

export interface ParsedOutline {
  modules: OutlineModule[];
  /** Lines that are neither a module nor a lesson, as typed. */
  unread: string[];
}

/** What the server takes in one request. */
export const MAX_TITLE = 500;
export const MAX_MODULES = 100;
export const MAX_LESSONS = 500;

const CODE_FENCE = /^\s*```/;
/** A line drawn between modules: `---`, `***`. */
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;

// Vietnamese words are matched in NFC: see `nfc` in `readLine`.
const PAGE_WORDS = 'module|chương|chuong';
const MODULE_WORDS = `${PAGE_WORDS}|unit|chapter|week|part|section|topic|session|day|phần|phan|tuần|tuan|chủ đề|chu de|buổi|buoi`;
const LESSON_WORDS = 'lesson|lecture|bài học|bai hoc|bài|bai|tiết|tiet';
/** After the number: a sign, or the end of the line. A dot before a digit is a decimal, words alone are a sentence. */
const SIGN = String.raw`(?:\s*(?:[:)\-–—]|\.(?!\d))\s*|\s*$)`;
const RANGE = String.raw`\s*[-–—]\s*\d+(?=\s*[:.)])`;
const worded = (words: string) => new RegExp(String.raw`^(${words})\s*(\d+|[ivx]+(?![a-z]))(${RANGE})?${SIGN}`, 'iu');
const MODULE_WORDED = worded(MODULE_WORDS);
const LESSON_WORDED = worded(LESSON_WORDS);
/** `Module 1: Title` where only `Title` is kept: the page writes "Module 1:" itself. */
const PAGE_NUMBER = new RegExp(String.raw`^(?:${PAGE_WORDS})\s*(?:\d+|[ivx]+(?![a-z]))(?!${RANGE})${SIGN}`, 'iu');

const ROMAN = /^([IVX]+)[.)]\s+(?=\S)/;
/** `1.1 Title`, `1.1. Title`, `1.1: Title`. */
const SUB_NUMBER = /^(\d+)\.(\d+)[.):]?\s+(?=\S)/;
/** `1.` or `1)`. */
const NUMBER = /^(\d+)\s*(?:\)|\.(?!\d))\s*/;
const LETTER = /^[a-z][.)]\s+(?=\S)/;
/** Dashes, dots and squares, those of Word's symbol font, and Word's `o` with a tab. `**` is no bullet. */
const BULLET = /^(?:[-–—•·∙●○◦▪■□‣⁃➢✓\uf0b7\uf0a7\uf0d8\uf0fc]\s*|[*+]\s+|o\t\s*)/;
/** How much further in a line must start to be a level deeper. */
const DEEPER = 2;

/** Lesson lines from the highest kind to the lowest. */
type Kind = 'word' | 'roman' | 'sub' | 'number' | 'letter' | 'bullet';
const RANK: Kind[] = ['word', 'roman', 'sub', 'number', 'letter', 'bullet'];

interface Line {
  /** The line as typed, and its place in the paste. */
  raw: string;
  at: number;
  indent: number;
  /** `module` for `Chương 1:`; `text` for a line with no mark. */
  kind: Kind | 'module' | 'text';
  /** Its own number: 2 for `2.`, `II.`, `Unit 2:` and `2.5`. */
  number: number;
  title: string;
}

/** One line, no spaces around it, and one space where there were several. */
export function cleanTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim();
}

/** Two titles are the same when their keys are: capitals and extra spaces do not count, accents do. */
export function titleKey(title: string): string {
  return cleanTitle(title.normalize('NFC')).toLowerCase();
}

/** The line without the marks of bold and headings. `2**3` is no bold. */
function plain(line: string): string {
  return line
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/^(\s*)#{1,6}\s+/, '$1')
    .replace(/(^|[\s(:])\*\*(?=\S)(.*?\S)\*\*(?=$|[\s):.,;])/g, '$1$2');
}

function numberOf(digits: string): number {
  if (/^\d+$/.test(digits)) return Number(digits);
  const values = [...digits.toUpperCase()].map(c => ({ I: 1, V: 5, X: 10 })[c] ?? 0);
  return values.reduce((sum, v, i) => sum + (v < (values[i + 1] ?? 0) ? -v : v), 0);
}

function readLine(raw: string, at: number): Line {
  const shown = plain(raw);
  const text = shown.trimStart();
  const indent = shown.slice(0, shown.length - text.length).replace(/\t/g, '    ').length;
  const line = (kind: Line['kind'], number: number, title: string): Line => ({ raw: raw.trim(), at, indent, kind, number, title: cleanTitle(title) });
  const after = (mark: string) => text.slice(mark.length);
  let m: RegExpExecArray | null;

  const nfc = text.normalize('NFC');
  if ((m = MODULE_WORDED.exec(nfc))) return line('module', numberOf(m[2]), nfc.replace(PAGE_NUMBER, ''));
  if ((m = LESSON_WORDED.exec(nfc))) return line('word', numberOf(m[2]), nfc);
  if ((m = ROMAN.exec(text))) return line('roman', numberOf(m[1]), after(m[0]));
  if ((m = SUB_NUMBER.exec(text))) return line('sub', Number(m[1]), after(m[0]).replace(/^[-–—:]\s+/, ''));
  if ((m = NUMBER.exec(text))) {
    const title = after(m[0]);
    const own = PAGE_NUMBER.exec(title.normalize('NFC'));
    const rest = own ? title.normalize('NFC').slice(own[0].length) : '';
    return line('number', Number(m[1]), rest || title);
  }
  if ((m = LETTER.exec(text))) return line('letter', 0, after(m[0]));
  if ((m = BULLET.exec(text)) && after(m[0]).trim()) return line('bullet', 0, after(m[0]));
  return line('text', 0, text);
}

export function parseOutline(text: string): ParsedOutline {
  const lines = text.split(/\r\n|\r|\n/)
    .map((raw, at) => ({ raw, at }))
    .filter(({ raw }) => raw.trim() && !CODE_FENCE.test(raw) && !RULE.test(raw))
    .map(({ raw, at }) => readLine(raw, at));
  const top = lines.find(l => l.kind === 'module' || l.kind === 'word' || l.kind === 'roman' || l.kind === 'number')?.kind;

  const unread: Line[] = [];
  const modules: { head: Line; lines: Line[] }[] = [];
  for (const line of lines) {
    const module = modules[modules.length - 1] as { head: Line; lines: Line[] } | undefined;
    const nested = line.kind === 'number' && !!module && line.indent >= module.head.indent + DEEPER;
    if (line.kind === 'module' || (line.kind === top && !nested)) modules.push({ head: line, lines: [] });
    else if (module) module.lines.push(line);
    else unread.push(line);
  }

  const read = modules.map(({ head, lines: inside }) => {
    const { lessons, rest } = lessonsIn(head, inside);
    unread.push(...rest);
    return { title: head.title, lessons };
  });
  return { modules: read, unread: unread.sort((a, b) => a.at - b.at).map(l => l.raw) };
}

/** Which of the lines under a module are its lessons. */
function lessonsIn(head: Line, inside: Line[]): { lessons: string[]; rest: Line[] } {
  // `3.14 is pi` under module 1 counts nothing.
  const marked = inside.filter(l => l.kind !== 'text' && (l.kind !== 'sub' || l.number === head.number));
  const kind = RANK.find(k => marked.some(l => l.kind === k));
  const ofKind = marked.filter(l => l.kind === kind);
  const indent = Math.min(...ofKind.map(l => l.indent));

  const lessons: Line[] = [];
  const rest: Line[] = [];
  let lost = false;
  for (const line of inside) {
    // Bullets have no number to say whose they are. After a heading of its own they are not this module's.
    if (kind === 'bullet' && lessons.length > 0 && line.kind === 'text' && line.indent <= indent && !/[.,;!?]$/.test(line.title)) lost = true;
    if (!lost && ofKind.includes(line) && line.indent < indent + DEEPER) lessons.push(line);
    else rest.push(line);
  }
  return { lessons: withoutOwnNumbers(lessons.map(l => l.title), head.number), rest };
}

/** `- 1.1 A`, `- 1.2 B` in module 1: the page numbers lessons itself. Only when all count so: `1.5 litres` is a title. */
function withoutOwnNumbers(titles: string[], module: number): string[] {
  const own = titles.map(t => SUB_NUMBER.exec(t));
  const counted = own.every((m, i) => m && Number(m[1]) === module && Number(m[2]) === i + 1);
  return counted ? titles.map((t, i) => t.slice(own[i]![0].length)) : titles;
}

/** A module of the course as the preview needs it. */
export interface CurrentModule {
  title: string;
  lessons: { title: string }[];
}

export type TitleProblem = 'missing' | 'long' | null;

export interface PreviewLesson {
  title: string;
  /** `there`: the module already has it. `twice`: the paste itself repeats it. Neither is added. */
  state: 'new' | 'there' | 'twice';
  problem: TitleProblem;
}

export interface PreviewModule {
  title: string;
  /** The number on the page of the module that gets the lessons; null for a new module. */
  into: number | null;
  problem: TitleProblem;
  lessons: PreviewLesson[];
}

export interface OutlinePreview {
  modules: PreviewModule[];
  addedModules: number;
  addedLessons: number;
  /** Why nothing can be added yet, in words for the teacher; empty when it can. */
  blocked: string;
  /** What to send: each module once, each of its lessons once. */
  request: OutlineModule[];
}

/** What adding `parsed` to the course would do. The server decides by the same rules when it saves. */
export function previewOutline(parsed: OutlineModule[], current: CurrentModule[]): OutlinePreview {
  const onPage = new Map<string, { into: number; lessons: Set<string> }>();
  current.forEach((m, i) => {
    const key = titleKey(m.title);
    if (!onPage.has(key)) onPage.set(key, { into: i + 1, lessons: new Set(m.lessons.map(l => titleKey(l.title))) });
  });

  const rows = new Map<string, { row: PreviewModule; seen: Set<string> }>();
  parsed.forEach((m, i) => {
    // Two modules with no title are two mistakes to show, not one module.
    const key = titleKey(m.title) || `\n${i}`;
    const existing = onPage.get(key);
    let entry = rows.get(key);
    if (!entry) {
      entry = { row: { title: m.title, into: existing?.into ?? null, problem: problemOf(m.title), lessons: [] }, seen: new Set() };
      rows.set(key, entry);
    }
    for (const title of m.lessons) {
      const lesson = titleKey(title);
      const state = entry.seen.has(lesson) ? 'twice' : existing?.lessons.has(lesson) ? 'there' : 'new';
      entry.seen.add(lesson);
      entry.row.lessons.push({ title, state, problem: problemOf(title) });
    }
  });

  const modules = [...rows.values()].map(entry => entry.row);
  const request = modules.map(m => ({ title: m.title, lessons: m.lessons.filter(l => l.state !== 'twice').map(l => l.title) }));
  const addedModules = modules.filter(m => m.into === null).length;
  const addedLessons = modules.reduce((sum, m) => sum + m.lessons.filter(l => l.state === 'new').length, 0);
  return { modules, addedModules, addedLessons, request, blocked: blockedBy(modules, request) };
}

function problemOf(title: string): TitleProblem {
  return !title ? 'missing' : title.length > MAX_TITLE ? 'long' : null;
}

function blockedBy(modules: PreviewModule[], request: OutlineModule[]): string {
  const problems = modules.flatMap(m => [m.problem, ...m.lessons.map(l => l.problem)]);
  if (problems.includes('missing')) return 'A module has no title. Write one after its number.';
  if (problems.includes('long')) return `A title is over ${MAX_TITLE} characters. Shorten it to add the outline.`;
  if (request.length > MAX_MODULES) return `One paste holds at most ${MAX_MODULES} modules. This one has ${request.length}.`;
  const lessons = request.reduce((sum, m) => sum + m.lessons.length, 0);
  if (lessons > MAX_LESSONS) return `One paste holds at most ${MAX_LESSONS} lessons. This one has ${lessons}.`;
  return '';
}

/** "3 modules and 14 lessons", "1 lesson"; empty for none of both. */
export function outlineCount(modules: number, lessons: number): string {
  const part = (n: number, word: string) => (n === 0 ? '' : `${n} ${word}${n === 1 ? '' : 's'}`);
  return [part(modules, 'module'), part(lessons, 'lesson')].filter(Boolean).join(' and ');
}
