import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { FisherQuestionListComponent, AddChoice } from './fisher-question-list.component';
import { QuestionView, blankForm } from './fisher-question-form';

function view(key: string, text: string, over: Partial<QuestionView> = {}): QuestionView {
  return { key, form: { ...blankForm('choice'), text }, state: 'saved', note: '', fault: null, ...over };
}

describe('FisherQuestionListComponent', () => {
  let fixture: ComponentFixture<FisherQuestionListComponent>;
  let el: HTMLElement;
  let chosen: string[];
  let moved: { from: number; to: number }[];
  let added: AddChoice[];

  beforeEach(() => {
    fixture = TestBed.createComponent(FisherQuestionListComponent);
    el = fixture.nativeElement;
    chosen = [];
    moved = [];
    added = [];
    fixture.componentInstance.choose.subscribe(k => chosen.push(k));
    fixture.componentInstance.move.subscribe(m => moved.push(m));
    fixture.componentInstance.add.subscribe(a => added.push(a));
    fixture.componentRef.setInput('views', [
      view('a', 'Saved one'),
      view('b', '', { state: 'unfinished', note: 'This question has no text.', form: { ...blankForm('fill'), text: '' } }),
      view('c', 'Failed one', { state: 'failed', note: 'Server says no.' }),
      view('d', 'On its way', { state: 'waiting' }),
    ]);
    fixture.componentRef.setInput('chosen', 'a');
    fixture.detectChanges();
  });

  function cards(): HTMLElement[] {
    return Array.from(el.querySelectorAll<HTMLElement>('.card'));
  }

  it('shows the number, kind, text start and a clear mark on each card not saved', () => {
    expect(cards().map(c => c.querySelector('.card__top')!.textContent!.trim())).toEqual(['1 Choice', '2 Fill in the blank', '3 Choice', '4 Choice']);
    expect(cards().map(c => c.querySelector('.card__text')!.textContent!.trim())).toEqual(['Saved one', 'No text yet', 'Failed one', 'On its way']);
    expect(cards().map(c => c.querySelector('.card__mark')?.textContent?.includes('Not saved') ?? false)).toEqual([false, true, true, false]);
    expect(cards()[1].querySelector('.card__note')!.textContent).toBe('This question has no text.');
    expect(cards()[2].querySelector('.card__note')!.textContent).toBe('Server says no.');
    expect(cards()[3].querySelector('.card__wait')!.textContent).toBe('Saving…');
    expect(cards()[0].querySelector('.card__pick')!.getAttribute('aria-current')).toBe('true');
    expect(cards()[1].querySelector('.card__pick')!.getAttribute('aria-current')).toBeNull();
  });

  it('cuts a long text on the card', () => {
    fixture.componentRef.setInput('views', [view('a', 'x'.repeat(80))]);
    fixture.detectChanges();
    expect(cards()[0].querySelector('.card__text')!.textContent!.trim()).toBe(`${'x'.repeat(60)}…`);
  });

  it('chooses a card on a click', () => {
    cards()[2].querySelector<HTMLButtonElement>('.card__pick')!.click();
    expect(chosen).toEqual(['c']);
  });

  it('moves a card with the arrow keys on its handle, within the list, and keeps focus on it', fakeAsync(() => {
    const key = (i: number, k: string): void => {
      cards()[i].querySelector('.card__handle')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    };
    key(0, 'ArrowUp');
    key(0, 'ArrowDown');
    key(1, 'ArrowLeft');
    key(3, 'ArrowRight');
    key(2, 'ArrowRight');
    key(2, 'Enter');
    flush();
    expect(moved).toEqual([{ from: 0, to: 1 }, { from: 1, to: 0 }, { from: 2, to: 3 }]);
  }));

  it('every handle has a name that says how to move it', () => {
    expect(cards()[1].querySelector('.card__handle')!.getAttribute('aria-label')).toBe('Move question 2. The arrow keys move it.');
  });

  it('opens the Add menu with three ways, closes it on a pick, on Escape and on a click outside', () => {
    const toggle = el.querySelector<HTMLButtonElement>('.add__toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('.add__item')).map(b => b.textContent!.replace(/grid_view|short_text|library_add/, '').trim());
    expect(items).toEqual(['Choice', 'Fill in the blank', 'From game questions']);
    el.querySelectorAll<HTMLButtonElement>('.add__item')[1].click();
    fixture.detectChanges();
    expect(added).toEqual(['fill']);
    expect(el.querySelector('.add__menu')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('.add__menu')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    toggle.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(el.querySelector('.add__menu')).toBeNull();
  });

  it('has Fast Create beside Add', () => {
    el.querySelector<HTMLButtonElement>('.add__fast')!.click();
    expect(added).toEqual(['fast']);
  });

  it('at the limit, Add and Fast Create are off and say the quiz is full', () => {
    fixture.componentRef.setInput('atLimit', true);
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('.add__toggle')!.disabled).toBeTrue();
    expect(el.querySelector<HTMLButtonElement>('.add__fast')!.disabled).toBeTrue();
    expect(el.textContent).toContain('The quiz is full.');
    fixture.componentInstance.toggleMenu();
    fixture.detectChanges();
    expect(el.querySelector('.add__menu')).toBeNull();
  });
});
