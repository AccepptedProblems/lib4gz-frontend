import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { LessonSubmissionsComponent } from './lesson-submissions.component';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';
import { ReviewService, SubmissionService } from '../../../services';
import { ToastService } from '../../../shared/components';
import { ExerciseSubmissionsGroup, ExerciseType, LessonResponse, StudentAnswerResponse } from '../../../shared/models';

const LESSON = { id: 'les_1', exerciseCount: 2 } as LessonResponse;

const photo = (id: string, url: string) => ({ id, kind: 'IMAGE', contentType: 'image/jpeg', sizeBytes: 1, url, urlExpiresAt: 0, createdAt: 0 });

function answer(change: Partial<StudentAnswerResponse> = {}): StudentAnswerResponse {
  return {
    id: 'ans_1', questionId: 'q_open', questionContent: 'Draw a cat', answer: 'My cat', teacherComment: null,
    mark: null, markSource: null, answeredAt: 100, createdAt: 0, updatedAt: 1, ...change,
  };
}

function groups(urlPrefix: string, annsAnswer = answer()): ExerciseSubmissionsGroup[] {
  return [
    {
      id: 'ex_open', title: 'Draw a cat', type: ExerciseType.OPEN_ANSWER, orderIndex: 0,
      questions: [{ id: 'q_open', content: 'Draw a cat' }],
      submissions: [
        { id: 's1', status: 'SUBMITTED', user: { name: 'Ann' }, answers: [annsAnswer],
          attachments: [photo('a1', `${urlPrefix}/1.jpg`), photo('a2', `${urlPrefix}/2.jpg`)] },
        { id: 's2', status: 'SUBMITTED', user: { name: 'Bob' }, answers: [],
          attachments: [photo('a3', `${urlPrefix}/3.jpg`)] },
      ],
    },
    {
      id: 'ex_text', title: 'Say hi', type: ExerciseType.TEXT_ANSWER, orderIndex: 1,
      questions: [{ id: 'q1', content: 'Say hi' }, { id: 'q2', content: 'Say bye' }],
      submissions: [],
    },
  ] as unknown as ExerciseSubmissionsGroup[];
}

describe('LessonSubmissionsComponent', () => {
  let listByLesson: jasmine.Spy;
  let el: HTMLElement;
  let component: LessonSubmissionsComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<LessonSubmissionsComponent>>;
  /** One entry for each mark sent, answered by the test. */
  let marks: Subject<StudentAnswerResponse>[];

  beforeEach(() => {
    marks = [];
    listByLesson = jasmine.createSpy('listByLesson').and.callFake((_id: string, opts: { courseId?: string }) =>
      of({
        exercises: opts.courseId
          ? groups('https://old')
          : groups('https://fresh', answer({ answer: 'My new cat', answeredAt: 200, updatedAt: 5 })),
      }));
    TestBed.configureTestingModule({
      imports: [LessonSubmissionsComponent],
      providers: [
        { provide: CourseLessonComponent, useValue: { lesson: signal(LESSON), isTeacher: signal(true), courseId: signal('crs_1') } },
        { provide: SubmissionService, useValue: { listByLesson } },
        {
          provide: ReviewService,
          useValue: {
            mark: () => {
              const reply = new Subject<StudentAnswerResponse>();
              marks.push(reply);
              return reply;
            },
            comment: () => new Subject(),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(LessonSubmissionsComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
    fixture.detectChanges();
  });

  const cards = () => Array.from(el.querySelectorAll<HTMLElement>('.exercise-card'));
  const imgs = () => Array.from(el.querySelectorAll<HTMLImageElement>('.review-answer__photo img'));
  const messages = () => Array.from(el.querySelectorAll<HTMLElement>('.submission-message'));
  const right = () => el.querySelector<HTMLButtonElement>('button[aria-label="Right"]')!;

  function refuseAsChanged(): void {
    right().click();
    marks.at(-1)!.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
  }

  function openOpenAnswer(): void {
    cards()[0].click();
    fixture.detectChanges();
  }

  it('counts an Open answer card\'s submissions in its tag only and opens the drawer on its one question', () => {
    expect(cards()[0].querySelector('lib-badge')?.textContent?.trim()).toBe('2 Submissions');
    expect(cards()[0].querySelector('.exercise-card__meta')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Open answer');
    openOpenAnswer();
    expect(component.drawerOpen()).toBeTrue();
    expect(component.drawerExerciseId()).toBe('ex_open');
    expect(component.drawerQuestionId()).toBe('q_open');
    expect(el.querySelector('.question-item')).toBeNull();
    expect(el.textContent).toContain('My cat');
    expect(el.textContent).toContain('(no answer)');
  });

  it('keeps the line breaks of a title and of a listed question', () => {
    expect(getComputedStyle(cards()[0].querySelector('.exercise-card__title')!).whiteSpace).toBe('pre-wrap');
    cards()[1].click();
    fixture.detectChanges();
    expect(getComputedStyle(el.querySelector('.question-item')!).whiteSpace).toBe('pre-wrap');
  });

  it('opens again with one click after the drawer was closed', () => {
    openOpenAnswer();
    component.closeDrawer();
    fixture.detectChanges();
    expect(component.drawerOpen()).toBeFalse();
    cards()[0].click();
    fixture.detectChanges();
    expect(component.drawerOpen()).toBeTrue();
    expect(component.drawerQuestionId()).toBe('q_open');
  });

  it('keeps the question list for other types', () => {
    cards()[1].click();
    fixture.detectChanges();
    expect(component.drawerOpen()).toBeFalse();
    expect(el.querySelectorAll('.question-item').length).toBe(2);
  });

  it('shows the mark buttons for a handed-in answer only', () => {
    openOpenAnswer();
    expect(messages()[0].querySelector('button[aria-label="Right"]')).not.toBeNull();
    // Bob handed in a photo but has no answer row: the server has nothing to mark.
    expect(messages()[1].querySelector('button[aria-label="Right"]')).toBeNull();
  });

  it('shows no mark buttons on a draft, nor on a hand-in with neither text nor photo', () => {
    const exercises = groups('https://old');
    const [ann, bob] = exercises[0].submissions;
    ann.status = 'DRAFT' as typeof ann.status;
    bob.answers = [answer({ id: 'ans_2', answer: ' ' })];
    bob.attachments = [];
    listByLesson.and.returnValue(of({ exercises }));
    const lessonSig = TestBed.inject(CourseLessonComponent).lesson as unknown as ReturnType<typeof signal<LessonResponse>>;
    lessonSig.set({ id: 'les_2', exerciseCount: 1 } as LessonResponse);
    fixture.detectChanges();
    openOpenAnswer();
    expect(messages().length).toBe(2);
    expect(el.querySelector('button[aria-label="Right"]')).toBeNull();
  });

  it('keeps a saved mark when the drawer is closed and opened again', () => {
    openOpenAnswer();
    right().click();
    marks[0].next(answer({ mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 2 }));
    marks[0].complete();
    fixture.detectChanges();
    component.closeDrawer();
    fixture.detectChanges();
    openOpenAnswer();
    expect(component.drawerSubmissions()[0].answers![0].mark).toBe('RIGHT');
    expect(right().getAttribute('aria-pressed')).toBe('true');
    expect(listByLesson).toHaveBeenCalledTimes(1);
  });

  it('reads again without the cache after a 409 and shows the new text', () => {
    openOpenAnswer();
    refuseAsChanged();
    expect(listByLesson).toHaveBeenCalledTimes(2);
    expect(listByLesson.calls.mostRecent().args[1].courseId).toBeUndefined();
    expect(component.drawerOpen()).toBeTrue();
    expect(messages()[0].textContent).toContain('My new cat');
  });

  it('says so when the read after a 409 fails, and keeps the drawer as it was', () => {
    const texts = () => TestBed.inject(ToastService).messages().map(m => m.text);
    openOpenAnswer();
    listByLesson.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    refuseAsChanged();
    expect(texts().slice(1)).toEqual(['The latest answer could not be loaded.']);
    expect(messages()[0].textContent).toContain('My cat');

    listByLesson.and.returnValue(throwError(() =>
      new HttpErrorResponse({ status: 403, error: { errors: [{ reason: 'Only a teacher can read this.' }] } })));
    refuseAsChanged();
    expect(texts().at(-1)).toBe('Only a teacher can read this.');
  });

  it('says nothing when a re-read fails after the lesson changed', () => {
    const late = new Subject<{ exercises: ExerciseSubmissionsGroup[] }>();
    openOpenAnswer();
    listByLesson.and.returnValue(late);
    imgs()[0].dispatchEvent(new Event('error'));
    const lessonSig = TestBed.inject(CourseLessonComponent).lesson as unknown as ReturnType<typeof signal<LessonResponse>>;
    lessonSig.set({ id: 'les_2', exerciseCount: 0 } as LessonResponse);
    fixture.detectChanges();
    late.error(new HttpErrorResponse({ status: 500 }));
    expect(TestBed.inject(ToastService).messages()).toEqual([]);
  });

  it('does not use up the one re-read for a photo when an answer is stale', () => {
    openOpenAnswer();
    refuseAsChanged();
    imgs()[0].dispatchEvent(new Event('error'));
    expect(listByLesson).toHaveBeenCalledTimes(3);
  });

  it('cancels a read still running when another one starts', () => {
    const first = new Subject<{ exercises: ExerciseSubmissionsGroup[] }>();
    const second = new Subject<{ exercises: ExerciseSubmissionsGroup[] }>();
    openOpenAnswer();
    listByLesson.and.returnValues(first, second);
    imgs()[0].dispatchEvent(new Event('error'));
    refuseAsChanged();
    expect(first.observed).toBeFalse();
    second.next({ exercises: groups('https://second') });
    first.next({ exercises: groups('https://first') });
    fixture.detectChanges();
    expect(imgs()[0].getAttribute('src')).toBe('https://second/1.jpg');
  });

  it('reads once more without the cache on the first failed photo, never again, and keeps the drawer open', () => {
    openOpenAnswer();
    expect(listByLesson).toHaveBeenCalledTimes(1);

    imgs()[0].dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(listByLesson).toHaveBeenCalledTimes(2);
    expect(listByLesson.calls.mostRecent().args[1].courseId).toBeUndefined();
    expect(component.drawerOpen()).toBeTrue();
    expect(component.drawerExerciseId()).toBe('ex_open');
    expect(imgs()[0].getAttribute('src')).toBe('https://fresh/1.jpg');

    imgs()[0].dispatchEvent(new Event('error'));
    imgs()[1].dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(listByLesson).toHaveBeenCalledTimes(2);
  });

  it('drops a re-read that answers after the lesson changed', () => {
    const lessonSig = TestBed.inject(CourseLessonComponent).lesson as unknown as ReturnType<typeof signal<LessonResponse>>;
    const late = new Subject<{ exercises: ExerciseSubmissionsGroup[] }>();
    listByLesson.and.returnValue(late);
    openOpenAnswer();
    imgs()[0].dispatchEvent(new Event('error'));

    const lesson2 = [{ id: 'ex_two', title: 'Two', type: ExerciseType.TEXT_ANSWER, orderIndex: 0, questions: [], submissions: [] }] as unknown as ExerciseSubmissionsGroup[];
    listByLesson.and.returnValue(of({ exercises: lesson2 }));
    lessonSig.set({ id: 'les_2', exerciseCount: 1 } as LessonResponse);
    fixture.detectChanges();
    expect(cards().length).toBe(1);

    late.next({ exercises: groups('https://late') });
    fixture.detectChanges();
    expect(cards().length).toBe(1);
    expect(cards()[0].textContent).toContain('Two');
  });
});
