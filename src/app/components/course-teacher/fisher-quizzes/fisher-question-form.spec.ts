import { QuestionForm, blankForm, draftOf, formFault } from './fisher-question-form';

function choiceForm(over: Partial<QuestionForm> = {}): QuestionForm {
  return { ...blankForm('choice'), text: 'What?', options: ['a', 'b', 'c', 'd'], correctIndex: 0, ...over };
}

function fillForm(accepted: string[]): QuestionForm {
  return { ...blankForm('fill'), text: 'A ___', accepted };
}

function fault(f: QuestionForm): string | null {
  return formFault(f)?.message ?? null;
}

describe('the question checks', () => {
  it('text: 1,000 taken after trimming, 1,001 and a blank refused', () => {
    expect(fault(choiceForm({ text: `  ${'x'.repeat(1000)}  ` }))).toBeNull();
    expect(fault(choiceForm({ text: 'x'.repeat(1001) }))).toBe('This question is longer than 1,000 characters.');
    expect(fault(choiceForm({ text: '  ' }))).toBe('This question has no text.');
  });

  it('options: 200 taken, 201 refused; blank, the same twice after trimming, not two to four, no mark refused', () => {
    expect(fault(choiceForm({ options: ['x'.repeat(200), 'b', 'c', 'd'] }))).toBeNull();
    expect(fault(choiceForm({ options: ['x'.repeat(201), 'b', 'c', 'd'] }))).toBe('This question has an option longer than 200 characters.');
    expect(fault(choiceForm({ options: ['a', ' ', 'c', 'd'] }))).toBe('This question has an empty option.');
    expect(fault(choiceForm({ options: ['Paris', 'paris', 'c', 'd'] }))).toBeNull();
    expect(fault(choiceForm({ options: ['Paris', ' Paris ', 'c', 'd'] }))).toBe('This question has the same option twice.');
    expect(fault(choiceForm({ options: ['a', 'b', 'c'] }))).toBeNull();
    expect(fault(choiceForm({ options: ['a', 'b'], correctIndex: 1 }))).toBeNull();
    expect(fault(choiceForm({ options: ['a'] }))).toBe('This question needs between 2 and 4 options; it has 1.');
    expect(fault(choiceForm({ options: ['a', 'b', 'c', 'd', 'e'] }))).toBe('This question needs between 2 and 4 options; it has 5.');
    expect(fault(choiceForm({ options: ['a', 'b'], correctIndex: 2 }))).toBe('This question needs one of its options marked as right.');
    expect(fault(choiceForm({ correctIndex: null }))).toBe('This question needs one of its options marked as right.');
    expect(fault(choiceForm({ correctIndex: 3 }))).toBeNull();
  });

  it('time: 5 and 120 taken; 4, 121, a fraction, a blank and a word refused', () => {
    expect(fault(choiceForm({ seconds: '5' }))).toBeNull();
    expect(fault(choiceForm({ seconds: '120' }))).toBeNull();
    for (const bad of ['4', '121', '7.5', '', 'abc']) {
      expect(fault(choiceForm({ seconds: bad }))).withContext(bad).toBe('This question needs a time from 5 to 120 seconds.');
    }
  });

  it('accepted answers: 1 to 10, none blank, 200 characters each', () => {
    expect(fault(fillForm(Array.from({ length: 10 }, (_, i) => `a${i}`)))).toBeNull();
    expect(fault(fillForm(Array.from({ length: 11 }, (_, i) => `a${i}`)))).toBe('This question needs between 1 and 10 accepted answers; it has 11.');
    expect(fault(fillForm([]))).toBe('This question needs between 1 and 10 accepted answers; it has 0.');
    expect(fault(fillForm(['a', ' ']))).toBe('This question has an empty accepted answer.');
    expect(fault(fillForm(['x'.repeat(200)]))).toBeNull();
    expect(fault(fillForm(['x'.repeat(201)]))).toBe('This question has an accepted answer longer than 200 characters.');
  });

  it('sends only the fields of its kind, trimmed', () => {
    const both: QuestionForm = { kind: 'fill', text: ' A ___ ', options: ['w', 'x', 'y', 'z'], correctIndex: 2, accepted: [' p ', 'q'], seconds: ' 30 ' };
    expect(draftOf(both)).toEqual({ kind: 'fill', text: 'A ___', options: [], correctIndex: null, accepted: ['p', 'q'], seconds: 30 });
    expect(draftOf({ ...both, kind: 'choice' })).toEqual({ kind: 'choice', text: 'A ___', options: ['w', 'x', 'y', 'z'], correctIndex: 2, accepted: [], seconds: 30 });
  });
});
