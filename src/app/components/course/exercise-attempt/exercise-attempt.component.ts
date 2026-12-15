import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Observable, concat, defer, forkJoin, Subject, of } from 'rxjs';
import { catchError, concatMap, debounceTime, finalize, tap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService, CourseService, ExerciseService, LessonService, ProgressService, SubmissionService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { splitAnswers } from '../../../shared/utils/fast-create';
import {
  ExerciseResponse,
  QuestionResponse,
  AnswerRequest,
  ExerciseType,
  SubmissionStatus,
  UserRole,
} from '../../../shared/models';
import {
  BreadcrumbComponent,
  BreadcrumbItem,
  ButtonComponent,
  DialogComponent,
  SideSheetComponent,
  SkeletonComponent,
  TextareaComponent,
} from '../../../shared/components';

type ScreenState = 'loading' | 'loaded' | 'error' | 'no-exercises';

@Component({
  selector: 'app-exercise-attempt',
  imports: [
    BreadcrumbComponent,
    ButtonComponent,
    DialogComponent,
    SideSheetComponent,
    SkeletonComponent,
    TextareaComponent,
  ],
  templateUrl: './exercise-attempt.component.html',
  styleUrl: './exercise-attempt.component.scss',
})
export class ExerciseAttemptComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly exerciseService = inject(ExerciseService);
  private readonly lessonService = inject(LessonService);
  private readonly courseService = inject(CourseService);
  private readonly submissionService = inject(SubmissionService);
  private readonly progressService = inject(ProgressService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);

  // Expose enum
  readonly ExerciseType = ExerciseType;

  // Route params
  courseId = signal('');
  lessonId = signal('');
  lessonPrefix = signal('');

  // State
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');

  // Data
  exercises = signal<ExerciseResponse[]>([]);
  activeExerciseIndex = signal(0);
  questionsMap = signal<Map<string, QuestionResponse[]>>(new Map());
  answersMap = signal<Map<string, Map<string, string>>>(new Map());
  submissionIds = signal<Map<string, string>>(new Map());
  // Each exercise's submission state as it was when the page loaded. Never updated after.
  loadedStatuses = signal<Map<string, SubmissionStatus>>(new Map());

  // Flags
  isDirty = signal(false);
  isSubmitting = signal(false);
  showSubmitDialog = signal(false);
  showCancelDialog = signal(false);
  showFastFillDialog = signal(false);

  // Save record. Ids of the exercises whose last save failed; a success removes the id. A
  // locked exercise is never saved, so it never enters the set.
  failedSaves = signal<ReadonlySet<string>>(new Set());
  // Saves sent and not yet answered. The queue sends one at a time; a count, unlike a flag,
  // cannot be left false by one save's end landing after the next save's start.
  private savesInFlight = signal(0);
  // The last save that answered succeeded. False until one has, so a page that never saved
  // never says "Saved".
  private lastSaveOk = signal(false);

  // Exercise tab requested via `?exercise=<index>` (per-card action on the exercises tab)
  private requestedExerciseIndex: number | null = null;

  // Fast Fill Answer
  fastFillText = signal('');
  parsedAnswers = signal<string[]>([]);
  private fastFillInput$ = new Subject<string>();

  // Auto-save subject
  private saveSubject = new Subject<string>();

  // The one save queue: each job starts only when the one before it has finished. It is not
  // stopped when the page is left, so a save already asked for still reaches the server.
  private saveQueue = new Subject<Observable<unknown>>();
  private destroyed = false;

  // Computed
  activeExercise = computed(() => this.exercises()[this.activeExerciseIndex()] ?? null);

  activeQuestions = computed(() =>
    this.questionsMap().get(this.activeExercise()?.id ?? '') ?? []
  );

  activeAnswers = computed(() =>
    this.answersMap().get(this.activeExercise()?.id ?? '') ?? new Map<string, string>()
  );

  totalQuestions = computed(() => {
    let total = 0;
    this.questionsMap().forEach(questions => total += questions.length);
    return total;
  });

  answeredCount = computed(() => {
    let count = 0;
    this.answersMap().forEach(answers => {
      answers.forEach(answer => {
        if (answer && answer.trim().length > 0) count++;
      });
    });
    return count;
  });

  /** The active exercise was approved when the page loaded: read-only, never sent again. */
  activeLocked = computed(() => this.isLocked(this.activeExercise()?.id));

  /** The active exercise was handed in and not yet reviewed when the page loaded. */
  activeHandedIn = computed(() =>
    this.loadedStatuses().get(this.activeExercise()?.id ?? '') === SubmissionStatus.SUBMITTED
  );

  /** Every exercise of the lesson is locked: there is nothing left to submit. */
  allLocked = computed(() =>
    this.exercises().length > 0 && this.exercises().every(ex => this.isLocked(ex.id))
  );

  unansweredCount = computed(() => this.totalQuestions() - this.answeredCount());

  /** What the footer says about saving: in flight, failing, saved and clean, or nothing. */
  saveState = computed<'saving' | 'failed' | 'saved' | null>(() => {
    if (this.savesInFlight() > 0) return 'saving';
    if (this.failedSaves().size > 0) return 'failed';
    if (this.lastSaveOk() && !this.isDirty()) return 'saved';
    return null;
  });

  unansweredByExercise = computed(() => {
    const result: { exerciseIndex: number; unansweredCount: number }[] = [];
    this.exercises().forEach((exercise, i) => {
      const questions = this.questionsMap().get(exercise.id) ?? [];
      const answers = this.answersMap().get(exercise.id);
      const answeredForExercise = questions.filter(q => {
        const answer = answers?.get(q.id);
        return answer && answer.trim().length > 0;
      }).length;
      const unanswered = questions.length - answeredForExercise;
      if (unanswered > 0) {
        result.push({ exerciseIndex: i + 1, unansweredCount: unanswered });
      }
    });
    return result;
  });

  // Wayfinding context (UX plan 2.1/2.2) — loaded alongside the exercises.
  lessonTitle = signal('');
  courseTitle = signal('');

  headerTitle = computed(() => {
    const lesson = this.lessonTitle();
    if (!lesson) return 'Exercise';
    return this.lessonPrefix() ? `${this.lessonPrefix()} ${lesson}` : lesson;
  });

  breadcrumbItems = computed<BreadcrumbItem[]>(() => {
    const prefixParams = this.lessonPrefix() ? { prefix: this.lessonPrefix() } : undefined;
    return [
      { label: 'Dashboard', routerLink: '/' },
      { label: this.courseTitle() || 'Course', routerLink: ['/course', this.courseId()] },
      {
        label: this.lessonTitle() || 'Lesson',
        routerLink: ['/course', this.courseId(), 'lesson', this.lessonId(), 'exercises'],
        queryParams: prefixParams,
      },
      { label: 'Exercise Attempt' },
    ];
  });

  /** Fast Fill is a grading shortcut, not a student feature — teachers/admins only (UX plan 2.6). */
  canFastFill = computed(() => this.authService.hasRole(UserRole.TEACHER, UserRole.ADMIN));

  ngOnInit(): void {
    // Extract route params (paramsInheritanceStrategy: 'always' makes ancestor params available)
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id) this.courseId.set(id);

      const lessonId = params.get('lessonId');
      if (lessonId && lessonId !== this.lessonId()) {
        this.lessonId.set(lessonId);
        this.loadExercises(lessonId);
      }
    });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.lessonPrefix.set(params.get('prefix') ?? '');
      const exercise = params.get('exercise');
      this.requestedExerciseIndex = exercise !== null ? Number(exercise) : null;
    });

    // Every save runs here, one at a time, in the order it was asked for.
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    this.saveQueue.pipe(
      concatMap(job => job.pipe(catchError(() => EMPTY))),
    ).subscribe();

    // Auto-save pipeline
    this.saveSubject.pipe(
      debounceTime(2000),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(exerciseId => this.saveQueue.next(this.saveDraft(exerciseId)));

    // Fast Fill Answer debounced parsing
    this.fastFillInput$.pipe(
      debounceTime(200),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(text => {
      this.parsedAnswers.set(this.parseAnswers(text));
    });
  }

  switchExerciseTab(index: number): void {
    if (index === this.activeExerciseIndex()) return;
    // Save the exercise being left if the page is dirty now or when this save's turn comes.
    // The reading taken now matters: a save of the next active exercise may clear the flag
    // before this turn, while this exercise's edits are still unsent.
    const currentExercise = this.activeExercise();
    if (currentExercise) {
      const dirtyAtSwitch = this.isDirty();
      this.saveQueue.next(defer(() =>
        dirtyAtSwitch || this.isDirty() ? this.saveDraft(currentExercise.id) : EMPTY,
      ));
    }
    this.activeExerciseIndex.set(index);
  }

  updateAnswer(questionId: string, answer: string): void {
    const exerciseId = this.activeExercise()?.id;
    if (!exerciseId || this.isLocked(exerciseId)) return;

    const currentMap = new Map(this.answersMap());
    const exerciseAnswers = new Map(currentMap.get(exerciseId) ?? new Map<string, string>());
    exerciseAnswers.set(questionId, answer);
    currentMap.set(exerciseId, exerciseAnswers);
    this.answersMap.set(currentMap);
    this.isDirty.set(true);

    // Trigger auto-save
    this.saveSubject.next(exerciseId);
  }

  onTextInput(event: Event, questionId: string): void {
    const target = event.target as HTMLTextAreaElement;
    this.updateAnswer(questionId, target.value);
  }

  onTextChange(questionId: string, value: string): void {
    this.updateAnswer(questionId, value);
  }

  onRadioSelect(questionId: string, option: string): void {
    this.updateAnswer(questionId, option);
  }

  getAnswer(questionId: string): string {
    return this.activeAnswers().get(questionId) ?? '';
  }

  getOptions(question: QuestionResponse): string[] {
    return (question.meta?.['options'] as string[]) ?? [];
  }

  handleCancel(): void {
    const currentExercise = this.activeExercise();
    // Decided after every earlier save has answered. A failing save saves every exercise again,
    // else dirty saves the current one; then the dialog shows, its text read from the record.
    this.saveQueue.next(defer(() => {
      const failing = this.failedSaves().size > 0;
      if (!this.isDirty() && !failing) {
        if (!this.destroyed) this.navigateBack();
        return EMPTY;
      }
      const save = failing ? this.saveAllDrafts() : currentExercise ? this.saveDraft(currentExercise.id) : EMPTY;
      return save.pipe(tap({ complete: () => this.showCancelDialog.set(true) }));
    }));
  }

  /** Once every earlier save has answered, saves every exercise again if a save is still failing. */
  retrySave(): void {
    this.saveQueue.next(defer(() => (this.failedSaves().size > 0 ? this.saveAllDrafts() : EMPTY)));
  }

  confirmCancel(): void {
    this.showCancelDialog.set(false);
    this.navigateBack();
  }

  dismissCancelDialog(): void {
    this.showCancelDialog.set(false);
  }

  // ── Fast Fill Answer ────────────────────────────────────────────

  openFastFill(): void {
    this.fastFillText.set('');
    this.parsedAnswers.set([]);
    this.showFastFillDialog.set(true);
  }

  onFastFillInput(text: string): void {
    this.fastFillText.set(text);
    this.fastFillInput$.next(text);
  }

  confirmFastFill(): void {
    const answers = this.parsedAnswers();
    if (answers.length === 0) return;

    const exercise = this.activeExercise();
    if (!exercise || this.isLocked(exercise.id)) return;

    const questions = this.activeQuestions();
    const currentMap = new Map(this.answersMap());
    const exerciseAnswers = new Map(currentMap.get(exercise.id) ?? new Map<string, string>());

    for (let i = 0; i < Math.min(answers.length, questions.length); i++) {
      const question = questions[i];
      let answer = answers[i];

      // For MC exercises, match against available options (case-insensitive)
      if (exercise.type === ExerciseType.MULTIPLE_CHOICE) {
        const options = this.getOptions(question);
        const matched = options.find(
          opt => opt.toLowerCase().trim() === answer.toLowerCase().trim()
        );
        if (matched) answer = matched;
      }

      exerciseAnswers.set(question.id, answer);
    }

    currentMap.set(exercise.id, exerciseAnswers);
    this.answersMap.set(currentMap);
    this.isDirty.set(true);
    this.saveSubject.next(exercise.id);
    this.showFastFillDialog.set(false);
  }

  cancelFastFill(): void {
    this.showFastFillDialog.set(false);
  }

  handleSubmit(): void {
    // Decided after every earlier save has answered: dirty or a failing save saves all drafts
    // first. The dialog opens only when no save is failing after that; else nothing is submitted.
    this.saveQueue.next(defer(() => {
      const save = this.isDirty() || this.failedSaves().size > 0 ? this.saveAllDrafts() : EMPTY;
      return save.pipe(tap({
        complete: () => {
          if (this.destroyed) return;
          if (this.failedSaves().size > 0) {
            this.toast.error('Your answers could not be saved, so nothing was submitted. Check your connection and try again.');
            return;
          }
          this.showSubmitDialog.set(true);
        },
      }));
    }));
  }

  confirmSubmit(): void {
    this.isSubmitting.set(true);
    const submissionIdMap = this.submissionIds();
    const submitCalls: Record<string, ReturnType<SubmissionService['submit']>> = {};

    // A locked exercise is never submitted again: a submit would undo its approval.
    submissionIdMap.forEach((subId, exerciseId) => {
      if (!this.isLocked(exerciseId)) submitCalls[subId] = this.submissionService.submit(subId);
    });

    if (Object.keys(submitCalls).length === 0) {
      this.isSubmitting.set(false);
      this.showSubmitDialog.set(false);
      this.navigateBack();
      return;
    }

    forkJoin(submitCalls).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.showSubmitDialog.set(false);
        // Partial progress feeds the sidebar's half-mark; the lesson counts as
        // complete only when every exercise got a submission (UX plan 1.2). A locked
        // exercise still counts as done.
        this.progressService.markExercisesSubmitted(
          this.courseId(),
          this.lessonId(),
          [...submissionIdMap.keys()],
        );
        if (this.exercises().every(ex => submissionIdMap.has(ex.id))) {
          this.progressService.markLessonCompleted(this.courseId(), this.lessonId());
        }
        this.toast.success('Answers submitted');
        this.navigateBack();
      },
      error: () => {
        this.isSubmitting.set(false);
        this.showSubmitDialog.set(false);
        this.toast.error('Failed to submit answers. Please try again.');
      },
    });
  }

  dismissSubmitDialog(): void {
    this.showSubmitDialog.set(false);
  }

  goBack(): void {
    this.navigateBack();
  }

  private navigateBack(): void {
    this.router.navigate(['/course', this.courseId(), 'lesson', this.lessonId(), 'exercises'], {
      queryParams: { prefix: this.lessonPrefix() || undefined },
    });
  }

  /**
   * Single round-trip: each exercise arrives with its questions and the caller's
   * draft submission (if any). Replaces the previous 1 + 2N fan-out.
   */
  /** Best-effort context fetch for the breadcrumb/heading — never blocks the exercises. */
  private loadContext(lessonId: string): void {
    this.lessonService.get(lessonId).pipe(catchError(() => of(null))).subscribe(lesson => {
      if (lesson) this.lessonTitle.set(lesson.title);
    });
    this.courseService.get(this.courseId()).pipe(catchError(() => of(null))).subscribe(course => {
      if (course) this.courseTitle.set(course.title);
    });
  }

  private loadExercises(lessonId: string): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.loadContext(lessonId);

    this.exerciseService
      .listByLesson(lessonId, { expand: ['questions', 'mySubmission'] })
      .subscribe({
        next: exercises => {
          const sorted = [...exercises].sort((a, b) => a.orderIndex - b.orderIndex);
          if (sorted.length === 0) {
            this.screenState.set('no-exercises');
            return;
          }
          this.exercises.set(sorted);
          const requested = this.requestedExerciseIndex;
          this.activeExerciseIndex.set(
            requested !== null && Number.isInteger(requested)
              ? Math.max(0, Math.min(sorted.length - 1, requested))
              : 0,
          );
          this.hydrateFromExpandedExercises(sorted);
          this.screenState.set('loaded');
        },
        error: err => {
          this.errorMessage.set(apiErrorMessage(err, 'Failed to load exercises. Please try again.'));
          this.screenState.set('error');
        },
      });
  }

  /**
   * Splits the composite exercise payload into the three local maps the screen
   * already uses (questionsMap, answersMap, submissionIds). Keeping the same data
   * shapes minimises ripple through the rest of the component.
   */
  private hydrateFromExpandedExercises(exercises: ExerciseResponse[]): void {
    const qMap = new Map<string, QuestionResponse[]>();
    const aMap = new Map<string, Map<string, string>>();
    const sIds = new Map<string, string>();
    const statuses = new Map<string, SubmissionStatus>();

    exercises.forEach(ex => {
      const questions = (ex.questions ?? []).slice().sort((a, b) => a.orderIndex - b.orderIndex);
      qMap.set(ex.id, questions);

      const sub = ex.mySubmission ?? null;
      if (sub) {
        sIds.set(ex.id, sub.id);
        statuses.set(ex.id, sub.status);
        if (sub.answers) {
          const answerMap = new Map<string, string>();
          sub.answers.forEach(a => {
            if (a.answer !== null) {
              answerMap.set(a.questionId, a.answer);
            }
          });
          aMap.set(ex.id, answerMap);
        }
      }
    });

    this.questionsMap.set(qMap);
    this.answersMap.set(aMap);
    this.submissionIds.set(sIds);
    this.loadedStatuses.set(statuses);
  }

  /** Approved when the page loaded. A locked exercise's answers are never changed or sent. */
  private isLocked(exerciseId: string | undefined): boolean {
    return !!exerciseId && this.loadedStatuses().get(exerciseId) === SubmissionStatus.APPROVED;
  }

  /**
   * One save of one exercise. Run it only through `saveQueue`: it reads the answers when it
   * starts, not when it was asked for. Edits happen only in the active exercise, so a save of
   * the active exercise carries every edit made to that exercise and clears the dirty flag as
   * it starts; an edit typed while it is in flight sets the flag again. Edits to an exercise
   * the student has left are carried by the tab switch's own save, queued whenever the flag
   * was set at the switch. A failed save sets the flag again and puts the exercise in
   * `failedSaves`; a successful one takes it out. Nothing is saved again by itself after a failure.
   * Completes and never errors. An exercise with no answer at all is not saved, so no empty submission is created.
   * A locked exercise is never saved: a save would write over the approved answers.
   */
  private saveDraft(exerciseId: string): Observable<unknown> {
    return defer(() => {
      if (this.isLocked(exerciseId)) return EMPTY;
      const exerciseAnswers = this.answersMap().get(exerciseId);
      if (!exerciseAnswers?.size) return EMPTY;
      const questions = this.questionsMap().get(exerciseId) ?? [];

      const answers: AnswerRequest[] = questions.map(q => ({
        questionId: q.id,
        answer: exerciseAnswers?.get(q.id) ?? null,
      }));

      if (exerciseId === this.activeExercise()?.id) {
        this.isDirty.set(false);
      }

      this.savesInFlight.update(n => n + 1);
      return this.submissionService.createOrUpdate(exerciseId, { answers }).pipe(
        tap(result => {
          const ids = new Map(this.submissionIds());
          ids.set(exerciseId, result.id);
          this.submissionIds.set(ids);
          this.recordSave(exerciseId, true);
        }),
        catchError(() => {
          this.isDirty.set(true);
          this.recordSave(exerciseId, false);
          return EMPTY;
        }),
        finalize(() => this.savesInFlight.update(n => n - 1)),
      );
    });
  }

  private recordSave(exerciseId: string, ok: boolean): void {
    const failed = new Set(this.failedSaves());
    if (ok) failed.delete(exerciseId);
    else failed.add(exerciseId);
    this.failedSaves.set(failed);
    this.lastSaveOk.set(ok);
  }

  /** Every exercise's save, one after another, each reading its answers when it starts. Locked ones send nothing. */
  private saveAllDrafts(): Observable<unknown> {
    return concat(...this.exercises().map(ex => this.saveDraft(ex.id)));
  }

  private parseAnswers(text: string): string[] {
    return splitAnswers(text);
  }
}
