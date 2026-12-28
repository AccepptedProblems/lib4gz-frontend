import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FisherQuestionSettingsComponent } from './fisher-question-settings.component';
import { QuestionForm, blankForm } from './fisher-question-form';

describe('FisherQuestionSettingsComponent', () => {
  let fixture: ComponentFixture<FisherQuestionSettingsComponent>;
  let el: HTMLElement;
  let patches: Partial<QuestionForm>[];
  let events: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(FisherQuestionSettingsComponent);
    el = fixture.nativeElement;
    patches = [];
    events = [];
    fixture.componentInstance.patch.subscribe(p => patches.push(p));
    fixture.componentInstance.duplicate.subscribe(() => events.push('duplicate'));
    fixture.componentInstance.remove.subscribe(() => events.push('remove'));
    fixture.componentRef.setInput('form', { ...blankForm('choice'), seconds: '30' });
    fixture.detectChanges();
  });

  function button(label: string): HTMLButtonElement {
    return Array.from(el.querySelectorAll('button')).find(b => b.textContent!.replace('delete_outline', '').trim() === label)!;
  }

  it('switches the kind, and sends nothing when the kind is already the one shown', () => {
    const radios = el.querySelectorAll<HTMLInputElement>('input[name="question-kind"]');
    expect(radios[0].checked).toBeTrue();
    radios[1].click();
    radios[0].dispatchEvent(new Event('change'));
    expect(patches).toEqual([{ kind: 'fill' }]);
  });

  it('marks the quick pick of the current time and sets another; the box takes any value', () => {
    expect(button('30 s').getAttribute('aria-pressed')).toBe('true');
    expect(button('20 s').getAttribute('aria-pressed')).toBe('false');
    button('10 s').click();
    const box = el.querySelector<HTMLInputElement>('#q-seconds')!;
    expect(box.value).toBe('30');
    expect(el.querySelector('label[for="q-seconds"]')!.textContent).toContain('5 to 120');
    box.value = '45';
    box.dispatchEvent(new Event('input'));
    expect(patches).toEqual([{ seconds: '10' }, { seconds: '45' }]);
  });

  it('shows a time fault beside the box', () => {
    fixture.componentRef.setInput('fault', { field: 'seconds', message: 'This question needs a time from 5 to 120 seconds.' });
    fixture.detectChanges();
    expect(el.querySelector('#fault-seconds')!.textContent).toBe('This question needs a time from 5 to 120 seconds.');
    expect(el.querySelector('#q-seconds')!.getAttribute('aria-invalid')).toBe('true');
    fixture.componentRef.setInput('fault', { field: 'text', message: 'This question has no text.' });
    fixture.detectChanges();
    expect(el.querySelector('#fault-seconds')).toBeNull();
  });

  it('Duplicate and Delete send their events; Duplicate is off at the limit', () => {
    button('Duplicate').click();
    button('Delete').click();
    expect(events).toEqual(['duplicate', 'remove']);
    fixture.componentRef.setInput('atLimit', true);
    fixture.detectChanges();
    expect(button('Duplicate').disabled).toBeTrue();
  });
});
