import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { routes as appRoutes } from './app.routes';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have the 'lib4gz-fe' title`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('lib4gz-fe');
  });

  it('should render the router outlet', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  describe('navbar', () => {
    const routes = [{ path: '**', children: [] }];

    async function navbarAfter(url: string): Promise<boolean> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [AppComponent],
        providers: [provideHttpClient(), provideRouter(routes)],
      }).compileComponents();
      const fixture = TestBed.createComponent(AppComponent);
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
      return fixture.componentInstance.showNavbar();
    }

    it('shows on the Games page', async () => {
      expect(await navbarAfter('/course/c1/games')).toBeTrue();
    });

    it('hides on an invite link', async () => {
      expect(await navbarAfter('/invite/abc')).toBeFalse();
    });

    it('hides inside a game', async () => {
      expect(await navbarAfter('/course/c1/games/lightning-kart')).toBeFalse();
    });

    it('hides inside a game with a query string', async () => {
      expect(await navbarAfter('/course/c1/games/lightning-kart?track=test')).toBeFalse();
    });

    it('shows on the old race address, which no longer matches', async () => {
      expect(await navbarAfter('/course/c1/race')).toBeTrue();
    });

    it('hides on a Tangerine Fisher quiz editor, and shows on the quiz list', async () => {
      expect(await navbarAfter('/course/c1/manage/fisher-quizzes/fqz_1')).toBeFalse();
      expect(await navbarAfter('/course/c1/manage/fisher-quizzes')).toBeTrue();
      expect(await navbarAfter('/course/c1/manage/fisher-quizzes?x=1')).toBeTrue();
    });
  });

  describe('the quiz editor route', () => {
    const manage = appRoutes.find(r => r.path === 'course/:id/manage')!;
    const children = manage.children!;

    it('is declared before the layout route, under the manage guards, so it shows with no sidebar', () => {
      const editor = children.findIndex(r => r.path === 'fisher-quizzes/:quizId');
      const layout = children.findIndex(r => r.children?.some(c => c.path === 'fisher-quizzes'));
      expect(editor).toBeGreaterThanOrEqual(0);
      expect(editor).toBeLessThan(layout);
      expect(manage.canActivate!.length).toBe(2);
      expect(children[layout].children!.some(r => r.path === 'fisher-quizzes/:quizId')).toBeFalse();
      expect(children[layout].children!.some(r => r.path === 'fisher-quizzes')).toBeTrue();
    });

    it('asks the editor before leaving', async () => {
      const guard = children.find(r => r.path === 'fisher-quizzes/:quizId')!.canDeactivate![0] as (c: unknown) => Promise<boolean>;
      const canLeave = jasmine.createSpy('canLeave').and.resolveTo(false);
      expect(await guard({ canLeave })).toBeFalse();
      expect(canLeave).toHaveBeenCalled();
    });
  });
});
