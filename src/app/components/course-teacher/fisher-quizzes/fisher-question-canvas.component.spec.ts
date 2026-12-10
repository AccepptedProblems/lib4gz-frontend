import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FisherQuestionCanvasComponent } from './fisher-question-canvas.component';
import { QuestionForm, blankForm } from './fisher-question-form';

describe('FisherQuestionCanvasComponent', () => {
  let fixture: ComponentFixture<FisherQuestionCanvasComponent>;
  let el: HTMLElement;
  let patches: Partial<QuestionForm>[];
  let retried: number;

  function show(form: QuestionForm): void {
    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(FisherQuestionCanvasComponent);
    el = fixture.nativeElement;
    patches = [];
    retried = 0;
    fixture.componentInstance.patch.subscribe(p => patches.push(p));
    fixture.componentInstance.retry.subscribe(() => retried++);
    fixture.componentRef.setInput('number', 3);
    show({ ...blankForm('choice'), text: 'Pick', options: ['a', 'b', 'c', 'd'], correctIndex: 2 });
  });

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('shows the text large with its label, and four answers two by two with the right one marked', () => {
    expect(el.querySelector('label[for="q-text"]')!.textContent).toBe('Question 3');
    expect(el.querySelectorAll('.answers__grid .answer').length).toBe(4);
    expect(el.querySelectorAll('.answer--right').length).toBe(1);
    expect(el.querySelectorAll('.answer')[2].classList).toContain('answer--right');
    expect(el.querySelector<HTMLInputElement>('[aria-label="Answer 3 is right"]')!.checked).toBeTrue();
  });

  it('sends each change up as a patch: text, one answer, the right one', () => {
    type('#q-text', 'Pick one');
    type('[aria-label="Answer 2"]', 'bee');
    el.querySelector<HTMLInputElement>('[aria-label="Answer 4 is right"]')!.click();
    expect(patches).toEqual([{ text: 'Pick one' }, { options: ['a', 'bee', 'c', 'd'] }, { correctIndex: 3 }]);
  });

  it('shows a fault beside its field and ties it to the field', () => {
    fixture.componentRef.setInput('fault', { field: 'text', message: 'This question has no text.' });
    fixture.detectChanges();
    const text = el.querySelector('#q-text')!;
    expect(text.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(text.getAttribute('aria-describedby')!)!.textContent).toBe('This question has no text.');
    fixture.componentRef.setInput('fault', { field: 'options', message: 'This question has an empty option.' });
    fixture.detectChanges();
    expect(el.querySelector('#fault-options')!.textContent).toBe('This question has an empty option.');
    expect(el.querySelector('#fault-text')).toBeNull();
  });

  it('shows a failed save with its sentence and a Retry', () => {
    fixture.componentRef.setInput('error', 'Server says no.');
    fixture.detectChanges();
    expect(el.querySelector('.failed')!.textContent).toContain('Not saved. Server says no.');
    el.querySelector<HTMLButtonElement>('.failed__retry button')!.click();
    expect(retried).toBe(1);
  });

  it('adds an answer up to four and removes one down to two, the mark staying on its answer or leaving with it', () => {
    const four: QuestionForm = { ...blankForm('choice'), text: 'Pick', options: ['a', 'b', 'c', 'd'], correctIndex: 2 };
    const click = (label: string): void => el.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
    expect(el.querySelector('.answers__add')).toBeNull();
    expect(el.querySelectorAll('[aria-label^="Remove answer"]').length).toBe(4);

    click('Remove answer 1');
    expect(patches.pop()).toEqual({ options: ['b', 'c', 'd'], correctIndex: 1 });

    show(four);
    click('Remove answer 3');
    expect(patches.pop()).toEqual({ options: ['a', 'b', 'd'], correctIndex: null });

    click('Remove answer 4');
    expect(patches.pop()).toEqual({ options: ['a', 'b', 'c'], correctIndex: 2 });

    show({ ...four, options: ['a', 'b', 'c'], correctIndex: 0 });
    const add = el.querySelector<HTMLButtonElement>('.answers__add')!;
    expect(add.textContent).toContain('Add answer');
    add.click();
    expect(patches.pop()).toEqual({ options: ['a', 'b', 'c', ''] });
    expect(el.querySelectorAll('.answers__grid .answer').length).toBe(3);

    show({ ...four, options: ['a', 'b'], correctIndex: 0 });
    expect(el.querySelector('[aria-label^="Remove answer"]')).toBeNull();
    expect(el.querySelector('.answers__add')).not.toBeNull();
  });

  it('a fill question shows the hint and its accepted answers, one to ten', () => {
    show({ ...blankForm('fill'), text: 'A ___', accepted: ['x'] });
    expect(el.querySelector('#fill-hint')!.textContent).toBe('Mark the blank with ___');
    expect(el.querySelector('.answers__grid')).toBeNull();
    expect(el.querySelector('[aria-label="Remove accepted answer 1"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('.accepted__add')!.click();
    expect(patches.pop()).toEqual({ accepted: ['x', ''] });
    show({ ...blankForm('fill'), text: 'A ___', accepted: ['x', 'y'] });
    el.querySelector<HTMLButtonElement>('[aria-label="Remove accepted answer 1"]')!.click();
    expect(patches.pop()).toEqual({ accepted: ['y'] });
    type('[aria-label="Accepted answer 2"]', 'why');
    expect(patches.pop()).toEqual({ accepted: ['x', 'why'] });
    show({ ...blankForm('fill'), text: 'A ___', accepted: Array.from({ length: 10 }, (_, i) => `a${i}`) });
    expect(el.querySelector('.accepted__add')).toBeNull();
  });
});
