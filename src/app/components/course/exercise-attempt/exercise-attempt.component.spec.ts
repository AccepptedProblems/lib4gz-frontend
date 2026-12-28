import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExerciseAttemptComponent } from './exercise-attempt.component';
import { AuthService, ProgressService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import {
  AttachmentResponse, ExerciseResponse, ExerciseType, QuestionResponse, QuestionVisibility, SubmissionResponse, SubmissionStatus,
} from '../../../shared/models';
import { ShrinkImageError } from '../../../shared/utils/shrink-image';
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
    fixture.detectChanges();
  }

  /** The header's save line, as shown. */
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

  it('has a tab for each exercise, and a click on one opens its exercise', fakeAsync(() => {
    loadApprovedAndDraft();
    const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const panel = () => el.querySelector('[role="tabpanel"]')!;
    expect(tabs.map(tab => tab.textContent!.trim())).toEqual(['Exercise 1', 'Exercise 2']);
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs[0].id);

    tabs[1].click();
    fixture.detectChanges();
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(tabs[1].getAttribute('aria-controls')).toBe(panel().id);
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs[1].id);
    expect(el.querySelector('.exercise-title')!.textContent).toContain('Exercise ex_2');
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
    expect(buttonTexts().filter(t => t === 'Submit').length).toBe(1);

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

describe('ExerciseAttemptComponent options and teacher remarks', () => {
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
    fixture.detectChanges();
  }

  const choice = (options: unknown[]): ExerciseResponse => exercise(
    'ex_1', 0, [{ ...question('q1', 'ex_1', 0), meta: { options } }], submission('sub_1', 'ex_1'), ExerciseType.MULTIPLE_CHOICE,
  );

  /** A submission whose answers carry the given marks and comments. */
  function remarked(
    remarks: Record<string, { mark?: 'RIGHT' | 'WRONG'; teacherComment?: string }>,
    status: SubmissionStatus = SubmissionStatus.SUBMITTED,
  ): SubmissionResponse {
    const sub = submission('sub_1', 'ex_1', Object.fromEntries(Object.keys(remarks).map(id => [id, 'mine'])), status);
    return { ...sub, answers: sub.answers!.map(a => ({ ...a, ...remarks[a.questionId] })) };
  }

  const optionTexts = () => Array.from(el.querySelectorAll('.mc-option-text')).map(o => o.textContent?.trim());
  const reviews = () => Array.from(el.querySelectorAll('.answer-review'));
  const badge = (review: Element) => review.querySelector('lib-badge')?.textContent?.trim() ?? null;

  for (const [shape, options] of [
    ['{ text }', [{ text: 'yes' }, { text: 'no' }]],
    ['{ text, isCorrect }', [{ text: 'yes', isCorrect: true }, { text: 'no', isCorrect: false }]],
  ] as const) {
    it(`shows options given as ${shape} and saves the picked text`, fakeAsync(() => {
      load([choice([...options])]);
      expect(optionTexts()).toEqual(['yes', 'no']);
      el.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
      tick(2000);
      const save = httpMock.expectOne(saveUrl('ex_1'));
      expect(body(save)).toEqual({ q1: 'no' });
      save.flush(submission('sub_1', 'ex_1'));
    }));
  }

  it('shows a plain string option as itself and leaves out what has no text', fakeAsync(() => {
    load([choice(['plain', null, {}, { text: 3 }, { text: 'kept' }])]);
    expect(optionTexts()).toEqual(['plain', 'kept']);
  }));

  it('shows a Right mark, a Wrong mark and a comment as text with its line break, and nothing where there is neither', fakeAsync(() => {
    load([exercise(
      'ex_1', 0,
      [question('q1', 'ex_1', 0), question('q2', 'ex_1', 1), question('q3', 'ex_1', 2), question('q4', 'ex_1', 3)],
      remarked({ q1: { mark: 'RIGHT' }, q2: { mark: 'WRONG' }, q3: { teacherComment: 'First <b>line</b>\nSecond' }, q4: { teacherComment: '  ' } }),
    )]);
    const cards = Array.from(el.querySelectorAll('.question-card'));
    expect(cards.map(c => c.querySelectorAll('.answer-review').length)).toEqual([1, 1, 1, 0]);
    expect(reviews().map(badge)).toEqual(['Right', 'Wrong', null]);
    const comment = el.querySelector<HTMLElement>('.answer-review__comment')!;
    expect(comment.textContent).toBe('First <b>line</b>\nSecond');
    expect(comment.querySelector('b')).toBeNull();
    expect(getComputedStyle(comment).whiteSpace).toBe('pre-wrap');
    expect(reviews()[2].textContent).toContain("Your teacher's comment");
  }));

  it('keeps the comment after the answer changes', fakeAsync(() => {
    load([exercise('ex_1', 0, [question('q1', 'ex_1', 0)], remarked({ q1: { teacherComment: 'Look again.' } }))]);
    component.onTextChange('q1', 'changed');
    fixture.detectChanges();
    expect(el.querySelector('.answer-review__comment')?.textContent).toBe('Look again.');
    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    fixture.detectChanges();
    expect(el.querySelector('.answer-review__comment')?.textContent).toBe('Look again.');
  }));

  it('shows an open answer\'s mark and comment under its photos', fakeAsync(() => {
    const sub = remarked({ qa: { mark: 'RIGHT', teacherComment: 'Nice.' } });
    sub.attachments = [{ id: 'p1', url: 'data:,' } as unknown as AttachmentResponse];
    load([exercise('ex_1', 0, [question('qa', 'ex_1', 0)], sub, ExerciseType.OPEN_ANSWER)]);
    expect(reviews().length).toBe(1);
    expect(badge(reviews()[0])).toBe('Right');
    expect(el.querySelector('.answer-review__comment')?.textContent).toBe('Nice.');
    expect(el.querySelector('.photos')!.compareDocumentPosition(reviews()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }));

  it('shows the mark and comment on an approved exercise', fakeAsync(() => {
    load([exercise('ex_1', 0, [question('q1', 'ex_1', 0)],
      remarked({ q1: { mark: 'WRONG', teacherComment: 'See the text.' } }, SubmissionStatus.APPROVED))]);
    expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeTrue();
    expect(badge(reviews()[0])).toBe('Wrong');
    expect(el.querySelector('.answer-review__comment')?.textContent).toBe('See the text.');
  }));
});

describe('ExerciseAttemptComponent open answer and photos', () => {
  const NOT_A_PHOTO = 'This file is not a photo. Only photos can be uploaded.';
  const uploadUrl = (exerciseId: string) => `${API}/exercises/${exerciseId}/attachments`;
  const isUpload = (req: { method: string; url: string }) => req.method === 'POST' && req.url.endsWith('/attachments');
  const removeUrl = (attachmentId: string) => `${API}/attachments/${attachmentId}`;

  let fixture: ComponentFixture<ExerciseAttemptComponent>;
  let component: ExerciseAttemptComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;
  let toastError: jasmine.Spy;
  let toastWarning: jasmine.Spy;
  let shrink: jasmine.Spy;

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
    toastWarning = spyOn(TestBed.inject(ToastService), 'warning');
    // Fast Fill shows only to a teacher; let it show so its hiding on this tab can be seen.
    spyOn(TestBed.inject(AuthService), 'hasRole').and.returnValue(true);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => httpMock.verify());

  function attachment(id: string, createdAt = 0): AttachmentResponse {
    return {
      id, kind: 'IMAGE', contentType: 'image/jpeg', sizeBytes: 10, url: `https://photos.test/${id}.jpg`,
      urlExpiresAt: 0, createdAt,
    };
  }

  /** An Open answer exercise: one built-in question `qa_<id>` whose content is the title. */
  function openAnswer(
    id: string, orderIndex: number, mySubmission: SubmissionResponse | null, allowPhotos = true,
  ): ExerciseResponse {
    const ex = exercise(id, orderIndex, [], mySubmission, ExerciseType.OPEN_ANSWER);
    ex.questions = [{ ...question(`qa_${id}`, id, 0), content: ex.title }];
    ex.settings = { allowPhotos };
    return ex;
  }

  function withPhotos(sub: SubmissionResponse, ...ids: string[]): SubmissionResponse {
    return { ...sub, attachments: ids.map((id, i) => attachment(id, i)) };
  }

  const photo = (name: string) => new File(['picked'], name, { type: 'image/jpeg' });
  const uploaded = (req: TestRequest, id: string, submissionId = 'sub_1') =>
    req.flush({ submissionId, attachment: attachment(id, 100) }, { status: 201, statusText: 'Created' });
  const partName = (req: TestRequest) => ((req.request.body as FormData).get('file') as File).name;

  /** Opens the screen on the given exercises with the shrinking stood in for. Call inside fakeAsync. */
  function load(exercises: ExerciseResponse[]): void {
    fixture = TestBed.createComponent(ExerciseAttemptComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    shrink = jasmine.createSpy('shrink').and.callFake(() => Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' })));
    (component as unknown as { shrink: unknown }).shrink = shrink;
    fixture.detectChanges();
    httpMock.expectOne(req => req.url === `${API}/lessons/les_1/exercises`).flush(exercises);
    httpMock.expectOne(`${API}/lessons/les_1`).flush({ title: 'Lesson' });
    fixture.detectChanges();
  }

  const render = () => fixture.detectChanges();
  const text = () => {
    render();
    return el.textContent?.replace(/\s+/g, ' ') ?? '';
  };

  it('shows the title, one text box with no question line, the photo area and no Fast Fill', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    expect(el.querySelector('.exercise-title')!.textContent).toContain('Exercise ex_1');
    expect(el.querySelectorAll('textarea').length).toBe(1);
    expect(el.querySelector('.question-number')).toBeNull();
    expect(el.querySelector('.question-content')).toBeNull();
    expect(el.querySelector('.fast-fill-btn')).toBeNull();
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.getAttribute('accept')).toBe('image/*,.heic,.heif');
    expect(input.multiple).toBeTrue();
    expect(text()).toContain('Add photos');

    component.onTextChange('qa_ex_1', 'my answer');
    tick(2000);
    const save = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(save)).toEqual({ qa_ex_1: 'my answer' });
    save.flush(submission('sub_1', 'ex_1', { qa_ex_1: 'my answer' }));
  }));

  it('keeps the line breaks and indents of a title', fakeAsync(() => {
    const ex = openAnswer('ex_1', 0, null);
    ex.title = 'Describe three songs.\n\n- Link 1:\n   Notes';
    load([ex]);
    const title = el.querySelector<HTMLElement>('.exercise-title')!;
    expect(title.textContent).toBe(ex.title);
    expect(getComputedStyle(title).whiteSpace).toBe('pre-wrap');
  }));

  it('with no submission, sends one draft save through the queue for several photos and uploads only after its answer', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    component.addPhotos([photo('a.jpg'), photo('b.png')]);
    expect(text()).toContain('Preparing');
    tick();

    const draft = httpMock.expectOne(saveUrl('ex_1'));
    expect(draft.request.body).toEqual({ answers: [] });
    httpMock.expectNone(isUpload);
    draft.flush(submission('sub_1', 'ex_1'));
    expect(component.submissionIds().get('ex_1')).toBe('sub_1');

    const uploads = httpMock.match(isUpload);
    expect(uploads.map(partName)).toEqual(['a.jpg', 'b.png']);
    expect(uploads.every(u => u.request.url === uploadUrl('ex_1'))).toBeTrue();
    uploads[0].event({ type: HttpEventType.UploadProgress, loaded: 40, total: 100 });
    expect(component.photoTiles()[0]).toEqual(jasmine.objectContaining({ state: 'uploading', progress: 40 }));
    expect(text()).toContain('40%');
    uploaded(uploads[0], 'att_a');
    uploaded(uploads[1], 'att_b');
    expect(component.photoTiles().length).toBe(0);
    expect(component.activePhotos().map(p => p.id)).toEqual(['att_a', 'att_b']);
    render();
    expect(el.querySelectorAll('img.photo-img').length).toBe(2);
    httpMock.expectNone(isSave);
  }));

  it('takes the submission from a text save already in flight and creates no second one', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    component.onTextChange('qa_ex_1', 'hello');
    tick(2000);
    const textSave = httpMock.expectOne(saveUrl('ex_1'));
    component.addPhotos([photo('a.jpg'), photo('b.jpg')]);
    tick();
    httpMock.expectNone(isUpload);
    httpMock.expectNone(isSave);

    textSave.flush(submission('sub_1', 'ex_1', { qa_ex_1: 'hello' }));
    httpMock.expectNone(isSave);
    const uploads = httpMock.match(isUpload);
    expect(uploads.length).toBe(2);
    uploaded(uploads[0], 'att_a');
    uploaded(uploads[1], 'att_b');
  }));

  it('uploads at most two at a time, in the order picked', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1'))]);
    component.addPhotos([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
    tick();
    const first = httpMock.match(isUpload);
    expect(first.map(partName)).toEqual(['a.jpg', 'b.jpg']);
    expect(shrink).toHaveBeenCalledTimes(2);
    expect(component.photoTiles()[2].state).toBe('preparing');

    uploaded(first[1], 'att_b');
    tick();
    const third = httpMock.expectOne(uploadUrl('ex_1'));
    expect(partName(third)).toBe('c.jpg');
    uploaded(first[0], 'att_a');
    uploaded(third, 'att_c');
    httpMock.expectNone(isSave);
  }));

  it('never puts an upload in the save queue: a text save goes out during an upload, and an upload during a text save', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1'))]);
    component.addPhotos([photo('a.jpg')]);
    tick();
    const upload = httpMock.expectOne(uploadUrl('ex_1'));

    component.onTextChange('qa_ex_1', 'typed');
    tick(2000);
    const save = httpMock.expectOne(saveUrl('ex_1'));
    expect(body(save)).toEqual({ qa_ex_1: 'typed' });

    // The queue is busy with that save; a new photo still starts its upload at once.
    component.addPhotos([photo('b.jpg')]);
    tick();
    const second = httpMock.expectOne(uploadUrl('ex_1'));
    expect(partName(second)).toBe('b.jpg');

    save.flush(submission('sub_1', 'ex_1', { qa_ex_1: 'typed' }));
    uploaded(upload, 'att_a');
    uploaded(second, 'att_b');
  }));

  it('hands in an exercise that has only a photo', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    expect(component.answeredCount()).toBe(0);
    component.addPhotos([photo('a.jpg')]);
    tick();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1'));
    uploaded(httpMock.expectOne(uploadUrl('ex_1')), 'att_a');
    expect(component.answeredCount()).toBe(1);
    expect(component.unansweredByExercise()).toEqual([]);

    component.handleSubmit();
    httpMock.expectNone(isSave);
    expect(component.showSubmitDialog()).toBeTrue();
    expect(text()).toContain('You have answered all 1 questions.');
    component.confirmSubmit();
    httpMock.expectOne(submitUrl('sub_1')).flush(submission('sub_1', 'ex_1', {}, SubmissionStatus.SUBMITTED));
  }));

  it('a photo picked while the Submit dialog is open stops its confirm: nothing is submitted', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1', { qa_ex_1: 'text' }))]);
    component.handleSubmit();
    expect(component.showSubmitDialog()).toBeTrue();

    component.addPhotos([photo('a.jpg')]);
    component.confirmSubmit();
    expect(toastWarning).toHaveBeenCalledOnceWith('Photos are still uploading.');
    expect(component.showSubmitDialog()).toBeFalse();
    expect(component.isSubmitting()).toBeFalse();
    httpMock.expectNone(isSubmit);

    tick();
    uploaded(httpMock.expectOne(uploadUrl('ex_1')), 'att_a');
  }));

  it('a failed draft save for photos fails every waiting tile with its sentence; Retry saves again, then uploads', fakeAsync(() => {
    const REFUSED = 'You must be enrolled in the course to submit';
    load([openAnswer('ex_1', 0, null)]);
    component.addPhotos([photo('a.jpg'), photo('b.jpg')]);
    tick();
    httpMock.expectOne(saveUrl('ex_1')).flush({ errors: [{ reason: REFUSED }] }, { status: 403, statusText: 'Forbidden' });
    expect(component.photoTiles().map(t => [t.state, t.error])).toEqual([['failed', REFUSED], ['failed', REFUSED]]);
    expect(text()).not.toContain('Preparing');
    expect(component.failedSaves().size).toBe(0);
    httpMock.expectNone(isUpload);
    httpMock.expectNone(isSave);

    const [first, second] = component.photoTiles().map(t => t.key);
    component.retryPhoto(first);
    tick();
    const draft = httpMock.expectOne(saveUrl('ex_1'));
    expect(draft.request.body).toEqual({ answers: [] });
    httpMock.expectNone(isUpload);
    draft.flush(submission('sub_1', 'ex_1'));
    const upload = httpMock.expectOne(uploadUrl('ex_1'));
    expect(partName(upload)).toBe('a.jpg');
    uploaded(upload, 'att_a');

    component.retryPhoto(second);
    tick();
    httpMock.expectNone(isSave);
    uploaded(httpMock.expectOne(uploadUrl('ex_1')), 'att_b');
    expect(component.activePhotos().map(p => p.id)).toEqual(['att_a', 'att_b']);
    expect(shrink).toHaveBeenCalledTimes(2);
  }));

  it('refuses a sixth photo with the limit message and uploads nothing', fakeAsync(() => {
    load([openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1'), 'p1', 'p2', 'p3', 'p4', 'p5'))]);
    expect(text()).not.toContain('Add photos');
    component.addPhotos([photo('f.jpg')]);
    tick();
    expect(toastError).toHaveBeenCalledOnceWith('You can add up to 5 photos.');
    expect(shrink).not.toHaveBeenCalled();
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isUpload);
  }));

  it('with three photos and four picked, adds the first two and drops the rest with the limit message', fakeAsync(() => {
    load([openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1'), 'p1', 'p2', 'p3'))]);
    component.addPhotos([photo('a.jpg'), photo('b.jpg'), photo('c.jpg'), photo('d.jpg')]);
    expect(toastError).toHaveBeenCalledOnceWith('You can add up to 5 photos.');
    expect(component.photoTiles().length).toBe(2);
    expect(text()).not.toContain('Add photos');
    tick();
    const uploads = httpMock.match(isUpload);
    expect(uploads.map(partName)).toEqual(['a.jpg', 'b.jpg']);
    uploaded(uploads[0], 'att_a');
    uploaded(uploads[1], 'att_b');
    expect(component.activePhotos().length).toBe(5);
  }));

  it('refuses a.exe.jpg by its name with no tile and no request', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    component.addPhotos([photo('a.exe.jpg')]);
    tick();
    expect(toastError).toHaveBeenCalledOnceWith('Only photo files can be uploaded.');
    expect(component.photoTiles().length).toBe(0);
    expect(shrink).not.toHaveBeenCalled();
    httpMock.expectNone(isSave);
    httpMock.expectNone(isUpload);
  }));

  it('a photo the shrinking refuses shows its sentence and leaves no tile', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    shrink.and.callFake(() => Promise.reject(new ShrinkImageError('UNREADABLE', 'This photo could not be opened. Try a JPEG or PNG.')));
    component.addPhotos([photo('a.heic')]);
    expect(component.photoTiles().length).toBe(1);
    tick();
    expect(toastError).toHaveBeenCalledOnceWith('This photo could not be opened. Try a JPEG or PNG.');
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isSave);
    httpMock.expectNone(isUpload);
  }));

  it('a shrinking failure that is not a refusal (a canvas out of memory) reads as unreadable and leaves no tile', fakeAsync(() => {
    load([openAnswer('ex_1', 0, null)]);
    shrink.and.callFake(() => Promise.reject(new DOMException('out of memory', 'EncodingError')));
    component.addPhotos([photo('a.png')]);
    tick();
    expect(toastError).toHaveBeenCalledOnceWith('This photo could not be opened. Try a JPEG or PNG.');
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isSave);
    httpMock.expectNone(isUpload);
  }));

  it('a preparing photo can be removed, its late result is ignored, and Submit is free again', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1', { qa_ex_1: 'text' }))]);
    let finish!: (jpeg: Blob) => void;
    shrink.and.callFake(() => new Promise<Blob>(resolve => (finish = resolve)));
    component.addPhotos([photo('a.heic')]);
    tick();
    render();
    expect(text()).toContain('Preparing');
    const remove = Array.from(el.querySelectorAll('lib-button')).find(b => b.textContent?.trim() === 'Remove')!;
    remove.querySelector('button')!.click();
    expect(component.photoTiles().length).toBe(0);

    finish(new Blob(['late'], { type: 'image/jpeg' }));
    tick();
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isUpload);
    component.handleSubmit();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(component.showSubmitDialog()).toBeTrue();
  }));

  it('a photo that never finishes preparing is dropped after 60 seconds as unreadable', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1'))]);
    shrink.and.callFake(() => new Promise<Blob>(() => undefined));
    component.addPhotos([photo('a.heic'), photo('b.jpg'), photo('c.jpg')]);
    tick(59_999);
    expect(component.photoTiles().length).toBe(3);
    expect(toastError).not.toHaveBeenCalled();
    tick(1);
    expect(toastError).toHaveBeenCalledWith('This photo could not be opened. Try a JPEG or PNG.');
    // The first two are dropped; the third has taken a slot and started its own minute.
    expect(component.photoTiles().length).toBe(1);
    tick(60_000);
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isUpload);
  }));

  it('a refused upload shows Not uploaded with the server\'s sentence; Retry sends the same JPEG without shrinking again', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1'))]);
    component.addPhotos([photo('a.jpg')]);
    tick();
    httpMock.expectOne(uploadUrl('ex_1')).flush({ errors: [{ reason: NOT_A_PHOTO }] }, { status: 400, statusText: 'Bad Request' });
    expect(component.photoTiles()[0]).toEqual(jasmine.objectContaining({ state: 'failed', error: NOT_A_PHOTO }));
    const shown = text();
    expect(shown).toContain('Not uploaded');
    expect(shown).toContain(NOT_A_PHOTO);
    expect(component.answeredCount()).toBe(0);

    // A failed photo does not hold back Submit.
    component.handleSubmit();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(component.showSubmitDialog()).toBeTrue();
    component.dismissSubmitDialog();

    const retry = Array.from(el.querySelectorAll('lib-button')).find(b => b.textContent?.trim() === 'Retry')!;
    retry.querySelector('button')!.click();
    tick();
    const again = httpMock.expectOne(uploadUrl('ex_1'));
    expect(shrink).toHaveBeenCalledTimes(1);
    expect(partName(again)).toBe('a.jpg');
    uploaded(again, 'att_a');
    expect(component.photoTiles().length).toBe(0);
    expect(component.answeredCount()).toBe(1);
  }));

  it('a failed upload counts toward the limit until it is removed', fakeAsync(() => {
    load([openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1'), 'p1', 'p2', 'p3', 'p4'))]);
    component.addPhotos([photo('a.jpg')]);
    tick();
    httpMock.expectOne(uploadUrl('ex_1')).flush(null, { status: 500, statusText: 'Server Error' });
    expect(component.photoTiles()[0].error).toBe('Check your connection and try again.');
    expect(component.canAddPhotos()).toBeFalse();

    render();
    const remove = Array.from(el.querySelectorAll('lib-button')).find(b => b.textContent?.trim() === 'Remove')!;
    remove.querySelector('button')!.click();
    expect(component.photoTiles().length).toBe(0);
    expect(component.canAddPhotos()).toBeTrue();
    httpMock.expectNone(isUpload);
  }));

  it('Submit while a photo prepares or uploads says so and submits nothing', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1', { qa_ex_1: 'text' }))]);
    component.addPhotos([photo('a.jpg')]);
    component.handleSubmit();
    expect(toastWarning).toHaveBeenCalledOnceWith('Photos are still uploading.');

    tick();
    const upload = httpMock.expectOne(uploadUrl('ex_1'));
    component.onTextChange('qa_ex_1', 'more');
    component.handleSubmit();
    expect(toastWarning).toHaveBeenCalledTimes(2);
    httpMock.expectNone(isSave);
    expect(component.showSubmitDialog()).toBeFalse();

    uploaded(upload, 'att_a');
    component.handleSubmit();
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1', { qa_ex_1: 'more' }));
    expect(component.showSubmitDialog()).toBeTrue();
    httpMock.expectNone(isSubmit);
    tick(2000);
    httpMock.expectOne(saveUrl('ex_1')).flush(submission('sub_1', 'ex_1', { qa_ex_1: 'more' }));
  }));

  it('keeps uploads and their tiles across a tab switch', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1')), exercise('ex_2', 1, [question('q3', 'ex_2', 0)], null)]);
    component.addPhotos([photo('a.jpg')]);
    tick();
    const upload = httpMock.expectOne(uploadUrl('ex_1'));
    upload.event({ type: HttpEventType.UploadProgress, loaded: 30, total: 100 });

    component.switchExerciseTab(1);
    render();
    expect(el.querySelector('.photos')).toBeNull();
    expect(upload.cancelled).toBeFalse();
    component.switchExerciseTab(0);
    expect(text()).toContain('30%');
    uploaded(upload, 'att_a');
    expect(component.activePhotos().length).toBe(1);
  }));

  it('leaving the page aborts uploads and skips a draft save still waiting for its turn', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1')), openAnswer('ex_2', 1, null)]);
    component.addPhotos([photo('a.jpg')]);
    tick();
    const upload = httpMock.expectOne(uploadUrl('ex_1'));

    // A text save of ex_1 holds the queue while ex_2's photo waits for its draft save.
    component.onTextChange('qa_ex_1', 'x');
    tick(2000);
    const textSave = httpMock.expectOne(saveUrl('ex_1'));
    component.switchExerciseTab(1);
    component.addPhotos([photo('b.jpg')]);
    tick();
    httpMock.expectNone(saveUrl('ex_2'));

    fixture.destroy();
    expect(upload.cancelled).toBeTrue();
    textSave.flush(submission('sub_1', 'ex_1', { qa_ex_1: 'x' }));
    // The tab switch's save of ex_1 was decided when the page was dirty; it still goes out.
    httpMock.match(saveUrl('ex_1')).forEach(r => r.flush(submission('sub_1', 'ex_1', { qa_ex_1: 'x' })));
    httpMock.expectNone(saveUrl('ex_2'));
    httpMock.expectNone(isUpload);
  }));

  it('clears the file box after a pick so the same file can be picked again', fakeAsync(() => {
    load([openAnswer('ex_1', 0, submission('sub_1', 'ex_1'))]);
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    const picked = new DataTransfer();
    picked.items.add(photo('a.jpg'));
    input.files = picked.files;
    input.dispatchEvent(new Event('change'));
    expect(input.value).toBe('');
    expect(component.photoTiles().length).toBe(1);
    tick();
    uploaded(httpMock.expectOne(uploadUrl('ex_1')), 'att_a');
  }));

  it('removing a photo takes it away at once and brings it back with a toast when the server refuses', fakeAsync(() => {
    load([openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1'), 'p1', 'p2'))]);
    el.querySelector<HTMLButtonElement>('.photo-remove')!.click();
    expect(component.activePhotos().map(p => p.id)).toEqual(['p2']);
    const removal = httpMock.expectOne(removeUrl('p1'));
    expect(removal.request.method).toBe('DELETE');
    removal.flush(null, { status: 500, statusText: 'Server Error' });
    expect(component.activePhotos().map(p => p.id)).toEqual(['p1', 'p2']);
    expect(toastError).toHaveBeenCalledOnceWith('The photo could not be removed. Try again.');

    component.removePhoto('ex_1', component.activePhotos()[1]);
    httpMock.expectOne(removeUrl('p2')).flush(null, { status: 204, statusText: 'No Content' });
    expect(component.activePhotos().map(p => p.id)).toEqual(['p1']);
  }));

  it('a locked tab shows its photos with no add and no remove', fakeAsync(() => {
    load([openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1', { qa_ex_1: 'done' }, SubmissionStatus.APPROVED), 'p1', 'p2'))]);
    expect(el.querySelectorAll('img.photo-img').length).toBe(2);
    expect(el.querySelector<HTMLImageElement>('img.photo-img')!.getAttribute('src')).toBe('https://photos.test/p1.jpg');
    expect(el.querySelector('.photo-remove')).toBeNull();
    expect(el.querySelector('.photo-add')).toBeNull();
    expect(el.querySelector('input[type="file"]')).toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeTrue();
    expect(el.querySelector('.fast-fill-btn')).toBeNull();

    component.addPhotos([photo('a.jpg')]);
    tick();
    expect(component.photoTiles().length).toBe(0);
    httpMock.expectNone(isSave);
    httpMock.expectNone(isUpload);
  }));

  it('photos turned off: existing photos show with remove and no add; with none there is no photo area', fakeAsync(() => {
    load([
      openAnswer('ex_1', 0, withPhotos(submission('sub_1', 'ex_1'), 'p1'), false),
      openAnswer('ex_2', 1, null, false),
    ]);
    expect(el.querySelectorAll('img.photo-img').length).toBe(1);
    expect(el.querySelector('.photo-remove')).not.toBeNull();
    expect(el.querySelector('.photo-add')).toBeNull();

    component.switchExerciseTab(1);
    render();
    expect(el.querySelector('.photos')).toBeNull();
    expect(el.querySelectorAll('textarea').length).toBe(1);
  }));

  it('counts an open answer as answered for text only and for a photo only, and not for neither', fakeAsync(() => {
    load([
      openAnswer('ex_1', 0, submission('sub_1', 'ex_1', { qa_ex_1: 'text' })),
      openAnswer('ex_2', 1, withPhotos(submission('sub_2', 'ex_2'), 'p1')),
      openAnswer('ex_3', 2, null),
      exercise('ex_4', 3, [question('q1', 'ex_4', 0), question('q2', 'ex_4', 1)], submission('sub_4', 'ex_4', { q1: 'a' })),
    ]);
    expect(component.totalQuestions()).toBe(5);
    expect(component.answeredCount()).toBe(3);
    expect(component.unansweredByExercise()).toEqual([
      { exerciseIndex: 3, unansweredCount: 1 },
      { exerciseIndex: 4, unansweredCount: 1 },
    ]);
    expect(el.querySelector('.header-bar')!.textContent).toContain('3 of 5 questions answered');

    // A photo still uploading does not count.
    component.switchExerciseTab(2);
    component.addPhotos([photo('a.jpg')]);
    tick();
    httpMock.expectOne(saveUrl('ex_3')).flush(submission('sub_3', 'ex_3'));
    const upload = httpMock.expectOne(uploadUrl('ex_3'));
    expect(component.answeredCount()).toBe(3);
    uploaded(upload, 'att_a', 'sub_3');
    expect(component.answeredCount()).toBe(4);
  }));
});

describe('ExerciseAttemptComponent when a mark shows', () => {
  type Mark = 'RIGHT' | 'WRONG' | null;
  const isUpload = (req: { method: string; url: string }) => req.method === 'POST' && req.url.endsWith('/attachments');
  const isRemoval = (req: { method: string }) => req.method === 'DELETE';
  const fail = (req: TestRequest) =>
    req.flush({ errors: [{ reason: 'Server error' }] }, { status: 500, statusText: 'Server Error' });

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
    spyOn(TestBed.inject(ToastService), 'error');
  });

  afterEach(() => httpMock.verify());

  /** Handed-in work: questionId -> [text, mark]. Every request below is answered by hand, after the page has moved on. */
  function marked(id: string, exerciseId: string, answers: Record<string, [string | null, Mark]>): SubmissionResponse {
    const texts = Object.fromEntries(Object.entries(answers).map(([q, [text]]) => [q, text as string]));
    const sub = submission(id, exerciseId, texts, SubmissionStatus.SUBMITTED);
    return { ...sub, answers: sub.answers!.map(a => ({ ...a, mark: answers[a.questionId][1] })) };
  }

  function load(exercises: ExerciseResponse[]): void {
    fixture = TestBed.createComponent(ExerciseAttemptComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    (component as unknown as { shrink: unknown }).shrink = () => Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' }));
    fixture.detectChanges();
    httpMock.expectOne(req => req.url === `${API}/lessons/les_1/exercises`).flush(exercises);
    httpMock.expectOne(`${API}/lessons/les_1`).flush({ title: 'Lesson' });
    fixture.detectChanges();
  }

  /** ex_1 (q1 'a' Right, q2 'b' Wrong) and ex_2 (q3 'c' Right), both handed in. */
  function loadTwo(): void {
    load([
      exercise('ex_1', 0, [question('q1', 'ex_1', 0), question('q2', 'ex_1', 1)],
        marked('sub_1', 'ex_1', { q1: ['a', 'RIGHT'], q2: ['b', 'WRONG'] })),
      exercise('ex_2', 1, [question('q3', 'ex_2', 0)], marked('sub_2', 'ex_2', { q3: ['c', 'RIGHT'] })),
    ]);
  }

  /** The badge under each question of the open tab, as drawn. */
  const badges = () => {
    fixture.detectChanges();
    return Array.from(el.querySelectorAll('.question-card')).map(c => c.querySelector('lib-badge')?.textContent?.trim() ?? null);
  };
  const save1 = () => httpMock.expectOne(saveUrl('ex_1'));
  const save2 = () => httpMock.expectOne(saveUrl('ex_2'));

  it('hides the mark of the changed answer alone, at once, and shows the new mark when the save answers', fakeAsync(() => {
    loadTwo();
    expect(badges()).toEqual(['Right', 'Wrong']);
    component.onTextChange('q2', 'bb');
    expect(badges()).toEqual(['Right', null]);
    tick(2000);
    const save = save1();
    expect(badges()).toEqual(['Right', null]);
    save.flush(marked('sub_1', 'ex_1', { q1: ['a', 'RIGHT'], q2: ['bb', 'RIGHT'] }));
    expect(badges()).toEqual(['Right', 'Right']);
  }));

  it('shows no mark when the save answers that the changed answer has none', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'aa');
    tick(2000);
    save1().flush(marked('sub_1', 'ex_1', { q1: ['aa', null], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);
  }));

  it('a late save answer brings back no mark for a text changed since; the next save\'s answer does', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'x');
    tick(2000);
    const first = save1();
    component.onTextChange('q1', 'xy');
    tick(2000); // a second save is queued behind the first
    first.flush(marked('sub_1', 'ex_1', { q1: ['x', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);

    const second = save1();
    expect(body(second)).toEqual({ q1: 'xy', q2: 'b' });
    second.flush(marked('sub_1', 'ex_1', { q1: ['xy', 'WRONG'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual(['Wrong', 'Wrong']);
  }));

  it('a late save answer hides nothing it should not: an unchanged question beside a changed one takes its mark', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'x');
    tick(2000);
    const first = save1();
    component.onTextChange('q1', 'xy');
    first.flush(marked('sub_1', 'ex_1', { q1: ['x', 'WRONG'], q2: ['b', 'RIGHT'] }));
    expect(badges()).toEqual([null, 'Right']);
    tick(2000);
    save1().flush(marked('sub_1', 'ex_1', { q1: ['xy', null], q2: ['b', 'RIGHT'] }));
    expect(badges()).toEqual([null, 'Right']);
  }));

  it('leaving an exercise with its save in flight, editing another and coming back keeps every mark with its own text', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'x');
    tick(2000);
    const first = save1();
    component.onTextChange('q1', 'xy');
    component.switchExerciseTab(1);
    expect(badges()).toEqual(['Right']);
    component.onTextChange('q3', 'z');
    expect(badges()).toEqual([null]);
    tick(500);
    component.switchExerciseTab(0);
    component.onTextChange('q1', 'xyz');

    first.flush(marked('sub_1', 'ex_1', { q1: ['x', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);
    const second = save1(); // the switch away from ex_1
    expect(body(second)).toEqual({ q1: 'xyz', q2: 'b' });
    component.onTextChange('q1', 'xyz!');
    second.flush(marked('sub_1', 'ex_1', { q1: ['xyz', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);

    // ex_2's save answers while ex_1 is open: its mark waits on its own tab, and ex_1's stay.
    const other = save2();
    expect(body(other)).toEqual({ q3: 'z' });
    other.flush(marked('sub_2', 'ex_2', { q3: ['z', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);
    expect(component.getMark('q3')).toBe('WRONG');

    tick(2000);
    const last = save1();
    expect(body(last)).toEqual({ q1: 'xyz!', q2: 'b' });
    last.flush(marked('sub_1', 'ex_1', { q1: ['xyz!', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual(['Right', 'Wrong']);
  }));

  it('a failed save leaves the changed answer\'s mark hidden and the others shown, until Retry answers', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'x');
    tick(2000);
    fail(save1());
    expect(badges()).toEqual([null, 'Wrong']);
    component.retrySave();
    save1().flush(marked('sub_1', 'ex_1', { q1: ['x', 'RIGHT'], q2: ['b', 'WRONG'] }));
    save2().flush(marked('sub_2', 'ex_2', { q3: ['c', 'RIGHT'] })); // Retry saves every exercise
    expect(badges()).toEqual(['Right', 'Wrong']);
  }));

  it('an answer changed and changed back before the save leaves stays hidden until that save answers', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'ab');
    component.onTextChange('q1', 'a');
    expect(badges()).toEqual([null, 'Wrong']);
    tick(2000);
    const save = save1();
    expect(body(save)).toEqual({ q1: 'a', q2: 'b' });
    expect(badges()).toEqual([null, 'Wrong']);
    save.flush(marked('sub_1', 'ex_1', { q1: ['a', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual(['Right', 'Wrong']);
  }));

  it('changed back while a save is in flight, the mark waits for the save that sends the text now shown', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'ab');
    tick(2000);
    const first = save1();
    component.onTextChange('q1', 'a');
    first.flush(marked('sub_1', 'ex_1', { q1: ['ab', 'WRONG'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual([null, 'Wrong']);
    tick(2000);
    save1().flush(marked('sub_1', 'ex_1', { q1: ['a', 'RIGHT'], q2: ['b', 'WRONG'] }));
    expect(badges()).toEqual(['Right', 'Wrong']);
  }));

  it('takes no mark for a question the save did not send, and keeps one the answer leaves out', fakeAsync(() => {
    loadTwo();
    component.onTextChange('q1', 'x');
    tick(2000);
    // q3 was not sent; q2 is missing from the answer.
    save1().flush(marked('sub_1', 'ex_1', { q1: ['x', 'RIGHT'], q3: ['c', 'WRONG'] }));
    expect(badges()).toEqual(['Right', 'Wrong']);
    expect(component.getMark('q3')).toBe('RIGHT');
  }));

  it('a multiple-choice student may try again until it is right', fakeAsync(() => {
    load([exercise('ex_1', 0, [{ ...question('q1', 'ex_1', 0), meta: { options: [{ text: 'yes' }, { text: 'no' }] } }],
      marked('sub_1', 'ex_1', { q1: ['yes', 'WRONG'] }), ExerciseType.MULTIPLE_CHOICE)]);
    expect(badges()).toEqual(['Wrong']);
    el.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    expect(badges()).toEqual([null]);
    tick(2000);
    save1().flush(marked('sub_1', 'ex_1', { q1: ['no', 'RIGHT'] }));
    expect(badges()).toEqual(['Right']);
  }));

  it('Fast Fill hides the marks of the answers it changes and keeps those it repeats', fakeAsync(() => {
    loadTwo();
    component.parsedAnswers.set(['a', 'new']);
    component.confirmFastFill();
    expect(badges()).toEqual(['Right', null]);
    tick(2000);
    save1().flush(marked('sub_1', 'ex_1', { q1: ['a', 'RIGHT'], q2: ['new', null] }));
    expect(badges()).toEqual(['Right', null]);
  }));

  describe('and photos', () => {
    const badge = () => {
      fixture.detectChanges();
      return el.querySelector('lib-badge')?.textContent?.trim() ?? null;
    };

    /** ex_1: an open answer 'mine', Right, with photo p1. ex_2 as in loadTwo. */
    function loadOpen(): void {
      const open = exercise('ex_1', 0, [question('qa', 'ex_1', 0)], {
        ...marked('sub_1', 'ex_1', { qa: ['mine', 'RIGHT'] }),
        attachments: [{ id: 'p1', url: 'data:,', createdAt: 0 } as unknown as AttachmentResponse],
      }, ExerciseType.OPEN_ANSWER);
      open.settings = { allowPhotos: true };
      load([open, exercise('ex_2', 1, [question('q3', 'ex_2', 0)], marked('sub_2', 'ex_2', { q3: ['c', 'RIGHT'] }))]);
    }

    /** Saves a new text; the server answers with the mark it is given. */
    function saveText(text: string, mark: Mark): void {
      component.onTextChange('qa', text);
      tick(2000);
      save1().flush(marked('sub_1', 'ex_1', { qa: [text, mark] }));
    }

    it('an added photo hides the mark while it uploads, and no save shows one again', fakeAsync(() => {
      loadOpen();
      expect(badge()).toBe('Right');
      component.addPhotos([new File(['picked'], 'a.jpg', { type: 'image/jpeg' })]);
      expect(badge()).toBe('Right'); // nothing has been sent yet
      tick();
      const upload = httpMock.expectOne(isUpload);
      expect(badge()).toBeNull();
      upload.flush({ submissionId: 'sub_1', attachment: { id: 'p2', url: 'data:,', createdAt: 1 } });
      expect(badge()).toBeNull();
      saveText('mine too', 'RIGHT');
      expect(badge()).toBeNull();
      expect(component.getMark('q3')).toBe('RIGHT');
    }));

    it('a save in flight when a photo is added does not bring the mark back', fakeAsync(() => {
      loadOpen();
      component.onTextChange('qa', 'longer');
      tick(2000);
      const save = save1();
      component.addPhotos([new File(['picked'], 'a.jpg', { type: 'image/jpeg' })]);
      tick();
      httpMock.expectOne(isUpload).flush({ submissionId: 'sub_1', attachment: { id: 'p2', url: 'data:,', createdAt: 1 } });
      save.flush(marked('sub_1', 'ex_1', { qa: ['longer', 'RIGHT'] }));
      expect(badge()).toBeNull();
    }));

    it('a removed photo hides the mark at once, even when the server then refuses', fakeAsync(() => {
      loadOpen();
      component.removePhoto('ex_1', component.activePhotos()[0]);
      expect(badge()).toBeNull();
      fail(httpMock.expectOne(isRemoval));
      expect(component.activePhotos().length).toBe(1);
      expect(badge()).toBeNull();
      saveText('changed', 'RIGHT');
      expect(badge()).toBeNull();
    }));
  });
});
