import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FisherFastCreateComponent } from './fisher-fast-create.component';
import { ToastService } from '../../../shared/components';

describe('FisherFastCreateComponent', () => {
  let fixture: ComponentFixture<FisherFastCreateComponent>;
  let el: HTMLElement;
  let texts: string[];
  let adds: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(FisherFastCreateComponent);
    el = fixture.nativeElement;
    texts = [];
    adds = 0;
    fixture.componentInstance.textChange.subscribe(t => texts.push(t));
    fixture.componentInstance.add.subscribe(() => adds++);
    fixture.componentRef.setInput('placesLeft', 50);
    fixture.detectChanges();
  });

  function addButton(): HTMLButtonElement {
    return Array.from(el.querySelectorAll('button')).find(b => b.textContent!.trim().startsWith('Add'))!;
  }

  it('shows the format as a placeholder and a hint, and sends what is typed up', () => {
    const box = el.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(box.placeholder).toContain('*b) Paris');
    expect(box.placeholder).toContain('= Hà Nội | Ha Noi');
    expect(box.getAttribute('aria-label')).toBe('Paste a numbered question list');
    expect(el.querySelector('.fast__hint')!.textContent).toContain('a line starting with =');
    expect(el.querySelector('.fast__hint')!.textContent).toContain('two to four options a) to d)');
    box.value = '1. A ___\n= a';
    box.dispatchEvent(new Event('input'));
    expect(texts).toEqual(['1. A ___\n= a']);
  });

  it('says on the Add button how many it will add, and is off with nothing to read', () => {
    expect(addButton().disabled).toBeTrue();
    fixture.componentRef.setInput('text', '1. A ___\n= a');
    fixture.detectChanges();
    expect(addButton().textContent!.trim()).toBe('Add 1 question');
    fixture.componentRef.setInput('text', '1. A ___\n= a\n\n2. B ___\n= b\n\n3. no blank\n= c');
    fixture.detectChanges();
    expect(addButton().textContent!.trim()).toBe('Add 2 questions');
    fixture.componentRef.setInput('placesLeft', 1);
    fixture.detectChanges();
    expect(addButton().textContent!.trim()).toBe('Add 1 question');
    addButton().click();
    expect(adds).toBe(1);
  });

  it('shows the warnings and the status in a polite live region', () => {
    fixture.componentRef.setInput('warnings', ['One.', 'Two.']);
    fixture.componentRef.setInput('status', 'Added 2 questions.');
    fixture.detectChanges();
    const live = el.querySelector('[aria-live="polite"]')!;
    expect(live.querySelector('.fast__status')!.textContent).toBe('Added 2 questions.');
    expect(Array.from(live.querySelectorAll('.fast__warning')).map(w => w.textContent)).toEqual(['One.', 'Two.']);
  });

  it('says so when the clipboard is blocked', fakeAsync(() => {
    const error = spyOn(TestBed.inject(ToastService), 'error');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true });
    Array.from(el.querySelectorAll('button')).find(b => b.textContent!.includes('Copy AI prompt'))!.click();
    delete (navigator as unknown as Record<string, unknown>)['clipboard'];
    flushMicrotasks();
    expect(error).toHaveBeenCalledWith('Could not copy. Your browser blocked clipboard access.');
  }));
});
