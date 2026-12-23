import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { IDBPDatabase, deleteDB } from 'idb';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { CourseCacheService, ExerciseService, ProgressService, ReviewService, SubmissionService } from '../../../services';
import {
  ExerciseResponse,
  ExerciseType,
  LessonResponse,
  LessonReviewResponse,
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
        { provide: ReviewService, useValue: { myReview: () => of(null) } },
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

describe('LessonExercisesComponent Open answer cards', () => {
  const open = (id: string, allowPhotos: boolean | undefined) => ({
    id, orderIndex: id === 'a' ? 0 : id === 'b' ? 1 : 2, title: id, type: ExerciseType.OPEN_ANSWER,
    settings: allowPhotos === undefined ? {} : { allowPhotos }, questionCount: 1, mySubmissionStatus: null,
  });
  const text = ExerciseType.TEXT_ANSWER;

  it('reads "Open answer" or "Open answer · photos allowed", with no question count', () => {
    const exs = [open('a', true), open('b', false), open('c', undefined),
      { id: 'd', orderIndex: 3, title: 'd', type: text, settings: {}, questionCount: 2, mySubmissionStatus: null }];
    TestBed.configureTestingModule({
      imports: [LessonExercisesComponent],
      providers: [
        provideRouter([]),
        {
          provide: CourseLessonComponent,
          useValue: {
            lesson: signal({ ...LESSON, exerciseCount: 4 }),
            lessonPrefix: signal(''),
            courseId: signal('crs_1'),
            isTeacher: signal(false),
          },
        },
        { provide: ExerciseService, useValue: { listByLesson: () => of(exs as unknown as ExerciseResponse[]) } },
        { provide: ReviewService, useValue: { myReview: () => of(null) } },
        {
          provide: ProgressService,
          useValue: jasmine.createSpyObj('ProgressService', ['markExercisesSubmitted', 'markLessonCompleted']),
        },
      ],
    });
    const fixture = TestBed.createComponent(LessonExercisesComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const metas = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.exercise-card__meta'))
      .map(m => m.textContent?.replace(/\s+/g, ' ').trim());
    expect(metas).toEqual([
      'Open answer · photos allowed',
      'Open answer',
      'Open answer',
      'Text Answer · 2 Questions',
    ]);
  });
});

describe('LessonExercisesComponent list freshness (real cache)', () => {
  const LIST = (url: string) => url.endsWith('/v1/lessons/les_1/exercises');
  const REVIEW = (url: string) => url.endsWith('/v1/lessons/les_1/reviews/me');
  const TOKENS = (url: string) => url.endsWith('/v1/courses/crs_1/last-updates');
  let httpMock: HttpTestingController;
  let cache: CourseCacheService;
  let savedUserId: string | null;
  let isTeacher: WritableSignal<boolean>;

  const row = (status: SubmissionStatus | null) => [{
    id: 'ex_1', orderIndex: 0, title: 'One', type: ExerciseType.TEXT_ANSWER,
    questionCount: 1, mySubmissionStatus: status, mySubmissionId: status ? 'sub_1' : null,
  }];

  beforeEach(() => {
    savedUserId = localStorage.getItem('user_id');
    localStorage.setItem('user_id', 'usr_1');
    isTeacher = signal(false);
    TestBed.configureTestingModule({
      imports: [LessonExercisesComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CourseLessonComponent,
          useValue: {
            lesson: signal({ ...LESSON, exerciseCount: 1 }),
            lessonPrefix: signal(''),
            courseId: signal('crs_1'),
            isTeacher,
          },
        },
        {
          provide: ProgressService,
          useValue: jasmine.createSpyObj('ProgressService', ['markExercisesSubmitted', 'markLessonCompleted']),
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    cache = TestBed.inject(CourseCacheService);
    cache.dbName = `lesson-exercises-spec-${Date.now()}-${Math.random()}`;
  });

  afterEach(async () => {
    httpMock.verify();
    if (savedUserId === null) localStorage.removeItem('user_id');
    else localStorage.setItem('user_id', savedUserId);
    // Close the service's connection, if it opened one, and delete this run's database.
    const opened = (cache as unknown as { db?: Promise<IDBPDatabase> }).db;
    if (opened) (await opened.catch(() => undefined))?.close();
    await deleteDB(cache.dbName);
  });

  /** Waits (IndexedDB is async) for one request matching `pred`. */
  async function next(pred: (url: string) => boolean): Promise<TestRequest> {
    for (let i = 0; i < 300; i++) {
      const found = httpMock.match(r => pred(r.url));
      if (found.length) return found[0];
      await new Promise(r => setTimeout(r, 10));
    }
    throw new Error('request never sent');
  }

  /** Waits until the list has rendered its one card, then reads its button and badge. */
  async function card(fixture: ComponentFixture<LessonExercisesComponent>): Promise<[string, string]> {
    const el = fixture.nativeElement as HTMLElement;
    for (let i = 0; i < 300 && !el.querySelector('lib-card'); i++) {
      await new Promise(r => setTimeout(r, 10));
      fixture.detectChanges();
    }
    return [
      el.querySelector('lib-card lib-button')?.textContent?.trim() ?? '',
      el.querySelector('lib-card lib-badge')?.textContent?.trim() ?? '',
    ];
  }

  function open(): ComponentFixture<LessonExercisesComponent> {
    const fixture = TestBed.createComponent(LessonExercisesComponent);
    fixture.detectChanges();
    // A student's visit also asks for the teacher's review: there is none.
    httpMock.match(r => REVIEW(r.url)).forEach(r => r.flush(null, { status: 204, statusText: 'No Content' }));
    return fixture;
  }

  /** The tokens as they stand: nothing a student does moves EXERCISE. */
  const tokens = { courseId: 'crs_1', lastUpdates: { SYLLABUS: 1, LESSON: 1, SUMMARY: 1, EXERCISE: 5, SUBMISSION: 7 } };

  it('a student sees Edit answers and Submitted on returning to the list after a submit', async () => {
    const first = open();
    // A first read may check the tokens (old code); the list itself must come from the network.
    const t = httpMock.match(r => TOKENS(r.url));
    t.forEach(r => r.flush(tokens));
    (await next(LIST)).flush(row(null));
    expect(await card(first)).toEqual(['Start', '']);
    first.destroy();
    await new Promise(r => setTimeout(r, 50)); // let any cache write land

    TestBed.inject(SubmissionService).submit('sub_1').subscribe();
    httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/v1/submissions/sub_1/submit')).flush({});

    const back = open();
    httpMock.match(r => TOKENS(r.url)).forEach(r => r.flush({ ...tokens, lastUpdates: { ...tokens.lastUpdates, SUBMISSION: 8 } }));
    (await next(LIST)).flush(row(SubmissionStatus.SUBMITTED));
    expect(await card(back)).toEqual(['Edit answers', 'Submitted']);
  });

  it('a student sees Continue and Draft after a first save, which moves no token', async () => {
    const first = open();
    httpMock.match(r => TOKENS(r.url)).forEach(r => r.flush(tokens));
    (await next(LIST)).flush(row(null));
    expect(await card(first)).toEqual(['Start', '']);
    first.destroy();
    await new Promise(r => setTimeout(r, 50));

    const back = open();
    httpMock.match(r => TOKENS(r.url)).forEach(r => r.flush(tokens));
    (await next(LIST)).flush(row(SubmissionStatus.DRAFT));
    expect(await card(back)).toEqual(['Continue', 'Draft']);
  });

  it('a student returning to the list after a failed submit sees the rows the server then gives', async () => {
    const first = open();
    httpMock.match(r => TOKENS(r.url)).forEach(r => r.flush(tokens));
    (await next(LIST)).flush(row(null));
    expect(await card(first)).toEqual(['Start', '']);
    first.destroy();
    await new Promise(r => setTimeout(r, 50)); // let any cache write land

    // The draft autosave moved no token; the submit fails and busts nothing.
    TestBed.inject(SubmissionService).submit('sub_1').subscribe({ error: () => undefined });
    httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/v1/submissions/sub_1/submit'))
      .flush({}, { status: 500, statusText: 'Server Error' });

    const back = open();
    httpMock.match(r => TOKENS(r.url)).forEach(r => r.flush(tokens));
    (await next(LIST)).flush(row(SubmissionStatus.DRAFT));
    expect(await card(back)).toEqual(['Continue', 'Draft']);
  });

  it('a teacher still reads the list through the cache: the second visit sends no list request', async () => {
    isTeacher.set(true);
    const first = open();
    (await next(TOKENS)).flush(tokens);
    (await next(LIST)).flush(row(null));
    expect(await card(first)).toEqual(['Start', '']);
    first.destroy();
    await new Promise(r => setTimeout(r, 50)); // the cache write lands

    const again = open();
    expect(await card(again)).toEqual(['Start', '']);
    httpMock.expectNone(r => LIST(r.url) || TOKENS(r.url)); // memoized tokens, entry served
  });
});

describe('LessonExercisesComponent the teacher\'s marks and review', () => {
  const REVIEW = { lessonId: 'les_1', content: 'Good work.\n\nRead <b>slowly</b>.' } as unknown as LessonReviewResponse;
  let listByLesson: jasmine.Spy;
  let myReview: jasmine.Spy;
  let lesson: WritableSignal<LessonResponse>;

  function open(
    rows: object[] = [], review: Observable<LessonReviewResponse | null> = of(null), teacher = false,
  ): ComponentFixture<LessonExercisesComponent> {
    listByLesson = jasmine.createSpy('listByLesson').and.returnValue(of(rows));
    myReview = jasmine.createSpy('myReview').and.returnValue(review);
    lesson = signal({ ...LESSON, exerciseCount: 1 });
    TestBed.configureTestingModule({
      imports: [LessonExercisesComponent],
      providers: [
        provideRouter([]),
        {
          provide: CourseLessonComponent,
          useValue: { lesson, lessonPrefix: signal(''), courseId: signal('crs_1'), isTeacher: signal(teacher) },
        },
        { provide: ExerciseService, useValue: { listByLesson } },
        { provide: ReviewService, useValue: { myReview } },
        {
          provide: ProgressService,
          useValue: jasmine.createSpyObj('ProgressService', ['markExercisesSubmitted', 'markLessonCompleted']),
        },
      ],
    });
    const fixture = TestBed.createComponent(LessonExercisesComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  }

  const row = (counts: object = {}, type = ExerciseType.TEXT_ANSWER) => ({
    id: 'ex_1', orderIndex: 0, title: 'One', type, settings: {}, questionCount: 6, mySubmissionStatus: null, ...counts,
  });
  const el = (f: ComponentFixture<LessonExercisesComponent>) => f.nativeElement as HTMLElement;
  const meta = (f: ComponentFixture<LessonExercisesComponent>) =>
    el(f).querySelector('.exercise-card__meta')?.textContent?.replace(/\s+/g, ' ').trim();

  it('asks for the marks on a student\'s read, and for the review', () => {
    open([row()]);
    expect(listByLesson).toHaveBeenCalledOnceWith('les_1', { expand: ['myMarks'] });
    expect(myReview).toHaveBeenCalledOnceWith('les_1');
  });

  it('asks a teacher\'s read for no marks and no review', () => {
    open([row()], of(REVIEW), true);
    expect(listByLesson).toHaveBeenCalledOnceWith('les_1', { courseId: 'crs_1' });
    expect(myReview).not.toHaveBeenCalled();
  });

  for (const [counts, type, expected] of [
    [{ myMarkedCount: 6, myRightCount: 4 }, ExerciseType.TEXT_ANSWER, 'Text Answer · 6 Questions · 4 of 6 right'],
    [{ myMarkedCount: 2, myRightCount: 0 }, ExerciseType.TEXT_ANSWER, 'Text Answer · 6 Questions · 0 of 6 right'],
    [{ myCommentCount: 1 }, ExerciseType.TEXT_ANSWER, 'Text Answer · 6 Questions · 1 comment'],
    [{ myMarkedCount: 3, myRightCount: 2, myCommentCount: 2 }, ExerciseType.TEXT_ANSWER, 'Text Answer · 6 Questions · 2 of 6 right · 2 comments'],
    [{ myMarkedCount: 0, myRightCount: 0, myCommentCount: 0 }, ExerciseType.TEXT_ANSWER, 'Text Answer · 6 Questions'],
    [{ myMarkedCount: 6, myRightCount: 6, myCommentCount: 1 }, ExerciseType.OPEN_ANSWER, 'Open answer · 6 of 6 right · 1 comment'],
  ] as const) {
    it(`reads "${expected}"`, () => {
      expect(meta(open([row(counts, type)]))).toBe(expected);
    });
  }

  it('shows the review above the list, as text with its line breaks', () => {
    const f = open([row()], of(REVIEW));
    const text = el(f).querySelector<HTMLElement>('.review-card__text')!;
    expect(el(f).querySelector('.review-card h2')?.textContent).toBe("Your teacher's review");
    expect(text.textContent).toBe(REVIEW.content);
    expect(text.querySelector('b')).toBeNull();
    expect(getComputedStyle(text).whiteSpace).toBe('pre-wrap');
    const list = el(f).querySelector('.exercise-list')!;
    expect(el(f).querySelector('.review-card')!.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no review card when there is none', () => {
    expect(el(open([row()])).querySelector('.review-card')).toBeNull();
  });

  it('shows nothing for a failed review read, and still the list', () => {
    const f = open([row()], throwError(() => new Error('down')));
    expect(el(f).querySelector('.review-card')).toBeNull();
    expect(el(f).querySelectorAll('.exercise-card').length).toBe(1);
  });

  it('drops a review that answers after the lesson changed', () => {
    const late = new Subject<LessonReviewResponse | null>();
    const f = open([row()], late);
    expect(el(f).querySelectorAll('.exercise-card').length).toBe(1);
    // The next lesson has no exercises, so it asks for no review of its own.
    lesson.set({ ...LESSON, id: 'les_2', exerciseCount: 0 });
    f.detectChanges();
    late.next(REVIEW);
    f.detectChanges();
    expect(el(f).querySelector('.review-card')).toBeNull();
  });
});
