import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { errorInterceptor } from '@shared/auth/error.interceptor';
import { jwtInterceptor } from '@shared/auth/jwt.interceptor';
import { SERVER_ERROR, UNAUTHORIZED, clearSessionKeys, renewedSession, storeSession } from '@shared/auth/session.spec-helpers';
import { UserRole } from '@shared/models';
import { routes } from './app.routes';

const HOUR = 3_600_000;

describe('admin app', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    clearSessionKeys();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    clearSessionKeys();
  });

  const url = () => TestBed.inject(Router).url;
  const page = () => harness.routeNativeElement!;
  const userWith = (role: UserRole) => ({ ...renewedSession().user, role });

  /** Screens load lazily, so the specs wait for what they need, not for a number of ticks. */
  async function until<T>(what: string, look: () => T | undefined | false): Promise<T> {
    for (const end = Date.now() + 2000; Date.now() < end; await new Promise(done => setTimeout(done, 5))) {
      harness.detectChanges();
      const found = look();
      if (found) return found;
    }
    throw new Error(`waited for ${what}`);
  }
  const request = (path: string) => until(path, () => http.match(req => req.url.endsWith(path))[0]);
  const text = (words: string) => until(words, () => page()?.textContent?.includes(words));

  async function signIn(role: UserRole): Promise<void> {
    await harness.navigateByUrl('/login');
    for (const box of Array.from(page().querySelectorAll('input'))) {
      box.value = 'alice';
      box.dispatchEvent(new Event('input'));
    }
    harness.detectChanges();
    page().querySelector('form')!.dispatchEvent(new Event('submit'));
    (await request('/v1/auth/login')).flush({ ...renewedSession(), user: userWith(role) });
    (await request('/v1/users/me')).flush(userWith(role));
  }

  it('sends a person with no session to sign in, asking the server nothing', async () => {
    await harness.navigateByUrl('/');
    expect(url()).toBe('/login');
  });

  it('lets an admin sign in and out', async () => {
    await signIn(UserRole.ADMIN);
    await text('Nothing here yet');
    expect(url()).toBe('/');
    expect(page().textContent).toContain('Alice');

    page().querySelector<HTMLElement>('lib-button button')!.click();
    (await request('/v1/auth/logout')).flush(null);
    await text('Sign in with an admin account');
    expect(url()).toBe('/login');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  for (const role of [UserRole.TEACHER, UserRole.USER]) {
    it(`signs a ${role} out again and says why`, async () => {
      await signIn(role);
      (await request('/v1/auth/logout')).flush(null);
      await text('This account is not an admin.');
      expect(url()).toBe('/login');
      expect(localStorage.getItem('access_token')).toBeNull();
      expect(page().querySelector('button')!.disabled).toBeFalse();
    });
  }

  it('does not trust the role the browser holds', async () => {
    storeSession(HOUR);
    localStorage.setItem('user', JSON.stringify(userWith(UserRole.ADMIN)));
    const arrived = harness.navigateByUrl('/');
    (await request('/v1/users/me')).flush(userWith(UserRole.TEACHER));
    await arrived;
    (await request('/v1/auth/logout')).flush(null);
    expect(url()).toBe('/login');
  });

  it('renews an expired session before asking for the role', async () => {
    storeSession(-1);
    const arrived = harness.navigateByUrl('/');
    (await request('/v1/auth/refresh-token')).flush(renewedSession());
    const me = await request('/v1/users/me');
    expect(me.request.headers.get('access_token')).toBe('new-jwt');
    me.flush(userWith(UserRole.ADMIN));
    await arrived;
    expect(url()).toBe('/');
  });

  it('asks for a new sign-in when the session cannot be renewed', async () => {
    storeSession(-1);
    const arrived = harness.navigateByUrl('/');
    (await request('/v1/auth/refresh-token')).flush(null, UNAUTHORIZED);
    await arrived;
    await text('Sign in with an admin account');
    expect(url()).toBe('/login');
  });

  it('stays closed but keeps the session when the server cannot answer', async () => {
    storeSession(HOUR);
    const arrived = harness.navigateByUrl('/');
    (await request('/v1/users/me')).flush(null, SERVER_ERROR);
    await arrived;
    harness.detectChanges();
    expect(url()).toBe('/login');
    expect(page().querySelector('[role=alert]')?.textContent).toContain('Could not check your account');
    expect(localStorage.getItem('access_token')).toBe('old-jwt');
  });

  it('shows Page not found for an unknown address', async () => {
    await harness.navigateByUrl('/nowhere');
    expect(page().textContent).toContain('Page not found');
  });
});
