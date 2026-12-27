import { C } from './constants';
import { measureAnswer, SERVER } from './engine/wire';

/**
 * The net round's typing bar: the one thing in the game that is not drawn in the canvas. A real text field, so a
 * phone brings up its keyboard and a person can type Vietnamese with their own input method. It makes its own
 * element inside `host` (the game's stage, which is `position: relative`) and takes it out again on `remove()`,
 * with every listener it added. It never touches Angular. It fades in, and out when `remove(true)` asks, by a CSS
 * opacity transition over `C.ui.fadeMs`; a bar fading out is disabled and inert from the first moment.
 *
 * On a phone the keyboard covers part of the screen: the bar follows the visual viewport so it sits just above the
 * keyboard, inside the stage, and the page's scroll is put back when the bar goes. While it is lifted so, it covers the
 * game's question strip, so the bar shows the question itself, whole, scrolling inside the bar if it is long.
 */

export interface AnswerFieldOptions {
  /** Sends the answer; true when it was taken. */
  send(text: string): boolean;
  /** Text to start with: an answer the server refused, to try again. */
  initial?: string;
  /** The question, shown in the bar while a keyboard lifts the bar over the game's strip. */
  question?: string;
}

export interface AnswerField {
  readonly element: HTMLFormElement;
  readonly input: HTMLInputElement;
  readonly sendButton: HTMLButtonElement;
  /** The line under the field: why it cannot be sent, or empty. */
  readonly verdict: HTMLElement;
  /** The question over the field, shown only while the bar is lifted over the strip. */
  readonly question: HTMLElement;
  readonly removed: boolean;
  /**
   * Takes the bar away, once, with its listeners, and puts the page's scroll back. `fading`: its element stays,
   * disabled and inert (it takes no tap, no key and no focus), and fades out until a later `remove()` takes it out of
   * the page; else the element goes at once.
   */
  remove(fading?: boolean): void;
}

/** The class of the bar's element, for specs and for nothing else. */
export const ANSWER_FIELD_CLASS = 'fisher-answer';
const K = C.ui.colors;

let ids = 0;

export function openAnswerField(host: HTMLElement, opts: AnswerFieldOptions): AnswerField {
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const id = `fisher-answer-${++ids}`;
  const scroll = { x: win.scrollX, y: win.scrollY };

  const form = doc.createElement('form');
  form.className = ANSWER_FIELD_CLASS;
  form.noValidate = true;
  form.setAttribute('aria-label', 'Your answer');
  Object.assign(form.style, {
    position: 'absolute', left: '0', right: '0', bottom: '0', zIndex: '5', boxSizing: 'border-box',
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', padding: '8px 12px',
    background: '#f3e6c6', color: K.text, borderTop: `4px solid ${K.text}`, fontFamily: C.ui.read.stack,
    opacity: '0', transition: `opacity ${C.ui.fadeMs}ms ease`,
  } satisfies Partial<CSSStyleDeclaration>);

  const label = doc.createElement('label');
  label.htmlFor = id;
  label.textContent = 'Your answer';
  Object.assign(label.style, { fontSize: '16px', fontWeight: '700', whiteSpace: 'nowrap' });

  const input = doc.createElement('input');
  input.id = id;
  input.type = 'text';
  input.maxLength = SERVER.maxAnswerLength;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('enterkeyhint', 'send');
  input.value = opts.initial ?? '';
  // 16 px at least, or a phone zooms the page in when the field takes focus.
  Object.assign(input.style, {
    flex: '1 1 200px', minWidth: '0', minHeight: '44px', boxSizing: 'border-box', fontSize: '18px', padding: '6px 12px',
    border: `3px solid ${K.text}`, borderRadius: '0', background: K.onDark, color: K.text, fontFamily: 'inherit',
  });

  const button = doc.createElement('button');
  button.type = 'submit';
  button.textContent = 'Send';
  Object.assign(button.style, {
    minHeight: '48px', minWidth: '96px', padding: '0 20px', fontSize: '18px', fontWeight: '700', border: `3px solid ${K.text}`,
    borderRadius: '0', boxShadow: `4px 4px 0 ${K.text}`, background: '#e6a82c', color: K.text, cursor: 'pointer', fontFamily: 'inherit',
  });

  const verdict = doc.createElement('div');
  verdict.setAttribute('aria-live', 'polite');
  Object.assign(verdict.style, { flex: '1 0 100%', fontSize: '15px', fontWeight: '600', color: K.danger, minHeight: '0' });

  // Over the field, whole: never cut, it scrolls within three lines' height. Hidden until a keyboard lifts the bar.
  const question = doc.createElement('div');
  question.textContent = opts.question ?? '';
  Object.assign(question.style, {
    flex: '1 0 100%', order: '-1', display: 'none', maxHeight: '4.2em', overflowY: 'auto', fontSize: '15px', lineHeight: '1.4',
    fontWeight: '600', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap',
  } satisfies Partial<CSSStyleDeclaration>);

  form.append(question, label, input, button, verdict);

  /** What the server will make of the text: blank cannot be sent, too long says so (some letters count double). */
  const check = (): boolean => {
    const m = measureAnswer(input.value);
    const ok = m.kind === 'ok';
    button.disabled = !ok;
    button.style.opacity = ok ? '1' : '0.5';
    button.style.cursor = ok ? 'pointer' : 'default';
    verdict.textContent = m.kind === 'too-long'
      ? `Too long: ${m.length} of ${SERVER.maxAnswerLength} letters (some letters count as two).`
      : '';
    return ok;
  };

  const submit = (e: Event): void => {
    e.preventDefault();
    if (!check()) return;
    if (!opts.send(input.value)) verdict.textContent = 'Your answer could not be sent. Try again.';
  };

  /** Puts the bar just above whatever covers the bottom of the screen (a phone's keyboard), inside the stage. */
  let frame = 0;
  const place = (): void => {
    frame = 0;
    const vv = win.visualViewport;
    if (!vv) return;
    const rect = host.getBoundingClientRect();
    // Layout viewport coordinates: the visible area ends at the visual viewport's offset plus its height.
    const visibleBottom = vv.offsetTop + vv.height;
    const lift = Math.max(0, rect.bottom - visibleBottom);
    question.style.display = lift > 0 && question.textContent !== '' ? 'block' : 'none';
    const most = Math.max(0, rect.height - form.offsetHeight);
    form.style.bottom = `${Math.min(lift, most)}px`;
  };
  const schedule = (): void => {
    if (frame === 0) frame = win.requestAnimationFrame(place);
  };
  /** While the keyboard is up the page may have scrolled the stage's top out of sight: bring it back. */
  const keepStage = (): void => {
    const vv = win.visualViewport;
    if (!vv || doc.activeElement !== input) return;
    const rect = host.getBoundingClientRect();
    if (rect.top < vv.offsetTop - 1) win.scrollBy(0, rect.top - vv.offsetTop);
    schedule();
  };

  form.addEventListener('submit', submit);
  input.addEventListener('input', check);
  input.addEventListener('focus', keepStage);
  win.visualViewport?.addEventListener('resize', keepStage);
  win.visualViewport?.addEventListener('scroll', schedule);
  win.addEventListener('resize', schedule);

  host.appendChild(form);
  check();
  place();
  // laid out at opacity 0 first, so the change to 1 is a transition: the bar fades in, and takes a tap and a key at once
  void form.offsetHeight;
  form.style.opacity = '1';
  // A mouse and a keyboard: ready to type. A touch screen waits for a tap, so no keyboard jumps up uninvited.
  if (win.matchMedia?.('(pointer: fine)').matches) input.focus({ preventScroll: true });

  let removed = false;
  return {
    element: form,
    input,
    sendButton: button,
    verdict,
    question,
    get removed() { return removed; },
    remove(fading = false) {
      if (removed) {
        if (!fading) form.remove();
        return;
      }
      removed = true;
      if (frame !== 0) win.cancelAnimationFrame(frame);
      frame = 0;
      form.removeEventListener('submit', submit);
      input.removeEventListener('input', check);
      input.removeEventListener('focus', keepStage);
      win.visualViewport?.removeEventListener('resize', keepStage);
      win.visualViewport?.removeEventListener('scroll', schedule);
      win.removeEventListener('resize', schedule);
      if (doc.activeElement === input) input.blur();
      input.disabled = true;
      button.disabled = true;
      form.inert = true;
      form.style.opacity = '0';
      if (!fading) form.remove();
      if (win.scrollX !== scroll.x || win.scrollY !== scroll.y) win.scrollTo(scroll.x, scroll.y);
    },
  };
}
