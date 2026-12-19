import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject, of } from 'rxjs';
import { LessonSubmissionsComponent } from './lesson-submissions.component';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';
import { SubmissionService } from '../../../services';
import { ExerciseSubmissionsGroup, ExerciseType, LessonResponse } from '../../../shared/models';

const LESSON = { id: 'les_1', exerciseCount: 2 } as LessonResponse;

const photo = (id: string, url: string) => ({ id, kind: 'IMAGE', contentType: 'image/jpeg', sizeBytes: 1, url, urlExpiresAt: 0, createdAt: 0 });

function groups(urlPrefix: string): ExerciseSubmissionsGroup[] {
  return [
    {
      id: 'ex_open', title: 'Draw a cat', type: ExerciseType.OPEN_ANSWER, orderIndex: 0,
      questions: [{ id: 'q_open', content: 'Draw a cat' }],
      submissions: [
        { id: 's1', status: 'SUBMITTED', user: { name: 'Ann' }, answers: [{ questionId: 'q_open', answer: 'My cat' }],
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

  beforeEach(() => {
    listByLesson = jasmine.createSpy('listByLesson').and.callFake((_id: string, opts: { courseId?: string }) =>
      of({ exercises: groups(opts.courseId ? 'https://old' : 'https://fresh') }));
    TestBed.configureTestingModule({
      imports: [LessonSubmissionsComponent],
      providers: [
        { provide: CourseLessonComponent, useValue: { lesson: signal(LESSON), isTeacher: signal(true), courseId: signal('crs_1') } },
        { provide: SubmissionService, useValue: { listByLesson } },
      ],
    });
    fixture = TestBed.createComponent(LessonSubmissionsComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
    fixture.detectChanges();
  });

  const cards = () => Array.from(el.querySelectorAll<HTMLElement>('.exercise-card'));
  const imgs = () => Array.from(el.querySelectorAll<HTMLImageElement>('.submission-message__photos img'));

  function openOpenAnswer(): void {
    cards()[0].click();
    fixture.detectChanges();
  }

  it('labels an Open answer card with its submissions and opens the drawer on its one question', () => {
    expect(cards()[0].querySelector('.exercise-card__meta')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Open answer · 2 submissions');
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

  it('shows each photo as a lazy, fixed-size link to the full picture in a new tab', () => {
    openOpenAnswer();
    expect(imgs().length).toBe(3);
    const img = imgs()[0];
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('96');
    expect(img.getAttribute('height')).toBe('96');
    expect(img.alt).toBeTruthy();
    const link = img.closest('a')!;
    expect(link.getAttribute('href')).toBe('https://old/1.jpg');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('shows (no answer) above the photos of an entry that has no text', () => {
    openOpenAnswer();
    const bob = el.querySelectorAll('.submission-message')[1];
    expect(bob.textContent).toContain('(no answer)');
    expect(bob.querySelectorAll('img').length).toBe(1);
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
    expect(imgs()[0].closest('a')!.getAttribute('href')).toBe('https://fresh/1.jpg');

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
