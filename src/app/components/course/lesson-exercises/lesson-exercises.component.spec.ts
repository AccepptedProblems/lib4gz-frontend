import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExerciseService, ProgressService } from '../../../services';
import {
  ExerciseResponse,
  ExerciseType,
  LessonResponse,
  SubmissionStatus,
} from '../../../shared/models';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';
import { LessonExercisesComponent } from './lesson-exercises.component';

const LESSON = { id: 'les_1', title: 'Lesson', exerciseCount: 5 } as unknown as LessonResponse;

const STATUSES = [
  null,
  SubmissionStatus.DRAFT,
  SubmissionStatus.SUBMITTED,
  SubmissionStatus.APPROVED,
  SubmissionStatus.NEEDS_REVISION,
];
const TITLES = ['One', 'Two', 'Three', 'Four', 'Five'];

const EXERCISES = STATUSES.map((status, i) => ({
  id: `ex_${i + 1}`,
  orderIndex: i,
  title: TITLES[i],
  type: ExerciseType.TEXT_ANSWER,
  questionCount: 1,
  mySubmissionStatus: status,
})) as unknown as ExerciseResponse[];

describe('LessonExercisesComponent card buttons', () => {
  let labels: (string | undefined)[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LessonExercisesComponent],
      providers: [
        provideRouter([]),
        {
          provide: CourseLessonComponent,
          useValue: {
            lesson: signal(LESSON),
            lessonPrefix: signal(''),
            courseId: signal('crs_1'),
            isTeacher: signal(false),
          },
        },
        { provide: ExerciseService, useValue: { listByLesson: () => of(EXERCISES) } },
        {
          provide: ProgressService,
          useValue: jasmine.createSpyObj('ProgressService', ['markExercisesSubmitted', 'markLessonCompleted']),
        },
      ],
    });
    const fixture = TestBed.createComponent(LessonExercisesComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    labels = Array.from(el.querySelectorAll('lib-card lib-button')).map(b => b.textContent?.trim());
  });

  it('says "Edit answers" on handed-in work', () => {
    expect(labels[2]).toBe('Edit answers');
  });

  it('says "View answers" on approved work', () => {
    expect(labels[3]).toBe('View answers');
  });

  it('keeps Start, Continue and Revise, and never says Review', () => {
    expect(labels).toEqual(['Start', 'Continue', 'Edit answers', 'View answers', 'Revise']);
    expect(labels).not.toContain('Review');
  });
});
