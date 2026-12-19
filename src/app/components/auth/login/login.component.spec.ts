import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../services/auth.service';
import { forgetInvite, rememberInvite } from '../../../services/pending-invite';

describe('LoginComponent errors', () => {
  const CONNECTION = 'Could not reach the server. Check your connection and try again.';
  let http: HttpTestingController;
  let login: LoginComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    login = TestBed.createComponent(LoginComponent).componentInstance;
    login.loginForm.setValue({ email: 'a@b.c', password: 'secret' });
  });

  function submitAndFail(init: { status: number; statusText: string }, body: object | null = null): void {
    login.onSubmit();
    http.expectOne(r => r.method === 'POST' && r.url.includes('/login'))
      .flush(body, init);
  }

  it('shows the connection message when the server cannot be reached', () => {
    login.onSubmit();
    http.expectOne(r => r.method === 'POST' && r.url.includes('/login')).error(new ProgressEvent('error'));
    expect(login.errorMessage()).toBe(CONNECTION);
  });

  it('shows the connection message on a 503', () => {
    submitAndFail({ status: 503, statusText: 'Service Unavailable' }, { errors: [{ reason: 'Mail is down' }] });
    expect(login.errorMessage()).toBe(CONNECTION);
  });

  it('shows the server\'s own text on a 401', () => {
    submitAndFail({ status: 401, statusText: 'Unauthorized' }, { errors: [{ reason: 'Wrong password for this account' }] });
    expect(login.errorMessage()).toBe('Wrong password for this account');
  });
});

describe('LoginComponent after sign-in', () => {
  const TOKEN = 'Abc_123-xyzAbc_123-xyzAbc_123-xyzAbc_123-x';
  let login: LoginComponent;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    const auth = {
      login: () => of({}),
      googleSignIn: () => of({ login: {} }),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    login = TestBed.createComponent(LoginComponent).componentInstance;
    login.loginForm.setValue({ email: 'a@b.c', password: 'secret' });
  });

  afterEach(() => forgetInvite());

  it('sends a person with a remembered invite back to it, once', () => {
    rememberInvite(TOKEN);
    login.onSubmit();
    expect(navigate).toHaveBeenCalledWith(['/invite', TOKEN]);
    login.onSubmit();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/']);
  });

  it('does the same after a Google sign-in', () => {
    rememberInvite(TOKEN);
    login.onGoogle('id-token');
    expect(navigate).toHaveBeenCalledWith(['/invite', TOKEN]);
  });

  it('goes home with no remembered invite', () => {
    login.onSubmit();
    expect(navigate).toHaveBeenCalledWith(['/']);
  });
});
