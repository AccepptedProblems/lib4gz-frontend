import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExerciseAttemptComponent } from './exercise-attempt.component';
import { ExerciseResponse, ExerciseType, QuestionResponse, QuestionVisibility, SubmissionResponse } from '../../../shared/models';
import { environment } from '../../../../environments/environment';

const API = `${environment.apiUrl}/v1`;
const saveUrl = (exerciseId: string) => `${API}/exercises/${exerciseId}/submissions`;
const isSave = (req: { method: string; url: string }) => req.method === 'POST' && req.url.endsWith('/submissions');

function question(id: string, exerciseId: string, orderIndex: number): QuestionResponse {
  return {
    id, exerciseId, content: `Question ${id}`, orderIndex, meta: {},
    visibility: QuestionVisibility.VISIBLE, createdAt: 0, updatedAt: 0,
  };
}

function submission(id: string, exerciseId: string, answers: Record<string, string> = {}): SubmissionResponse {
  return {
    id, exerciseId, status: 'DRAFT', createdAt: 0, updatedAt: 0, submittedAt: null, approvedAt: null,
    answers: Object.entries(answers).map(([questionId, answer]) => ({
      id: `ans_${questionId}`, questionId, questionContent: '', answer, teacherComment: null, createdAt: 0, updatedAt: 0,
    })),
  } as unknown as SubmissionResponse;
}

function exercise(id: string, orderIndex: number, questions: QuestionResponse[], mySubmission: SubmissionResponse | null): ExerciseResponse {
  return {
    id, lessonId: 'les_1', title: `Exercise ${id}`, type: ExerciseType.TEXT_ANSWER, settings: {},
    orderIndex, createdAt: 0, updatedAt: 0, questions, mySubmission,
  };
}

/** The answers a save sent, as questionId -> answer. */
function body(req: TestRequest): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const a of req.request.body.answers) out[a.questionId] = a.answer;
  return out;
}

describe('ExerciseAttemptComponent saving', () => {
  let fixture: ComponentFixture<ExerciseAttemptComponent>;
  let component: ExerciseAttemptComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExerciseAttemptComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'crs_1', lessonId: 'les_1' })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  /**
   * Opens the screen on two exercises: ex_1 (q1, q2; a draft with q2 answered) and ex_2 (q3;
   * a draft with q3 answered only when `ex2Answered`). Call inside fakeAsync.
   */
  function load(ex2Answered = false): void {
    fixture = TestBed.createComponent(ExerciseAttemptComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(req => req.url === `${API}/lessons/les_1/exercises`).flush([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0), question('q2', 'ex_1', 1)], submission('sub_1', 'ex_1', { q2: 'kept' })),
      exercise('ex_2', 1, [question('q3', 'ex_2', 0)], ex2Answered ? submission('sub_2', 'ex_2', { q3: 'three' }) : null),
    ]);
    httpMock.expectOne(`${API}/lessons/les_1`).flush({ title: 'Lesson' });
    httpMock.expectOne(`${API}/courses/crs_1`).flush({ title: 'Course' });
    fixture.detectChanges();
  }

  it('sends no second save while one is in flight, then sends the answers typed meanwhile', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(first)).toEqual({ q1: 'a', q2: 'kept' });

    component.onTextChange('q1', 'ab');
    tick(2000);
    httpMock.expectNone(isSave);

    first.flush(submission('sub_1', 'ex_1'));
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    second.flush(submission('sub_1', 'ex_1'));
    expect(component.isDirty()).toBeFalse();
  }));

  it('stays unsaved when an answer is typed while a save is in flight, so Submit saves it first', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    tick(500);
    first.flush(submission('sub_1', 'ex_1'));
    expect(component.isDirty()).toBeTrue();

    component.handleSubmit();
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    expect(component.showSubmitDialog()).toBeFalse();
    second.flush(submission('sub_1', 'ex_1'));
    expect(component.showSubmitDialog()).toBeTrue();

    // The autosave asked for by 'ab' still runs when its two seconds are up.
    tick(1500);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
  }));

  it('shows the Submit dialog only after the save in flight has answered', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.handleSubmit();
    expect(component.showSubmitDialog()).toBeFalse();
    httpMock.expectNone(isSave);

    first.flush(submission('sub_1', 'ex_1'));
    expect(component.showSubmitDialog()).toBeTrue();
    httpMock.expectNone(isSave);
  }));

  it('saves the exercises one at a time on Submit, then shows the dialog', fakeAsync(() => {
    load(true);
    component.onTextChange('q1', 'a');
    component.handleSubmit();

    const first = httpMock.match(isSave);
    expect(first.length).toBe(1);
    expect(first[0].request.url).toBe(saveUrl('ex_1'));
    expect(body(first[0])).toEqual({ q1: 'a', q2: 'kept' });
    first[0].flush(submission('sub_1', 'ex_1'));

    const second = httpMock.expectOne(saveUrl('ex_2'));
    expect(body(second)).toEqual({ q3: 'three' });
    expect(component.showSubmitDialog()).toBeFalse();
    second.flush(submission('sub_2', 'ex_2'));
    expect(component.showSubmitDialog()).toBeTrue();
    expect(component.isDirty()).toBeFalse();

    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
  }));

  it('waits for the save in flight before saving the exercise it leaves, and keeps the next exercise unsaved', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');
    httpMock.expectNone(isSave);

    first.flush(submission('sub_1', 'ex_1'));
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    second.flush(submission('sub_1', 'ex_1'));
    // That save did not carry 'x', so its answer does not clear the flag.
    expect(component.isDirty()).toBeTrue();

    tick(2000);
    const third = httpMock.expectOne(saveUrl('ex_2'));
    expect(body(third)).toEqual({ q3: 'x' });
    third.flush(submission('sub_2', 'ex_2'));
    expect(component.isDirty()).toBeFalse();
    expect(component.submissionIds().get('ex_2')).toBe('sub_2');
  }));

  it('saves the exercise it leaves again when the save in flight fails, and never saves an exercise with no answer', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.switchExerciseTab(1);
    httpMock.expectNone(isSave);
    first.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'a', q2: 'kept' });
    second.flush(submission('sub_1', 'ex_1'));

    component.switchExerciseTab(0);
    httpMock.expectNone(isSave);
  }));

  it('Cancel waits for the save in flight, saves what was typed meanwhile, then asks', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    component.handleCancel();
    httpMock.expectNone(isSave);
    expect(component.showCancelDialog()).toBeFalse();

    first.flush(submission('sub_1', 'ex_1'));
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    expect(component.showCancelDialog()).toBeFalse();
    second.flush(submission('sub_1', 'ex_1'));
    expect(component.showCancelDialog()).toBeTrue();

    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
  }));

  it('Cancel with nothing unsaved leaves at once without a save', fakeAsync(() => {
    load();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.handleCancel();
    expect(navigate).toHaveBeenCalledWith(['/course', 'crs_1', 'lesson', 'les_1', 'exercises'], jasmine.anything());
    httpMock.expectNone(isSave);
    expect(component.showCancelDialog()).toBeFalse();
  }));

  it('leaves the page unsaved when a save fails, and the next save still goes out', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    tick(2000);
    first.flush({ errors: [{ reason: 'Conflict' }] }, { status: 409, statusText: 'Conflict' });
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    second.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    expect(component.isDirty()).toBeTrue();

    // Submit still saves first, and still shows its dialog when that save fails.
    component.handleSubmit();
    const third = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(third)).toEqual({ q1: 'ab', q2: 'kept' });
    third.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    expect(component.isDirty()).toBeTrue();
    expect(component.showSubmitDialog()).toBeTrue();
  }));

  it('saves an exercise left while a save was in flight even when a later save clears the flag first', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');
    tick(500);
    component.switchExerciseTab(0);
    component.onTextChange('q1', 'abc');
    httpMock.expectNone(isSave);

    // The tab switch's save of ex_1 runs with ex_1 active again, so it clears the flag.
    first.flush(submission('sub_1', 'ex_1'));
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'abc', q2: 'kept' });
    second.flush(submission('sub_1', 'ex_1'));

    // The page was dirty when ex_2 was left, so ex_2 is still saved.
    const third = httpMock.expectOne(saveUrl('ex_2'));
    expect(body(third)).toEqual({ q3: 'x' });
    third.flush(submission('sub_2', 'ex_2'));

    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    expect(component.isDirty()).toBeFalse();
    expect(component.submissionIds().get('ex_2')).toBe('sub_2');
  }));

  it('still sends a save in flight and a queued save after the page is left', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.onTextChange('q1', 'ab');
    component.switchExerciseTab(1);
    fixture.destroy();
    expect(first.cancelled).toBeFalse();

    first.flush(submission('sub_1', 'ex_1'));
    const second = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(second)).toEqual({ q1: 'ab', q2: 'kept' });
    second.flush(submission('sub_1', 'ex_1'));
  }));

  it('a queued Cancel does not navigate once the page is left', fakeAsync(() => {
    load();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));

    component.handleCancel();
    fixture.destroy();
    first.flush(submission('sub_1', 'ex_1'));
    expect(navigate).not.toHaveBeenCalled();
    httpMock.expectNone(isSave);
  }));
});
