import { FisherQuestion, FisherQuestionDraft, FisherQuestionKind } from '../../../shared/models';
import {
  DEFAULT_SECONDS, MAX_ACCEPTED, MAX_ACCEPTED_LENGTH, MAX_CHOICE_OPTIONS, MAX_OPTION_LENGTH, MAX_SECONDS, MAX_TEXT_LENGTH,
  MIN_CHOICE_OPTIONS, MIN_SECONDS,
} from './fisher-quiz-limits';

/**
 * A question as the editor holds it. Both kinds' answers stay in the form, so switching kind and
 * back restores them; only the chosen kind's are sent. `seconds` stays text until it is checked.
 */
export interface QuestionForm {
  kind: FisherQuestionKind;
  text: string;
  options: string[];
  correctIndex: number | null;
  accepted: string[];
  seconds: string;
}

export type FormField = 'text' | 'seconds' | 'options' | 'accepted';

/** The sentence beside the field that broke a rule: the server's own, with "This question" for the label. */
export interface FormFault {
  field: FormField;
  message: string;
}

/** saved: the server holds it. waiting: complete and on its way. unfinished: a check fails, so it is never sent. failed: the server refused it or did not answer. */
export type QuestionState = 'saved' | 'waiting' | 'unfinished' | 'failed' | 'deleting';

/** One card of the list, as the children draw it. */
export interface QuestionView {
  key: string;
  form: QuestionForm;
  state: QuestionState;
  /** The first fault while unfinished, the server's sentence when failed, else ''. */
  note: string;
  fault: FormFault | null;
}

const LABEL = 'This question';

function grouped(n: number): string {
  return n.toLocaleString('en-US');
}

export function blankForm(kind: FisherQuestionKind = 'choice'): QuestionForm {
  return { kind, text: '', options: Array(MAX_CHOICE_OPTIONS).fill(''), correctIndex: null, accepted: [''], seconds: String(DEFAULT_SECONDS) };
}

export function formOf(q: FisherQuestion): QuestionForm {
  return {
    kind: q.kind,
    text: q.text,
    options: q.kind === 'choice' ? [...q.options] : Array(MAX_CHOICE_OPTIONS).fill(''),
    correctIndex: q.kind === 'choice' ? q.correctIndex : null,
    accepted: q.kind === 'fill' && q.accepted.length > 0 ? [...q.accepted] : [''],
    seconds: String(q.seconds),
  };
}

export function copyForm(f: QuestionForm): QuestionForm {
  return { ...f, options: [...f.options], accepted: [...f.accepted] };
}

/** The first rule the server would refuse the form for, in the server's order, or null. */
export function formFault(f: QuestionForm): FormFault | null {
  const text = f.text.trim();
  if (!text) return { field: 'text', message: `${LABEL} has no text.` };
  if (text.length > MAX_TEXT_LENGTH) return { field: 'text', message: `${LABEL} is longer than ${grouped(MAX_TEXT_LENGTH)} characters.` };
  const seconds = f.seconds.trim();
  const n = /^\d+$/.test(seconds) ? Number(seconds) : NaN;
  if (!(n >= MIN_SECONDS && n <= MAX_SECONDS)) {
    return { field: 'seconds', message: `${LABEL} needs a time from ${MIN_SECONDS} to ${MAX_SECONDS} seconds.` };
  }
  if (f.kind === 'choice') {
    if (f.options.length < MIN_CHOICE_OPTIONS || f.options.length > MAX_CHOICE_OPTIONS) {
      return { field: 'options', message: `${LABEL} needs between ${MIN_CHOICE_OPTIONS} and ${MAX_CHOICE_OPTIONS} options; it has ${f.options.length}.` };
    }
    if (f.options.some(o => !o.trim())) return { field: 'options', message: `${LABEL} has an empty option.` };
    const trimmed = f.options.map(o => o.trim());
    if (trimmed.some(o => o.length > MAX_OPTION_LENGTH)) {
      return { field: 'options', message: `${LABEL} has an option longer than ${grouped(MAX_OPTION_LENGTH)} characters.` };
    }
    if (new Set(trimmed).size < trimmed.length) return { field: 'options', message: `${LABEL} has the same option twice.` };
    if (f.correctIndex === null || f.correctIndex < 0 || f.correctIndex >= f.options.length) {
      return { field: 'options', message: `${LABEL} needs one of its options marked as right.` };
    }
    return null;
  }
  if (f.accepted.length < 1 || f.accepted.length > MAX_ACCEPTED) {
    return { field: 'accepted', message: `${LABEL} needs between 1 and ${MAX_ACCEPTED} accepted answers; it has ${f.accepted.length}.` };
  }
  if (f.accepted.some(a => !a.trim())) return { field: 'accepted', message: `${LABEL} has an empty accepted answer.` };
  if (f.accepted.some(a => a.trim().length > MAX_ACCEPTED_LENGTH)) {
    return { field: 'accepted', message: `${LABEL} has an accepted answer longer than ${grouped(MAX_ACCEPTED_LENGTH)} characters.` };
  }
  return null;
}

/** What goes to the server: only the fields of the form's kind, trimmed. Call after `formFault` found nothing. */
export function draftOf(f: QuestionForm): FisherQuestionDraft {
  const base = { kind: f.kind, text: f.text.trim(), seconds: Number(f.seconds.trim()) };
  return f.kind === 'choice'
    ? { ...base, options: f.options.map(o => o.trim()), correctIndex: f.correctIndex, accepted: [] }
    : { ...base, options: [], correctIndex: null, accepted: f.accepted.map(a => a.trim()) };
}

/** The start of a question's text on one line, for a card or a button's name. */
export function shortText(text: string, max = 40): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max)}…` : one;
}
