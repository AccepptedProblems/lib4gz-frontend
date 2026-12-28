import { Location } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';
import { CourseLessonComponent } from './course-lesson.component';
import { CourseLayoutComponent } from '../course-layout/course-layout.component';
import { LessonService, ProgressService } from '../../../services';
import { LessonResponse } from '../../../shared/models';
import { routerOptions } from '@shared/router-options';

@Component({ template: '' })
class StubTabComponent {}

function lesson(id: string, hasSummary: boolean, exerciseCount: number): LessonResponse {
  return { id, title: id, hasSummary, exerciseCount } as LessonResponse;
}

describe('CourseLessonComponent landing', () => {
  let router: Router;
  let harness: RouterTestingHarness;
  let get: jasmine.Spy;
  let answers: Record<string, Subject<LessonResponse>>;
  let progress: jasmine.SpyObj<ProgressService>;
  const teacher = signal(false);

  const lessons: Record<string, LessonResponse> = {
    a: lesson('a', false, 2), // no summary text, exercises
    c: lesson('c', false, 0), // no exercises
  };

  beforeEach(async () => {
    teacher.set(false);
    const layout = {
      courseId: signal('crs_1'),
      isTeacher: teacher,
      course: signal({ id: 'crs_1', title: 'T' }),
      modulesWithLessons: signal([]),
    };
    answers = {};
    get = jasmine.createSpy('get').and.callFake((id: string) => (answers[id] = new Subject<LessonResponse>()));
    progress = jasmine.createSpyObj('ProgressService', ['recordVisit', 'markLessonCompleted']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            {
              path: 'lesson/:lessonId',
              component: CourseLessonComponent,
              children: [
                { path: '', redirectTo: 'summary', pathMatch: 'full' },
                { path: 'summary', component: StubTabComponent },
                { path: 'exercises', component: StubTabComponent },
                { path: 'submissions', component: StubTabComponent },
              ],
            },
            { path: 'games', component: StubTabComponent },
          ],
          withRouterConfig(routerOptions),
        ),
        { provide: CourseLayoutComponent, useValue: layout },
        { provide: ProgressService, useValue: progress },
        { provide: LessonService, useValue: { get } },
      ],
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
  });

  /** The server always answers after the navigation has ended. */
  async function answer(id: string) {
    answers[id].next(lessons[id]);
    await harness.fixture.whenStable();
  }

  async function open(url: string) {
    await harness.navigateByUrl(url, CourseLessonComponent);
    await harness.fixture.whenStable();
    await answer(url.split('/')[2].split('?')[0]);
    harness.detectChanges();
  }

  it('a lesson with exercises and no summary text stays on Summary and keeps the query', async () => {
    await open('/lesson/a?prefix=1.1');
    expect(router.url).toBe('/lesson/a/summary?prefix=1.1');
  });

  it('a visit is recorded once and marks a lesson with exercises not complete', async () => {
    await open('/lesson/a?prefix=1.1');
    expect(progress.recordVisit).toHaveBeenCalledTimes(1);
    expect(progress.markLessonCompleted).not.toHaveBeenCalled();
  });

  it('a lesson with no exercises stays on Summary and is marked complete on the visit', async () => {
    await open('/lesson/c?prefix=1.1');
    expect(router.url).toBe('/lesson/c/summary?prefix=1.1');
    expect(progress.markLessonCompleted).toHaveBeenCalledOnceWith('crs_1', 'c');
  });

  it('an answer that arrives after the person left the screen changes nothing', async () => {
    await harness.navigateByUrl('/lesson/a/summary?prefix=1.1', CourseLessonComponent);
    await harness.fixture.whenStable();
    await router.navigateByUrl('/games');
    await harness.fixture.whenStable();
    answers['a'].next(lessons['a']);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/games');
    expect(get).toHaveBeenCalledTimes(1);
    expect(progress.recordVisit).toHaveBeenCalledTimes(1);
  });

  const root = () => harness.routeNativeElement!;
  const tabs = () => Array.from(root().querySelectorAll<HTMLElement>('[role="tab"]'));

  function expectOpenTab(id: string) {
    expect(tabs().filter(tab => tab.getAttribute('aria-selected') === 'true').map(tab => tab.id)).toEqual([`tab-${id}`]);
    const panel = root().querySelector('[role="tabpanel"]')!;
    expect(panel.id).toBe(`tabpanel-${id}`);
    expect(panel.getAttribute('aria-labelledby')).toBe(`tab-${id}`);
  }

  it('opened straight on Exercises, that tab is the active one', async () => {
    await open('/lesson/a/exercises?prefix=1.1');
    expectOpenTab('exercises');
  });

  it('the active tab follows a click, Back and Forward, and a click keeps the query', async () => {
    router.setUpLocationChangeListener();
    const location = TestBed.inject(Location);
    const settle = async () => {
      await new Promise(resolve => setTimeout(resolve));
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await open('/lesson/a/summary?prefix=1.1');
    expectOpenTab('summary');

    tabs()[1].click();
    await settle();
    expect(router.url).toBe('/lesson/a/exercises?prefix=1.1');
    expectOpenTab('exercises');

    location.back();
    await settle();
    expectOpenTab('summary');

    location.forward();
    await settle();
    expectOpenTab('exercises');
  });

  it('only a teacher gets the Submissions tab, and the exercises are counted in their tab', async () => {
    const labels = () => tabs().map(tab => tab.textContent!.trim());
    await open('/lesson/a/summary?prefix=1.1');
    expect(labels()).toEqual(['Summary', 'Exercises (2)']);
    teacher.set(true);
    harness.detectChanges();
    expect(labels()).toEqual(['Summary', 'Exercises (2)', 'Submissions']);
  });
});
