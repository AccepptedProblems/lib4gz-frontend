import { ExerciseType } from '../models/enums';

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

const NUMBERED = /^\s*(\d+)\s*[.)]\s*/;
const CODE_FENCE = /^\s*```/;
/** `a)` `a.` `A)` `A.`, optionally preceded by `*` marking the correct option. */
const OPTION = /^\s*(\*)?\s*([a-fA-F])\s*[.)]\s*/;

/**
 * Split text into numbered items. A line starting with `1.` or `1)` opens a new item;
 * other lines continue the item above. Lines before the first numbered line and code
 * fences are dropped. Each item is returned trimmed, with its number prefix removed.
 */
export function splitNumbered(text: string): string[] {
  if (!text.trim()) return [];

  const result: string[] = [];
  let current: string[] | null = null;

  for (const line of text.split('\n')) {
    if (CODE_FENCE.test(line)) continue;
    const match = NUMBERED.exec(line);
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
 * numbered line (blank ones at either end left out), then the code fences after it.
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
