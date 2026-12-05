import { openAnswerField } from './answer-field';

/**
 * The typing bar under a phone's keyboard, on a simulated visual viewport: lifted over the game's question strip, it
 * shows the question itself, whole, scrolling inside the bar when long; with no keyboard it does not.
 */
describe('tangerine fisher answer field', () => {
  const real = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  let viewport: EventTarget & { offsetTop: number; offsetLeft: number; height: number; width: number; scale: number };
  let host: HTMLDivElement;

  beforeEach(() => {
    viewport = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, height: 400, width: 800, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport });
    host = document.createElement('div');
    host.style.position = 'relative';
    host.style.height = '400px';
    host.style.width = '800px';
    document.body.appendChild(host);
    // The stage fills the visible area: 400 high from the top of the layout viewport.
    spyOn(host, 'getBoundingClientRect').and.returnValue({ top: 0, bottom: 400, height: 400, left: 0, right: 800, width: 800, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
  });

  afterEach(() => {
    host.remove();
    if (real) Object.defineProperty(window, 'visualViewport', real);
    else delete (window as { visualViewport?: unknown }).visualViewport;
  });

  const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()));

  it('shows the whole question in the bar while a keyboard covers the strip, by textContent, scrolling when long', async () => {
    expect(window.visualViewport).toBe(viewport as unknown as VisualViewport);
    const text = `<b>Which</b> river ${'runs through the delta and past the old town '.repeat(12)}?`;
    const f = openAnswerField(host, { send: () => true, question: text });
    expect(f.question.textContent).toBe(text);
    expect(f.question.querySelector('b')).toBeNull();
    expect(f.question.style.display).toBe('none');
    expect(f.element.style.bottom).toBe('0px');

    // the keyboard comes up and hides the stage's lower 200 units
    viewport.height = 200;
    viewport.dispatchEvent(new Event('scroll'));
    await frame();
    expect(f.question.style.display).toBe('block');
    expect(f.element.style.bottom).toBe('200px');
    expect(f.question.scrollHeight).toBeGreaterThan(f.question.clientHeight);
    expect(getComputedStyle(f.question).overflowY).toBe('auto');
    expect(f.element.getBoundingClientRect().height).toBeLessThan(200);

    // and goes down again
    viewport.height = 400;
    viewport.dispatchEvent(new Event('scroll'));
    await frame();
    expect(f.question.style.display).toBe('none');
    expect(f.element.style.bottom).toBe('0px');
    f.remove();
  });

  it('shows no question line when it has none, keyboard or not', async () => {
    const f = openAnswerField(host, { send: () => true });
    viewport.height = 200;
    viewport.dispatchEvent(new Event('scroll'));
    await frame();
    expect(f.question.style.display).toBe('none');
    f.remove();
  });
});
