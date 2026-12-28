import { ExerciseType } from '@shared/models/enums';

/**
 * Parsers behind the two paste boxes: Fast Create (exercise editor) and Fast Fill
 * (exercise attempt). Both split on numbered lines; only Fast Create reads the
 * block after the number for exercise-type-specific content.
 */

export interface ParsedQuestion {
  content: string;
  meta: Record<string, any>;
  /** Human-readable problems the teacher may want to fix. Does not block adding. */
  warnings: string[];
}

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

/** The warning strings a multiple-choice block can carry. */
export const WARN_TOO_MANY_OPTIONS = `Only the first ${MAX_OPTIONS} options are kept`;
export const WARN_TOO_FEW_OPTIONS = `Fewer than ${MIN_OPTIONS} options`;
export const WARN_NO_CORRECT = 'No correct answer marked';

/**
 * What starts a question on the teacher pages: `1.` `1)`, or a word and a number with `:` `.` or `)`
 * after it (`Câu 1:` `Cau 1.` `Question 1)` `Q1.` `Bài 1:` `Bai 1.`, capitals ignored, space before the
 * number optional). `Câu` and `Bài` match in both Unicode forms, precomposed (U+00E2, U+00E0) and
 * decomposed (a + U+0302, a + U+0300). A colon counts only after a word. A dot followed at once by a
 * digit (`3.14`, `1.5`, `Câu 1.5`) is a decimal, not a question number, so that line continues the
 * question above; `)` and `:` have no such rule (`1)2+2=?` and `Câu 1:5+3=?` start a question).
 */
const NUMBERED =
  /^\s*(?:(?:c(?:\u00e2|a\u0302?)u|question|q|b(?:\u00e0|a\u0300?)i)\s*\d+\s*(?:[):]|\.(?!\d))|\d+\s*(?:\)|\.(?!\d)))\s*/iu;
/** What starts an answer on the student's Fast Fill: only `1.` or `1)`. `1.5` is answer 5 to question 1. */
const ANSWER_NUMBERED = /^\s*(\d+)\s*[.)]\s*/;
const CODE_FENCE = /^\s*```/;
/** `a)` `a.` `A)` `A.`, optionally preceded by `*` marking the correct option. */
const OPTION = /^\s*(\*)?\s*([a-fA-F])\s*[.)]\s*/;

/**
 * Split a teacher's paste into questions. A line starting with `1.`, `1)`, `Câu 1:`, `Question 1:`,
 * `Q1.` or `Bài 1:` (capitals ignored) opens a new item; other lines continue the item above. Lines
 * before the first numbered line and code fences are dropped. Each item is returned trimmed, with
 * its number prefix removed.
 */
export function splitNumbered(text: string): string[] {
  return splitBy(NUMBERED, text);
}

/** Split a student's pasted answers: only `1.` or `1)` opens an item. Otherwise as `splitNumbered`. */
export function splitAnswers(text: string): string[] {
  return splitBy(ANSWER_NUMBERED, text);
}

function splitBy(numbered: RegExp, text: string): string[] {
  if (!text.trim()) return [];

  const result: string[] = [];
  let current: string[] | null = null;

  for (const line of text.split('\n')) {
    if (CODE_FENCE.test(line)) continue;
    const match = numbered.exec(line);
    if (match) {
      if (current) flush(current, result);
      current = [line.slice(match[0].length)];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) flush(current, result);
  return result;
}

/**
 * The lines `splitNumbered` does not read, exactly as typed and in order: every line before the first
 * line that starts a question (`1.`, `Câu 1:` and the other forms it reads; blank ones at either end
 * left out), then the code fences after it.
 */
export function unreadLines(text: string): string[] {
  const unread: string[] = [];
  let numbered = false;
  for (const line of text.split('\n')) {
    if (!numbered && NUMBERED.test(line)) numbered = true;
    else if (!numbered || CODE_FENCE.test(line)) unread.push(line);
  }
  while (unread.length > 0 && !unread[0].trim()) unread.shift();
  while (unread.length > 0 && !unread[unread.length - 1].trim()) unread.pop();
  return unread;
}

function flush(lines: string[], into: string[]): void {
  const joined = lines.join('\n').trim();
  if (joined) into.push(joined);
}

/** Parse a Fast Create paste for the given exercise type. */
export function parseFastCreate(type: ExerciseType, text: string): ParsedQuestion[] {
  const blocks = splitNumbered(text);
  return type === ExerciseType.MULTIPLE_CHOICE
    ? blocks.map(parseMultipleChoiceBlock)
    : blocks.map(block => ({ content: block, meta: {}, warnings: [] }));
}

/** True when the line is a lettered option, `a)` to `f)`, marked or not. */
export function isOptionLine(line: string): boolean {
  return OPTION.test(line);
}

/** Reads one numbered block as a multiple-choice question: text, then lettered options. */
export function parseMultipleChoiceBlock(block: string): ParsedQuestion {
  const contentLines: string[] = [];
  const options: { text: string; isCorrect: boolean }[] = [];
  const warnings: string[] = [];

  for (const line of block.split('\n')) {
    const match = OPTION.exec(line);
    if (match && options.length < MAX_OPTIONS) {
      options.push({ text: line.slice(match[0].length).trim(), isCorrect: match[1] === '*' });
    } else if (match) {
      warnings.push(WARN_TOO_MANY_OPTIONS);
    } else if (options.length === 0) {
      contentLines.push(line);
    } else {
      // Text after an option continues that option.
      const last = options[options.length - 1];
      last.text = `${last.text}\n${line}`.trim();
    }
  }

  while (options.length < MIN_OPTIONS) {
    options.push({ text: '', isCorrect: false });
    if (!warnings.includes(WARN_TOO_FEW_OPTIONS)) warnings.push(WARN_TOO_FEW_OPTIONS);
  }
  if (!options.some(o => o.isCorrect)) warnings.push(WARN_NO_CORRECT);

  return {
    content: contentLines.join('\n').trim(),
    meta: { options },
    warnings: Array.from(new Set(warnings)),
  };
}
