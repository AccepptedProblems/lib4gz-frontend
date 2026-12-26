import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { CourseService, ProgressService } from '../../../services';
import { CourseLayoutComponent } from './course-layout.component';

@Component({ template: '' })
class StubComponent {}

describe('CourseLayoutComponent, the rows over the course material', () => {
  let harness: RouterTestingHarness;

  async function open(url: string, enrollment: object | null): Promise<HTMLElement[]> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{
          path: 'course/:id',
          component: CourseLayoutComponent,
          children: ['', 'games', 'notes', 'lesson/:lessonId'].map(path => ({ path, component: StubComponent })),
        }]),
        {
          provide: CourseService,
          useValue: {
            getSyllabus: () => of({ course: { id: 'crs_1', title: 'T', createdBy: { name: 'Mai' }, myEnrollment: enrollment }, modules: [] }),
          },
        },
        {
          provide: ProgressService,
          useValue: { progressByCourse: () => ({}), setTotalLessons: () => undefined, submittedExerciseCount: () => 0 },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.detectChanges();
    return rows();
  }

  const rows = () => Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('.course-link'));
  const names = () => rows().map(r => r.querySelector('.lesson-title')!.textContent!.trim());
  const active = () => rows().filter(r => r.getAttribute('aria-current')).map(r => r.querySelector('.lesson-title')!.textContent!.trim());

  it('are Games and the Hall of notes for an active student and a teacher', async () => {
    await open('/course/crs_1', { role: 'LEARNER', status: 'ACTIVE' });
    expect(names()).toEqual(['Games', 'Hall of notes']);
    expect(active()).toEqual([]);
  });

  it('are hidden from a student who waits for approval', async () => {
    expect((await open('/course/crs_1', { role: 'LEARNER', status: 'PENDING' })).length).toBe(0);
  });

  it('are hidden from somebody outside the course', async () => {
    expect((await open('/course/crs_1', null)).length).toBe(0);
  });

  it('mark the one that is open, and lead to its page', async () => {
    const [, notes] = await open('/course/crs_1', { role: 'TEACHER', status: 'ACTIVE' });
    notes.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/course/crs_1/notes');
    expect(active()).toEqual(['Hall of notes']);
    await harness.navigateByUrl('/course/crs_1/notes?note=n1');
    expect(active()).toEqual(['Hall of notes']);
    await harness.navigateByUrl('/course/crs_1/lesson/notes');
    expect(active()).toEqual([]);
  });
});
