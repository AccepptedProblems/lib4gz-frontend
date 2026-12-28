import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NotFoundComponent } from './not-found.component';

describe('NotFoundComponent', () => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('says the page was not found', () => {
    const el = setup().nativeElement as HTMLElement;
    expect(el.textContent).toContain('Page not found');
  });

  it('Back to dashboard navigates to /', () => {
    const fixture = setup();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const btn = (fixture.nativeElement as HTMLElement).querySelector('lib-button button') as HTMLButtonElement;
    expect(btn.textContent).toContain('Back to dashboard');
    btn.click();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/']);
  });
});
