import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { InviteComponent } from './invite.component';
import { AuthService } from '../../../services/auth.service';
import { InviteService } from '../../../services';
import { InviteStanding } from '../../../shared/models';

describe('InviteComponent', () => {
  const TOKEN = 'Abc_123-xyzAbc_123-xyzAbc_123-xyzAbc_123-x';
  const DEAD = 'This invite link is no longer valid. Ask your teacher for a new one.';
  const REFUSED = 'You cannot join this course with a link. Ask your teacher to let you in.';
  const PREVIEW = { courseTitle: 'Biology 101', teacherName: 'Ms Rivera' };

  let navigate: jasmine.Spy;
  let invites: { preview: jasmine.Spy; standing: jasmine.Spy; accept: jasmine.Spy };

  function setup(opts: {
    signedIn: boolean;
    standing?: InviteStanding;
    preview?: Observable<unknown>;
    accept?: Observable<unknown>;
  }) {
    invites = {
      preview: jasmine.createSpy('preview').and.returnValue(opts.preview ?? of(PREVIEW)),
      standing: jasmine.createSpy('standing').and.returnValue(of({
        standing: opts.standing ?? 'NEW',
        courseId: opts.standing === 'ACTIVE' ? 'crs_1' : null,
      })),
      accept: jasmine.createSpy('accept').and.returnValue(opts.accept ?? of({ courseId: 'crs_1' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: () => opts.signedIn } },
        { provide: InviteService, useValue: invites },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['token', TOKEN]]) } } },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(InviteComponent);
    fixture.detectChanges();
    return fixture;
  }

  const text = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).textContent ?? '';
  const button = (f: { nativeElement: unknown }) =>
    (f.nativeElement as HTMLElement).querySelector('lib-button button') as HTMLButtonElement | null;
  const notFound = () => throwError(() => new HttpErrorResponse({
    status: 404, error: { errors: [{ reason: DEAD }] },
  }));

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('signed out: shows title, teacher and a sign-in button that goes to /login, and remembers the invite', () => {
    const f = setup({ signedIn: false });
    expect(text(f)).toContain('Biology 101');
    expect(text(f)).toContain('Ms Rivera');
    expect(text(f)).toContain('You are invited to join');
    expect(invites.standing).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('pending_invite')).toBe(TOKEN);
    expect(button(f)!.textContent).toContain('Sign in to join class');
    button(f)!.click();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/login']);
  });

  it('signed in and new: Join accepts, then opens the course', () => {
    const f = setup({ signedIn: true, standing: 'NEW' });
    expect(button(f)!.textContent).toContain('Join');
    expect(text(f)).toContain('You are invited to join');
    button(f)!.click();
    expect(invites.accept).toHaveBeenCalledWith(TOKEN);
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/course', 'crs_1']);
  });

  it('signed in with a waiting request: also Join', () => {
    const f = setup({ signedIn: true, standing: 'PENDING' });
    expect(button(f)!.textContent).toContain('Join');
  });

  it('signed in and already a member: Open course goes to the course without accepting', () => {
    const f = setup({ signedIn: true, standing: 'ACTIVE' });
    expect(button(f)!.textContent).toContain('Open course');
    expect(text(f)).not.toContain('You are invited to join');
    button(f)!.click();
    expect(invites.accept).not.toHaveBeenCalled();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/course', 'crs_1']);
  });

  for (const standing of ['REJECTED', 'INACTIVE'] as const) {
    it(`signed in and ${standing}: title, the refusal sentence, no button`, () => {
      const f = setup({ signedIn: true, standing });
      expect(text(f)).toContain('Biology 101');
      expect(text(f)).toContain(REFUSED);
      expect(text(f)).not.toContain('You are invited to join');
      expect(text(f)).not.toContain('Taught by');
      expect(button(f)).toBeNull();
    });
  }

  it('standing failing with 404 after the preview: dead-link message, invite forgotten', () => {
    const f = setup({ signedIn: true });
    invites.standing.and.returnValue(notFound());
    sessionStorage.setItem('pending_invite', TOKEN);
    f.componentInstance.load();
    f.detectChanges();
    expect(text(f)).toContain(DEAD);
    expect(sessionStorage.getItem('pending_invite')).toBeNull();
  });

  it('standing failing with a network error: Retry shown, invite still remembered', () => {
    const f = setup({ signedIn: true });
    invites.standing.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    sessionStorage.setItem('pending_invite', TOKEN);
    f.componentInstance.load();
    f.detectChanges();
    expect(button(f)!.textContent).toContain('Retry');
    expect(sessionStorage.getItem('pending_invite')).toBe(TOKEN);
  });

  it('forgets the invite once standing has answered', () => {
    setup({ signedIn: true, standing: 'NEW' });
    expect(sessionStorage.getItem('pending_invite')).toBeNull();
  });

  it('a dead link shows the one message, forgets the invite and offers the dashboard', () => {
    const f = setup({ signedIn: false, preview: notFound() });
    expect(text(f)).toContain(DEAD);
    expect(text(f)).not.toContain('Biology');
    expect(sessionStorage.getItem('pending_invite')).toBeNull();
    button(f)!.click();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/']);
  });

  it('another failure offers a retry that asks again', () => {
    const f = setup({ signedIn: false, preview: throwError(() => new HttpErrorResponse({ status: 500 })) });
    expect(button(f)!.textContent).toContain('Retry');
    button(f)!.click();
    expect(invites.preview).toHaveBeenCalledTimes(2);
  });

  it('a second press on Join while accept is in flight does nothing', () => {
    const inFlight = new Subject<{ courseId: string }>();
    const f = setup({ signedIn: true, standing: 'NEW', accept: inFlight });
    const c = f.componentInstance;
    c.join();
    c.join();
    expect(invites.accept).toHaveBeenCalledTimes(1);
    inFlight.next({ courseId: 'crs_1' });
    expect(navigate).toHaveBeenCalled();
  });

  it('a refused accept shows the server text', () => {
    const f = setup({
      signedIn: true, standing: 'NEW',
      accept: throwError(() => new HttpErrorResponse({ status: 403, error: { errors: [{ reason: REFUSED }] } })),
    });
    button(f)!.click();
    f.detectChanges();
    expect(text(f)).toContain(REFUSED);
  });
});
