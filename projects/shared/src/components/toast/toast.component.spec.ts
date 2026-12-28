import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ToastComponent, ToastService } from './toast.component';

describe('ToastComponent', () => {
  let fixture: ComponentFixture<ToastComponent>;
  let service: ToastService;

  const toasts = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('.toast'));

  beforeEach(() => {
    fixture = TestBed.createComponent(ToastComponent);
    service = TestBed.inject(ToastService);
    fixture.detectChanges();
  });

  it('keeps an error toast until its Dismiss button is clicked', fakeAsync(() => {
    service.error('Boom');
    tick(10000);
    fixture.detectChanges();
    expect(toasts().length).toBe(1);

    fixture.nativeElement.querySelector('button[aria-label="Dismiss"]').click();
    fixture.detectChanges();
    expect(toasts().length).toBe(0);
  }));

  it('removes a success toast after 4 seconds', fakeAsync(() => {
    service.success('Saved');
    tick(3999);
    fixture.detectChanges();
    expect(toasts().length).toBe(1);

    tick(1);
    fixture.detectChanges();
    expect(toasts().length).toBe(0);
  }));

  it('gives an error role alert, any other variant role status, and the container aria-live', fakeAsync(() => {
    service.error('Boom');
    service.success('Saved');
    tick(4000);
    fixture.detectChanges();

    const [error] = toasts();
    expect(error.getAttribute('role')).toBe('alert');
    service.dismiss(0);
    service.info('Note');
    fixture.detectChanges();
    expect(toasts()[0].getAttribute('role')).toBe('status');
    expect(fixture.nativeElement.querySelector('.toast-container').getAttribute('aria-live')).toBe('polite');
    expect(fixture.nativeElement.querySelectorAll('.material-icons:not([aria-hidden="true"])').length).toBe(0);
    tick(4000);
  }));

  it('runs the action once and dismisses on a click, with the 6 second timer', fakeAsync(() => {
    const run = jasmine.createSpy('run');
    service.success('Rejected', { label: 'Undo', run });
    tick(5999);
    fixture.detectChanges();
    expect(toasts().length).toBe(1);

    fixture.nativeElement.querySelector('.toast__action').click();
    fixture.detectChanges();
    expect(run).toHaveBeenCalledTimes(1);
    expect(toasts().length).toBe(0);
    tick(1);
  }));
});
