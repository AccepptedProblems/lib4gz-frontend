import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { By, Title } from '@angular/platform-browser';
import { Router, provideRouter, withRouterConfig } from '@angular/router';
import { AppComponent } from './app.component';
import { routerOptions } from '@shared/router-options';
import { routes } from './app.routes';
import { CourseResponse } from './shared/models';
import { LoginComponent } from './components/auth/login/login.component';
import { InviteComponent } from './components/auth/invite/invite.component';
import { RegisterComponent } from './components/auth/register/register.component';
import { CourseHomeComponent } from './components/course/course-home/course-home.component';
import { CourseLayoutComponent } from './components/course/course-layout/course-layout.component';
import { CourseMaterialComponent } from './components/course-teacher/course-material/course-material.component';
import { ExerciseEditorComponent } from './components/course-teacher/exercise-editor/exercise-editor.component';
import { FisherQuizEditorComponent } from './components/course-teacher/fisher-quizzes/fisher-quiz-editor.component';
import { ManageLayoutComponent } from './components/course-teacher/manage-layout/manage-layout.component';
import { UserDashboardComponent } from './components/home/user-dashboard/user-dashboard.component';
import { BareLayoutComponent } from './components/layout/bare-layout/bare-layout.component';
import { NotFoundComponent } from './components/not-found/not-found.component';
import { ProfileComponent } from './components/profile/profile.component';
import { clearSessionKeys, storeSession } from '@shared/auth/session.spec-helpers';

/** The app's own route table, guards and lazy loading included. */
describe('app routes', () => {
  let router: Router;

  beforeEach(() => {
    clearSessionKeys();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter(routes, withRouterConfig(routerOptions)),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => clearSessionKeys());

  /** Opens an address with no page drawn and returns the components its routes name, outermost first. */
  async function open(url: string): Promise<unknown[]> {
    await router.navigateByUrl(url);
    const found: unknown[] = [];
    for (let r = router.routerState.snapshot.root.firstChild; r; r = r.firstChild) {
      if (r.component) found.push(r.component);
    }
    return found;
  }

  describe('signed in', () => {
    beforeEach(() => storeSession(3_600_000));

    const cases: [string, Type<unknown>[]][] = [
      ['/', [BareLayoutComponent, UserDashboardComponent]],
      ['/?tab=teaching', [BareLayoutComponent, UserDashboardComponent]],
      ['/profile', [BareLayoutComponent, ProfileComponent]],
      ['/login', [LoginComponent]],
      ['/register', [RegisterComponent]],
      ['/invite/abc', [InviteComponent]],
      ['/course/c1', [CourseLayoutComponent, CourseHomeComponent]],
      ['/course/c1/manage/material', [ManageLayoutComponent, CourseMaterialComponent]],
      ['/course/c1/manage', [ManageLayoutComponent, CourseMaterialComponent]],
      ['/course/c1/manage/exercise/new', [BareLayoutComponent, ExerciseEditorComponent]],
      ['/course/c1/manage/exercise/e1/edit', [BareLayoutComponent, ExerciseEditorComponent]],
      ['/course/c1/manage/fisher-quizzes/q1', [FisherQuizEditorComponent]],
      ['/nowhere', [NotFoundComponent]],
      ['/profile/nowhere', [NotFoundComponent]],
      ['/course/c1/manage/exercise/nowhere', [NotFoundComponent]],
    ];
    for (const [url, components] of cases) {
      it(`${url} opens ${components.map(c => c.name.replace(/^_/, '')).join(' > ')}`, async () => {
        expect(await open(url)).toEqual(components);
      });
    }

    it('the manage address with no page goes to the course material', async () => {
      await open('/course/c1/manage');
      expect(router.url).toBe('/course/c1/manage/material');
    });

    it('gives the exercise editor its course id, its own id and the reading width', async () => {
      await open('/course/c1/manage/exercise/e1/edit');
      let leaf = router.routerState.snapshot.root;
      while (leaf.firstChild) leaf = leaf.firstChild;
      expect(leaf.paramMap.get('id')).toBe('c1');
      expect(leaf.paramMap.get('exerciseId')).toBe('e1');
      expect(leaf.data['pageWidth']).toBe('reading');
    });
  });

  describe('signed out', () => {
    for (const url of ['/', '/profile', '/course/c1', '/course/c1/manage/exercise/new']) {
      it(`${url} goes to sign-in`, async () => {
        expect(await open(url)).toEqual([LoginComponent]);
        expect(router.url).toBe('/login');
      });
    }

    it('an unknown address shows the 404 page, not sign-in', async () => {
      expect(await open('/nowhere')).toEqual([NotFoundComponent]);
      expect(router.url).toBe('/nowhere');
    });
  });

  describe('on the page', () => {
    let fixture: ComponentFixture<AppComponent>;
    let el: HTMLElement;

    beforeEach(() => {
      storeSession(3_600_000);
      fixture = TestBed.createComponent(AppComponent);
      el = fixture.nativeElement;
      document.body.appendChild(el);
      fixture.detectChanges();
    });

    /** Lets waiting promises and zero-delay timers run, then renders. */
    async function settle(): Promise<void> {
      await new Promise(r => setTimeout(r));
      fixture.detectChanges();
    }

    async function show(url: string): Promise<void> {
      await router.navigateByUrl(url);
      await settle();
    }

    const leaveDialog = () => document.querySelector('[role="dialog"][aria-label="Unsaved Changes"]');

    async function press(label: 'Leave' | 'Stay'): Promise<void> {
      Array.from(leaveDialog()!.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!.click();
      await settle();
    }

    it('draws the Dashboard, then Profile, inside the column, each with its width, title and the navbar', async () => {
      await show('/');
      expect(el.querySelector('app-bare-layout > lib-page-column.page-column--wide > app-user-dashboard')).not.toBeNull();
      expect(TestBed.inject(Title).getTitle()).toBe('Dashboard · Lib4GZ');
      expect(el.querySelector('app-navbar')).not.toBeNull();

      await show('/profile');
      expect(el.querySelector('app-bare-layout > lib-page-column.page-column--form > app-profile')).not.toBeNull();
      expect(el.querySelector('app-user-dashboard')).toBeNull();
      expect(TestBed.inject(Title).getTitle()).toBe('Profile · Lib4GZ');
      expect(el.querySelector('app-navbar')).not.toBeNull();
    });

    it('draws the 404 page for an unknown address, outside the column', async () => {
      await show('/nowhere');
      expect(el.querySelector('app-not-found')!.textContent).toContain('Page not found');
      expect(el.querySelector('app-bare-layout')).toBeNull();
    });

    const frames: [string, Type<CourseLayoutComponent | ManageLayoutComponent>, string, string][] = [
      ['/course/c1/lesson/l1', CourseLayoutComponent, 'app-course-layout', 'page-column page-column--wide page-column--fill'],
      ['/course/c1/notes', CourseLayoutComponent, 'app-course-layout', 'page-column page-column--feed'],
      ['/course/c1/games/lightning-kart', CourseLayoutComponent, 'app-course-layout', ''],
      ['/course/c1/manage/material', ManageLayoutComponent, 'app-manage-layout', 'page-column page-column--wide'],
      ['/course/c1/manage/material/lesson/l1', ManageLayoutComponent, 'app-manage-layout', 'page-column page-column--reading'],
    ];
    for (const [url, frame, selector, classes] of frames) {
      it(`${url} gives its frame's column "${classes || 'no class'}", while the course loads and after`, async () => {
        await show(url);
        const check = () => {
          const column = el.querySelector(`${selector} main > lib-page-column`)!;
          expect(Array.from(column.classList).filter(c => c.startsWith('page-column')).join(' ')).toBe(classes);
          expect(column.getAttribute('data-page-width') === 'none').toBe(!classes);
        };
        expect(el.querySelector(`${selector} .skeleton-blocks`)).not.toBeNull();
        check();

        const layout = fixture.debugElement.query(By.directive(frame)).componentInstance as CourseLayoutComponent | ManageLayoutComponent;
        layout.course.set({ title: 'Course', createdBy: { name: 'Teacher' } } as CourseResponse);
        layout.screenState.set('loaded');
        await settle();
        expect(el.querySelector(`${selector} main > lib-page-column > router-outlet`)).not.toBeNull();
        check();
      });
    }

    for (const to of ['/profile', '/course/c1/manage/exercise/e1/edit', '/nowhere']) {
      it(`leaving the exercise editor for ${to} with unsaved work asks first: Stay keeps the page, Leave goes`, async () => {
        const editorUrl = '/course/c1/manage/exercise/new?lessonId=l1';
        await show(editorUrl);
        expect(el.querySelector('app-bare-layout > lib-page-column.page-column--reading > app-exercise-editor')).not.toBeNull();
        expect(el.querySelector('app-navbar')).toBeNull();
        const editor: ExerciseEditorComponent = fixture.debugElement.query(By.directive(ExerciseEditorComponent)).componentInstance;
        editor.onTitleInput('Draft');

        const refused = router.navigateByUrl(to);
        await settle();
        expect(leaveDialog()).not.toBeNull();
        expect(router.url).toBe(editorUrl);
        await press('Stay');
        expect(await refused).toBeFalse();
        expect(TestBed.inject(Location).path()).toBe(editorUrl);
        expect(fixture.debugElement.query(By.directive(ExerciseEditorComponent)).componentInstance).toBe(editor);
        expect(editor.exerciseTitle()).toBe('Draft');

        const left = router.navigateByUrl(to);
        await settle();
        await press('Leave');
        expect(await left).toBeTrue();
        expect(router.url).toBe(to);
      });
    }
  });
});
