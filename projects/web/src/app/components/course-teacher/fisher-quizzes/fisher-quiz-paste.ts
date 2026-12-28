import { isOptionLine, parseMultipleChoiceBlock, splitNumbered, unreadLines, WARN_TOO_FEW_OPTIONS } from '../../../shared/utils/fast-create';
import { QuestionForm, blankForm, formFault } from './fisher-question-form';
import { MAX_CHOICE_OPTIONS, MAX_QUESTIONS, MIN_CHOICE_OPTIONS } from './fisher-quiz-limits';

/** What a Fast Create paste gives: the questions to add, in paste order, and what stays in the box. */
export interface QuizPaste {
  added: QuestionForm[];
  /**
   * What stays in the box: the lines not read (before the first number, and code fences) exactly as
   * typed, then the refused and left-over questions, renumbered from 1.
   */
  kept: string;
  warnings: string[];
  /** How many numbered questions the paste held; 0 when no line starts with a number. */
  read: number;
}

const BLANK = '___';

/**
 * Reads a Fast Create paste for a Tangerine Fisher quiz. Each numbered block is one question: a
 * block with lettered options is a choice question (two to four options, one marked `*`); a block without
 * them is a fill question (a `___` blank, then a line starting with `=` listing its accepted
 * answers split by `|`). A block's first line is its text, even when it reads like an option; only a
 * block whose first line is option a with option b next is refused as having no question text.
 * A question the page would refuse stays in the box with a warning naming its new number. Only
 * `placesLeft` questions are added; the rest stay too. A line that is not read stays at the top of the
 * box, as typed: after an Add, every non-blank line of the paste is in a question added or in the box.
 */
export function readQuizPaste(text: string, placesLeft: number): QuizPaste {
  const added: QuestionForm[] = [];
  const kept: string[] = [];
  const warnings: string[] = [];
  let cut = 0;
  let over = 0;
  const keep = (block: string, why: string | null): void => {
    kept.push(`${kept.length + 1}. ${block}`);
    if (why) warnings.push(`Question ${kept.length} in the box: ${why}`);
  };

  const blocks = splitNumbered(text);
  for (const block of blocks) {
    const [first, ...rest] = block.split('\n');
    const read = rest.some(isOptionLine) ? readChoice(first, rest) : readFill(first, rest);
    if (typeof read === 'string') {
      keep(block, read);
      continue;
    }
    if (added.length >= placesLeft) {
      over++;
      keep(block, null);
      continue;
    }
    if (read.cut) cut++;
    added.push(read.form);
  }

  if (cut > 0) {
    warnings.push(`${cut === 1 ? '1 question had' : `${cut} questions had`} more than ${MAX_CHOICE_OPTIONS} options; only the first ${MAX_CHOICE_OPTIONS} are kept.`);
  }
  if (over > 0) {
    const left = placesLeft === 1 ? '1 place' : `${placesLeft} places`;
    warnings.push(`A quiz holds ${MAX_QUESTIONS} questions and this one had ${left} left, so ${over === 1 ? '1 question stays' : `${over} questions stay`} in the box.`);
  }
  const unread = unreadLines(text);
  // With no numbered line at all, the page says how to number instead.
  if (blocks.length > 0 && unread.some(l => l.trim() !== '' && !l.trim().startsWith('```'))) {
    warnings.push('The text before the first number was not read; it stays at the top of the box. '
      + 'To add a question, start it with its number: 1. then its text.');
  }
  if (blocks.length > 0 && unread.some(l => l.trim().startsWith('```'))) {
    warnings.push('Lines starting with ``` were not read; they stay at the top of the box. Delete them when they are not needed.');
  }
  const box = unread.length > 0 ? [unread.join('\n'), ...kept] : kept;
  return { added, kept: box.join('\n\n'), warnings, read: blocks.length };
}

/** The letter of a lettered option line, in lower case, or undefined when the line is not one. */
function optionLetter(line: string): string | undefined {
  return isOptionLine(line) ? line.match(/^\s*\*?\s*([a-fA-F])/)?.[1].toLowerCase() : undefined;
}

/** A form, or why the block is refused. */
function readChoice(first: string, rest: string[]): { form: QuestionForm; cut: boolean } | string {
  // A block whose first line is option a and whose next option is b has no question text: its options only.
  if (optionLetter(first) === 'a' && optionLetter(rest.find(isOptionLine)!) === 'b') return 'It has no question text before its options.';
  const parsed = parseMultipleChoiceBlock(rest.join('\n'));
  const pasted: { text: string; isCorrect: boolean }[] = parsed.meta['options'];
  // The parser pads a block with fewer than two options with empty ones.
  const options = parsed.warnings.includes(WARN_TOO_FEW_OPTIONS) ? pasted.filter(o => o.text.trim()) : pasted;
  const text = [first, parsed.content].join('\n').trim();
  const form: QuestionForm = { ...blankForm('choice'), text };
  const marks = options.filter(o => o.isCorrect).length;
  const right = options.findIndex(o => o.isCorrect);
  if (!text) return formFault(form)!.message;
  if (marks === 0) return 'It has no right answer marked with *.';
  if (marks > 1) return 'It has more than one answer marked with *. Mark one.';
  if (right >= MAX_CHOICE_OPTIONS) return `It marks an option after the fourth as right. Move the right answer into the first ${MAX_CHOICE_OPTIONS}.`;
  if (options.length < MIN_CHOICE_OPTIONS) {
    return `It has ${options.length} ${options.length === 1 ? 'option' : 'options'}. A choice question needs between ${MIN_CHOICE_OPTIONS} and ${MAX_CHOICE_OPTIONS}.`;
  }
  form.options = options.slice(0, MAX_CHOICE_OPTIONS).map(o => o.text);
  form.correctIndex = right;
  const fault = formFault(form);
  if (fault) return fault.message;
  return { form, cut: options.length > MAX_CHOICE_OPTIONS };
}

function readFill(first: string, rest: string[]): { form: QuestionForm; cut: boolean } | string {
  const answerLines = rest.filter(l => l.trim().startsWith('='));
  const text = [first, ...rest.filter(l => !l.trim().startsWith('='))].join('\n').trim();
  const accepted = answerLines.flatMap(l => l.trim().slice(1).split('|')).map(a => a.trim()).filter(a => a);
  const form: QuestionForm = { ...blankForm('fill'), text, accepted };
  if (!text) return formFault(form)!.message;
  if (!text.includes(BLANK)) return 'It has no ___ for the blank, and no lettered options for a choice question.';
  if (answerLines.length === 0) return 'It has no line starting with = for its accepted answers.';
  if (accepted.length === 0) return 'It lists no accepted answer after the =.';
  const fault = formFault(form);
  if (fault) return fault.message;
  return { form, cut: false };
}
