import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExerciseAttemptComponent } from './exercise-attempt.component';
import { AuthService, ProgressService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { ExerciseResponse, ExerciseType, QuestionResponse, QuestionVisibility, SubmissionResponse, SubmissionStatus } from '../../../shared/models';
import { environment } from '../../../../environments/environment';

const API = `${environment.apiUrl}/v1`;
const saveUrl = (exerciseId: string) => `${API}/exercises/${exerciseId}/submissions`;
const isSave = (req: { method: string; url: string }) => req.method === 'POST' && req.url.endsWith('/submissions');
const submitUrl = (submissionId: string) => `${API}/submissions/${submissionId}/submit`;
const isSubmit = (req: { method: string; url: string }) => req.method === 'POST' && req.url.endsWith('/submit');

function question(id: string, exerciseId: string, orderIndex: number, options?: string[]): QuestionResponse {
  return {
    id, exerciseId, content: `Question ${id}`, orderIndex, meta: options ? { options } : {},
    visibility: QuestionVisibility.VISIBLE, createdAt: 0, updatedAt: 0,
  };
}

function submission(
  id: string, exerciseId: string, answers: Record<string, string> = {}, status: SubmissionStatus = SubmissionStatus.DRAFT,
): SubmissionResponse {
  return {
    id, exerciseId, status, createdAt: 0, updatedAt: 0, submittedAt: null, approvedAt: null,
    answers: Object.entries(answers).map(([questionId, answer]) => ({
      id: `ans_${questionId}`, questionId, questionContent: '', answer, teacherComment: null, createdAt: 0, updatedAt: 0,
    })),
  } as unknown as SubmissionResponse;
}

function exercise(
  id: string, orderIndex: number, questions: QuestionResponse[], mySubmission: SubmissionResponse | null,
  type: ExerciseType = ExerciseType.TEXT_ANSWER,
): ExerciseResponse {
  return {
    id, lessonId: 'les_1', title: `Exercise ${id}`, type, settings: {},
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

    // Submit still saves first, and opens no dialog when that save fails.
    component.handleSubmit();
    const third = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(third)).toEqual({ q1: 'ab', q2: 'kept' });
    third.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    expect(component.isDirty()).toBeTrue();
    expect(component.showSubmitDialog()).toBeFalse();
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

describe('ExerciseAttemptComponent failed saves', () => {
  const NOT_SUBMITTED = 'Your answers could not be saved, so nothing was submitted. Check your connection and try again.';
  const fail = (req: TestRequest) =>
    req.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });

  let fixture: ComponentFixture<ExerciseAttemptComponent>;
  let component: ExerciseAttemptComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;
  let toastError: jasmine.Spy;
  let navigate: jasmine.Spy;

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
    toastError = spyOn(TestBed.inject(ToastService), 'error');
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => httpMock.verify());

  /** ex_1 (q1, q2; a draft with q2 answered) and ex_2 (q3, no submission). Call inside fakeAsync. */
  function load(): void {
    fixture = TestBed.createComponent(ExerciseAttemptComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
    httpMock.expectOne(req => req.url === `${API}/lessons/les_1/exercises`).flush([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0), question('q2', 'ex_1', 1)], submission('sub_1', 'ex_1', { q2: 'kept' })),
      exercise('ex_2', 1, [question('q3', 'ex_2', 0)], null),
    ]);
    httpMock.expectOne(`${API}/lessons/les_1`).flush({ title: 'Lesson' });
    httpMock.expectOne(`${API}/courses/crs_1`).flush({ title: 'Course' });
    fixture.detectChanges();
  }

  /** The footer's save line, as shown. */
  const saveLine = () => {
    fixture.detectChanges();
    return el.querySelector('.save-state')?.textContent?.trim() ?? null;
  };
  const retryButton = () => {
    fixture.detectChanges();
    const host = Array.from(el.querySelectorAll('lib-button')).find(b => b.textContent?.trim() === 'Retry');
    return host?.querySelector('button') ?? null;
  };
  const dialogText = () => {
    fixture.detectChanges();
    return el.querySelector('lib-dialog[confirmLabel="Leave"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  };

  /** Types into q1, lets the autosave go out and fails it. */
  function failFirstSave(text = 'a'): void {
    component.onTextChange('q1', text);
    tick(2000);
    fail(httpMock.expectOne(saveUrl('ex_1')));
  }

  it('says nothing on a page where nothing was saved, then Saving while a save is out', fakeAsync(() => {
    load();
    expect(saveLine()).toBe('');
    component.onTextChange('q1', 'a');
    expect(saveLine()).toBe('');
    tick(2000);
    const save = httpMock.expectOne(saveUrl('ex_1'));
    expect(saveLine()).toBe('Saving…');
    save.flush(submission('sub_1', 'ex_1'));
    expect(saveLine()).toBe('Saved');
    expect(el.querySelector('.save-state')!.getAttribute('role')).toBe('status');
  }));

  it('a failed save shows Not saved and Retry, is not sent again by itself, and Retry sends it again until Saved', fakeAsync(() => {
    load();
    failFirstSave();
    expect(saveLine()).toBe('Not saved');
    expect(retryButton()).not.toBeNull();
    expect(component.failedSaves().has('ex_1')).toBeTrue();

    tick(2000);
    httpMock.expectNone(isSave);

    retryButton()!.click();
    const retry = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(retry)).toEqual({ q1: 'a', q2: 'kept' });
    expect(saveLine()).toBe('Saving…');
    expect(retryButton()).toBeNull();
    retry.flush(submission('sub_1', 'ex_1'));
    expect(saveLine()).toBe('Saved');
    expect(retryButton()).toBeNull();
    expect(component.failedSaves().size).toBe(0);
  }));

  it('Retry pressed twice, or while a save is out, sends one save', fakeAsync(() => {
    load();
    failFirstSave();
    component.retrySave();
    component.retrySave();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    httpMock.expectNone(isSave);

    // The page says Saved only once the latest edit is saved.
    component.onTextChange('q1', 'ab');
    expect(saveLine()).toBe('');
    tick(2000);
    const save = httpMock.expectOne(saveUrl('ex_1'));
    component.retrySave();
    save.flush(submission('sub_1', 'ex_1'));
    httpMock.expectNone(isSave);
    expect(saveLine()).toBe('Saved');
  }));

  it('a save that fails, then succeeds on Retry while new edits arrive, is Saved only once those edits are saved', fakeAsync(() => {
    load();
    failFirstSave();
    component.retrySave();
    const retry = httpMock.expectOne(saveUrl('ex_1'));
    component.onTextChange('q1', 'ab');
    retry.flush(submission('sub_1', 'ex_1'));
    expect(component.failedSaves().size).toBe(0);
    expect(saveLine()).toBe('');

    tick(2000);
    const autosave = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(autosave)).toEqual({ q1: 'ab', q2: 'kept' });
    autosave.flush(submission('sub_1', 'ex_1'));
    expect(saveLine()).toBe('Saved');
  }));

  it('Submit after a failed save tries again, opens no dialog, calls submit zero times and says so', fakeAsync(() => {
    load();
    failFirstSave();
    component.handleSubmit();
    fail(httpMock.expectOne(saveUrl('ex_1')));
    expect(component.showSubmitDialog()).toBeFalse();
    expect(toastError).toHaveBeenCalledOnceWith(NOT_SUBMITTED);
    httpMock.expectNone(isSubmit);
    expect(saveLine()).toBe('Not saved');

    // Once the save works, Submit opens its dialog.
    component.handleSubmit();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    expect(component.showSubmitDialog()).toBeTrue();
    expect(toastError).toHaveBeenCalledTimes(1);
  }));

  it('Submit saves an exercise whose earlier save failed even when the dirty flag is clear', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    component.switchExerciseTab(1);
    // The switch saves ex_1 at once; it fails after the student has moved to ex_2.
    fail(httpMock.expectOne(saveUrl('ex_1')));
    component.onTextChange('q3', 'x');
    tick(2000);
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(component.isDirty()).toBeFalse();
    expect(saveLine()).toBe('Not saved');

    component.handleSubmit();
    const resave = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(resave)).toEqual({ q1: 'a', q2: 'kept' });
    resave.flush(submission('sub_1', 'ex_1'));
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(component.showSubmitDialog()).toBeTrue();

    component.confirmSubmit();
    const submits = httpMock.match(isSubmit).map(r => r.request.url).sort();
    expect(submits).toEqual([submitUrl('sub_1'), submitUrl('sub_2')]);
  }));

  it('Submit while a save is out waits for it, and when its saves partly fail sends every save and submits nothing', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');
    component.handleSubmit();
    httpMock.expectNone(saveUrl('ex_2'));

    fail(first);
    // The tab switch's save of ex_1 (dirty again after the failure), then Submit's saves of both.
    fail(httpMock.expectOne(saveUrl('ex_1')));
    expect(saveLine()).toBe('Saving…');
    fail(httpMock.expectOne(saveUrl('ex_1')));
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(component.showSubmitDialog()).toBeFalse();
    expect(toastError).toHaveBeenCalledOnceWith(NOT_SUBMITTED);
    expect(component.failedSaves()).toEqual(new Set(['ex_1']));
    expect(saveLine()).toBe('Not saved');
    httpMock.expectNone(isSubmit);

    tick(2000);
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(saveLine()).toBe('Not saved');
  }));

  it('stays Saving through several queued saves and ends neither saving nor dirty', fakeAsync(() => {
    load();
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');
    component.switchExerciseTab(0);
    component.onTextChange('q1', 'a');
    component.handleSubmit();
    expect(saveLine()).toBe('Saving…');
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(saveLine()).toBe('Saving…');
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    expect(saveLine()).toBe('Saving…');
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(saveLine()).toBe('Saved');
    expect(component.saveState()).toBe('saved');
    expect(component.showSubmitDialog()).toBeTrue();

    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    expect(component.saveState()).toBe('saved');
  }));

  it('Cancel after a failed save saves again, and when that fails says the changes are lost', fakeAsync(() => {
    load();
    failFirstSave();
    component.handleCancel();
    fail(httpMock.expectOne(saveUrl('ex_1')));
    expect(component.showCancelDialog()).toBeTrue();
    const text = dialogText();
    expect(text).toContain('Leave without saving?');
    expect(text).toContain('Your latest changes could not be saved. If you leave now, those changes are lost.');
    expect(text).not.toContain('saved as a draft');
    expect(navigate).not.toHaveBeenCalled();
  }));

  it('Cancel after a failed save shows today\'s text when its own save works, and after a good save', fakeAsync(() => {
    load();
    failFirstSave();
    component.handleCancel();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    expect(component.showCancelDialog()).toBeTrue();
    let text = dialogText();
    expect(text).toContain('Leave Exercise?');
    expect(text).toContain('Your progress has been saved as a draft.');
    expect(text).not.toContain('Leave without saving?');
    component.dismissCancelDialog();

    component.onTextChange('q1', 'ab');
    component.handleCancel();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    text = dialogText();
    expect(text).toContain('Leave Exercise?');
    expect(text).toContain('Your progress has been saved as a draft.');

    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
  }));

  it('saves that answer after the page is left still go out, throw nothing and show nothing', fakeAsync(() => {
    load();
    component.onTextChange('q1', 'a');
    tick(2000);
    const first = httpMock.expectOne(saveUrl('ex_1'));
    component.handleSubmit();
    fixture.destroy();

    fail(first);
    fail(httpMock.expectOne(saveUrl('ex_1')));
    expect(toastError).not.toHaveBeenCalled();
    expect(component.showSubmitDialog()).toBeFalse();
    expect(component.saveState()).toBe('failed');
    httpMock.expectNone(isSave);
    httpMock.expectNone(isSubmit);
  }));
});

describe('ExerciseAttemptComponent handed-in and approved work', () => {
  const APPROVED_LINE = 'Approved by your teacher. These answers can no longer be changed.';
  const HANDED_IN_LINE = 'You already handed this in. Any change you make here replaces those answers.';

  let fixture: ComponentFixture<ExerciseAttemptComponent>;
  let component: ExerciseAttemptComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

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
    // Fast Fill shows only to a teacher; let it show so its hiding on a locked tab can be seen.
    spyOn(TestBed.inject(AuthService), 'hasRole').and.returnValue(true);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => httpMock.verify());

  /** Opens the screen on the given exercises. Call inside fakeAsync. */
  function load(exercises: ExerciseResponse[]): void {
    fixture = TestBed.createComponent(ExerciseAttemptComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
    httpMock.expectOne(req => req.url === `${API}/lessons/les_1/exercises`).flush(exercises);
    httpMock.expectOne(`${API}/lessons/les_1`).flush({ title: 'Lesson' });
    httpMock.expectOne(`${API}/courses/crs_1`).flush({ title: 'Course' });
    fixture.detectChanges();
  }

  const statusLine = () => el.querySelector('.exercise-status')?.textContent?.trim() ?? null;
  const buttonTexts = () => Array.from(el.querySelectorAll('lib-button')).map(b => b.textContent?.trim());

  /** ex_1: approved, text, q1 answered. ex_2: a draft, text, q3 answered. */
  function loadApprovedAndDraft(): void {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0)], submission('sub_1', 'ex_1', { q1: 'approved' }, SubmissionStatus.APPROVED)),
      exercise('ex_2', 1, [question('q3', 'ex_2', 0)], submission('sub_2', 'ex_2', { q3: 'three' })),
    ]);
  }

  it('disables a locked exercise\'s inputs and says it is approved', fakeAsync(() => {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0)], submission('sub_1', 'ex_1', { q1: 'approved' }, SubmissionStatus.APPROVED)),
      exercise('ex_2', 1, [question('q2', 'ex_2', 0, ['yes', 'no'])],
        submission('sub_2', 'ex_2', { q2: 'yes' }, SubmissionStatus.APPROVED), ExerciseType.MULTIPLE_CHOICE),
    ]);
    const textareas = el.querySelectorAll<HTMLTextAreaElement>('textarea');
    expect(textareas.length).toBe(1);
    expect(textareas[0].disabled).toBeTrue();
    expect(statusLine()).toBe(APPROVED_LINE);
    expect(el.querySelector('.fast-fill-btn')).toBeNull();

    component.switchExerciseTab(1);
    fixture.detectChanges();
    const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.length).toBe(2);
    radios.forEach(r => expect(r.disabled).toBeTrue());
    expect(statusLine()).toBe(APPROVED_LINE);
    httpMock.expectNone(isSave);
  }));

  it('updateAnswer and Fast Fill on a locked exercise change nothing and send no save', fakeAsync(() => {
    loadApprovedAndDraft();
    component.onTextChange('q1', 'changed');
    tick(2000);
    httpMock.expectNone(isSave);
    expect(component.getAnswer('q1')).toBe('approved');
    expect(component.isDirty()).toBeFalse();

    component.parsedAnswers.set(['pasted']);
    component.confirmFastFill();
    tick(2000);
    httpMock.expectNone(isSave);
    expect(component.getAnswer('q1')).toBe('approved');

    // The draft's tab still has Fast Fill and still saves; leaving the locked tab saves nothing.
    component.switchExerciseTab(1);
    fixture.detectChanges();
    expect(el.querySelector('.fast-fill-btn')).not.toBeNull();
    expect(statusLine()).toBeNull();
    component.onTextChange('q3', 'x');
    component.switchExerciseTab(0);
    const save = httpMock.expectOne(saveUrl('ex_2'));
    expect(body(save)).toEqual({ q3: 'x' });
    save.flush(submission('sub_2', 'ex_2'));
    component.switchExerciseTab(1);
    tick(2000);
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    httpMock.expectNone(saveUrl('ex_1'));
  }));

  it('Submit with one approved and one draft saves and submits only the draft, and counts both as done', fakeAsync(() => {
    const progress = TestBed.inject(ProgressService);
    const marked = spyOn(progress, 'markExercisesSubmitted');
    const completed = spyOn(progress, 'markLessonCompleted');
    loadApprovedAndDraft();
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');

    component.handleSubmit();
    const save = httpMock.expectOne(saveUrl('ex_2'));
    httpMock.expectNone(saveUrl('ex_1'));
    save.flush(submission('sub_2', 'ex_2'));
    expect(component.showSubmitDialog()).toBeTrue();

    component.confirmSubmit();
    const submits = httpMock.match(isSubmit);
    expect(submits.length).toBe(1);
    expect(submits[0].request.url).toBe(submitUrl('sub_2'));
    submits[0].flush(submission('sub_2', 'ex_2', {}, SubmissionStatus.SUBMITTED));
    expect(marked).toHaveBeenCalledWith('crs_1', 'les_1', ['ex_1', 'ex_2']);
    expect(completed).toHaveBeenCalledWith('crs_1', 'les_1');

    // The autosave asked for by 'x' still runs when its two seconds are up.
    tick(2000);
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
  }));

  it('says a handed-in exercise was handed in, keeps it editable, saves and submits it', fakeAsync(() => {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0)], submission('sub_1', 'ex_1', { q1: 'old' }, SubmissionStatus.SUBMITTED)),
    ]);
    expect(statusLine()).toBe(HANDED_IN_LINE);
    expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeFalse();
    expect(el.querySelector('.fast-fill-btn')).not.toBeNull();
    expect(buttonTexts().filter(t => t === 'Submit').length).toBe(2);

    component.onTextChange('q1', 'new');
    tick(2000);
    const save = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(save)).toEqual({ q1: 'new' });
    save.flush(submission('sub_1', 'ex_1', { q1: 'new' }, SubmissionStatus.SUBMITTED));

    component.handleSubmit();
    component.confirmSubmit();
    httpMock.expectOne(submitUrl('sub_1')).flush(submission('sub_1', 'ex_1', {}, SubmissionStatus.SUBMITTED));
  }));

  it('treats work sent back for revision as before: no line, editable, saved and submitted', fakeAsync(() => {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0)], submission('sub_1', 'ex_1', { q1: 'old' }, SubmissionStatus.NEEDS_REVISION)),
    ]);
    expect(statusLine()).toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeFalse();

    component.onTextChange('q1', 'new');
    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1', { q1: 'new' }, SubmissionStatus.NEEDS_REVISION));
    component.handleSubmit();
    component.confirmSubmit();
    httpMock.expectOne(submitUrl('sub_1')).flush(submission('sub_1', 'ex_1', {}, SubmissionStatus.SUBMITTED));
  }));

  it('never puts a locked exercise in the failed set, and Submit saves only the failing draft', fakeAsync(() => {
    loadApprovedAndDraft();
    component.switchExerciseTab(1);
    component.onTextChange('q3', 'x');
    tick(2000);
    httpMock.expectOne(saveUrl('ex_2')).flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    expect(component.failedSaves()).toEqual(new Set(['ex_2']));

    component.retrySave();
    httpMock.expectNone(saveUrl('ex_1'));
    httpMock.expectOne(saveUrl('ex_2')).flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });
    component.handleSubmit();
    httpMock.expectNone(saveUrl('ex_1'));
    httpMock.expectOne(saveUrl('ex_2')).flush(submission('sub_2', 'ex_2'));
    expect(component.failedSaves().size).toBe(0);
    expect(component.showSubmitDialog()).toBeTrue();
  }));

  it('renders no Submit button and a Back button when every exercise is approved', fakeAsync(() => {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0)], submission('sub_1', 'ex_1', { q1: 'a' }, SubmissionStatus.APPROVED)),
      exercise('ex_2', 1, [question('q2', 'ex_2', 0)], submission('sub_2', 'ex_2', { q2: 'b' }, SubmissionStatus.APPROVED)),
    ]);
    const texts = buttonTexts();
    expect(texts).not.toContain('Submit');
    expect(texts).toContain('Back');
    expect(texts).not.toContain('Cancel');

    // Back leaves at once: nothing is dirty and nothing is saved.
    component.handleCancel();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalled();
    expect(component.showCancelDialog()).toBeFalse();
    httpMock.expectNone(isSave);
    httpMock.expectNone(isSubmit);
  }));
});
