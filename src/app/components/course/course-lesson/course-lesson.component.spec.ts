import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';
import { CourseLessonComponent } from './course-lesson.component';
import { CourseLayoutComponent } from '../course-layout/course-layout.component';
import { LessonService, ProgressService } from '../../../services';
import { LessonResponse } from '../../../shared/models';
import { routerOptions } from '../../../app.config';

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

  const lessons: Record<string, LessonResponse> = {
    a: lesson('a', false, 2), // no summary, exercises
    b: lesson('b', true, 2), // summary
    c: lesson('c', false, 0), // neither
  };

  beforeEach(async () => {
    const layout = {
      courseId: signal('crs_1'),
      isTeacher: signal(false),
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
  }

  it('no summary with exercises: lands on Exercises and keeps the query', async () => {
    await open('/lesson/a?prefix=1.1');
    expect(router.url).toBe('/lesson/a/exercises?prefix=1.1');
  });

  it('the redirect records one visit and marks nothing complete', async () => {
    await open('/lesson/a?prefix=1.1');
    expect(progress.recordVisit).toHaveBeenCalledTimes(1);
    expect(progress.markLessonCompleted).not.toHaveBeenCalled();
  });

  it('a summary: stays on Summary', async () => {
    await open('/lesson/b?prefix=1.1');
    expect(router.url).toBe('/lesson/b/summary?prefix=1.1');
  });

  it('no summary and no exercises: stays on Summary', async () => {
    await open('/lesson/c?prefix=1.1');
    expect(router.url).toBe('/lesson/c/summary?prefix=1.1');
  });

  it('a later visit to Summary of the same lesson stays put; another lesson decides again', async () => {
    await open('/lesson/a/summary');
    expect(router.url).toBe('/lesson/a/exercises');
    await router.navigateByUrl('/lesson/a/summary');
    await harness.fixture.whenStable();
    expect(router.url).toBe('/lesson/a/summary');

    await router.navigateByUrl('/lesson/b/summary');
    await harness.fixture.whenStable();
    await answer('b');
    expect(router.url).toBe('/lesson/b/summary');
    await router.navigateByUrl('/lesson/a/summary');
    await harness.fixture.whenStable();
    await answer('a');
    expect(router.url).toBe('/lesson/a/exercises');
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
});
