import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AsyncSubject, EMPTY, Observable, Subscription, concat, defer, forkJoin, from, Subject, of } from 'rxjs';
import { catchError, concatMap, debounceTime, finalize, switchMap, tap, timeout } from 'rxjs/operators';
import { HttpEventType } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AttachmentService,
  AuthService,
  CourseService,
  ExerciseService,
  LessonService,
  ProgressService,
  SubmissionService,
} from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { splitAnswers } from '../../../shared/utils/fast-create';
import { ATTACHMENT_LIMITS, ATTACHMENT_MESSAGES, isAllowedPhotoName } from '../../../shared/utils/attachment-limits';
import { ShrinkImageError, shrinkImage } from '../../../shared/utils/shrink-image';
import {
  AnswerMark,
  AttachmentResponse,
  ExerciseResponse,
  QuestionResponse,
  AnswerRequest,
  ExerciseType,
  SubmissionResponse,
  SubmissionStatus,
  UserRole,
} from '../../../shared/models';
import {
  BadgeComponent,
  BreadcrumbComponent,
  BreadcrumbItem,
  ButtonComponent,
  DialogComponent,
  SideSheetComponent,
  SkeletonComponent,
  TextareaComponent,
} from '../../../shared/components';

type ScreenState = 'loading' | 'loaded' | 'error' | 'no-exercises';

/** Uploads at once, across every exercise of the page. */
const UPLOADS_AT_ONCE = 2;
/** Longest a photo may take to shrink or convert. A HEIC worker that dies can leave it unsettled. */
const PREPARE_LIMIT_MS = 60_000;
const PHOTOS_STILL_UPLOADING = 'Photos are still uploading.';

/**
 * A photo picked and not yet uploaded. `preparing` covers waiting for a slot, shrinking and
 * waiting for the draft save that makes the submission; `failed` stays until Retry or Remove.
 */
export interface PhotoTile {
  key: number;
  exerciseId: string;
  state: 'preparing' | 'uploading' | 'failed';
  /** Upload progress, 0 to 100. */
  progress: number;
  /** The server's sentence, or ours, for a failed upload. */
  error: string | null;
}

@Component({
  selector: 'app-exercise-attempt',
  imports: [
    BadgeComponent,
    BreadcrumbComponent,
    ButtonComponent,
    DialogComponent,
    SideSheetComponent,
    SkeletonComponent,
    TextareaComponent,
    NgTemplateOutlet,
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
  private readonly attachmentService = inject(AttachmentService);
  private readonly toast = inject(ToastService);
  /** Turns a picked file into the JPEG that is sent. A field so specs can stand in for the browser's decoder. */
  private shrink: (file: File) => Promise<Blob> = shrinkImage;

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

  // The marks that may show now, by question id. A question whose mark is hidden has no entry.
  private marks = signal<ReadonlyMap<string, AnswerMark>>(new Map());
  // Exercises whose photos changed since the load. Photo calls run beside the save queue, so a
  // save's answer cannot tell whether its mark is older than the change: none shows again.
  private photosChanged = new Set<string>();
  // The teacher's comments by question id, as loaded. A comment stays when the answer changes.
  private comments = signal<ReadonlyMap<string, string>>(new Map());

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

  // Photos. Uploads never enter `saveQueue`: they run beside it, at most two at a time, in the
  // order picked, and are cancelled when the page is left.
  /** Uploaded photos of each exercise. */
  photosMap = signal<Map<string, AttachmentResponse[]>>(new Map());
  /** Photos picked and not uploaded yet, of every exercise, in the order picked. */
  photoTiles = signal<PhotoTile[]>([]);
  private nextTileKey = 0;
  /** What a tile still needs: the picked file until it is shrunk, then the JPEG until it is uploaded or removed. */
  private tileFiles = new Map<number, { name: string; file: File | null; jpeg: Blob | null }>();
  /** Tiles waiting for an upload slot, in the order picked. */
  private waitingTiles: number[] = [];
  /** The running tiles' work; unsubscribing aborts the request. */
  private runningTiles = new Map<number, Subscription>();
  /** The draft save asked for so photos have a submission to join, one per exercise. */
  private submissionsBeingMade = new Map<string, AsyncSubject<string>>();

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
    return count + this.exercises().filter(ex => this.answeredByPhotoOnly(ex)).length;
  });

  activeIsOpenAnswer = computed(() => this.activeExercise()?.type === ExerciseType.OPEN_ANSWER);

  activePhotos = computed(() => this.photosMap().get(this.activeExercise()?.id ?? '') ?? []);

  activeTiles = computed(() => {
    const id = this.activeExercise()?.id;
    return this.photoTiles().filter(t => t.exerciseId === id);
  });

  /** The photo area shows when the teacher allows photos or the work already holds some. */
  photoAreaShown = computed(() =>
    this.activeIsOpenAnswer() && (this.photosAllowed(this.activeExercise()) || this.activePhotos().length > 0)
  );

  /** "Add photos" shows while photos are allowed, the work is not locked and the limit is not reached. */
  canAddPhotos = computed(() => {
    const exercise = this.activeExercise();
    return !!exercise && this.photosAllowed(exercise) && !this.activeLocked() && this.photoCount(exercise.id) < ATTACHMENT_LIMITS.maxPhotos;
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
      const answeredForExercise = this.answeredByPhotoOnly(exercise) ? questions.length : questions.filter(q => {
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
    // Leaving the page cancels every upload: unsubscribing aborts its request, and nothing of
    // it writes to the page afterwards. Text saves are not touched (see `saveQueue`).
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.waitingTiles = [];
      const running = [...this.runningTiles.values()];
      this.runningTiles.clear();
      running.forEach(s => s.unsubscribe());
      this.tileFiles.clear();
    });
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
    if ((exerciseAnswers.get(questionId) ?? '') !== answer) this.hideMarks([questionId]);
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

  /** The mark to show under an answer, or null when there is none or it is hidden. */
  getMark(questionId: string): AnswerMark | null {
    return this.marks().get(questionId) ?? null;
  }

  /** The teacher's comment to show under an answer, or null. */
  getComment(questionId: string): string | null {
    return this.comments().get(questionId) ?? null;
  }

  /** An option is `{ text }` (a teacher's also carries `isCorrect`); the text is the answer. */
  getOptions(question: QuestionResponse): string[] {
    const options: unknown = question.meta?.['options'];
    if (!Array.isArray(options)) return [];
    return options
      .map(o => (typeof o === 'string' ? o : (o as { text?: unknown } | null)?.text))
      .filter((text): text is string => typeof text === 'string');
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

      if ((exerciseAnswers.get(question.id) ?? '') !== answer) this.hideMarks([question.id]);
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
    // Photos are checked at the click, before anything is queued: a photo still on its way
    // would be left out of what is handed in.
    if (this.photosUploading()) {
      this.toast.warning(PHOTOS_STILL_UPLOADING);
      return;
    }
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
    // Photos picked while the dialog waited for the saves.
    if (this.photosUploading()) {
      this.showSubmitDialog.set(false);
      this.toast.warning(PHOTOS_STILL_UPLOADING);
      return;
    }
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
   * Splits the composite exercise payload into the screen's local state: questions,
   * answers, submission ids, statuses, photos, marks and comments.
   */
  private hydrateFromExpandedExercises(exercises: ExerciseResponse[]): void {
    const qMap = new Map<string, QuestionResponse[]>();
    const aMap = new Map<string, Map<string, string>>();
    const sIds = new Map<string, string>();
    const statuses = new Map<string, SubmissionStatus>();
    const photos = new Map<string, AttachmentResponse[]>();
    const marks = new Map<string, AnswerMark>();
    const comments = new Map<string, string>();

    exercises.forEach(ex => {
      const questions = (ex.questions ?? []).slice().sort((a, b) => a.orderIndex - b.orderIndex);
      qMap.set(ex.id, questions);

      const sub = ex.mySubmission ?? null;
      if (sub) {
        sIds.set(ex.id, sub.id);
        statuses.set(ex.id, sub.status);
        if (sub.attachments?.length) photos.set(ex.id, [...sub.attachments]);
        if (sub.answers) {
          const answerMap = new Map<string, string>();
          sub.answers.forEach(a => {
            if (a.answer !== null) {
              answerMap.set(a.questionId, a.answer);
            }
            if (a.mark) marks.set(a.questionId, a.mark);
            if (a.teacherComment?.trim()) comments.set(a.questionId, a.teacherComment);
          });
          aMap.set(ex.id, answerMap);
        }
      }
    });

    this.questionsMap.set(qMap);
    this.answersMap.set(aMap);
    this.submissionIds.set(sIds);
    this.loadedStatuses.set(statuses);
    this.photosMap.set(photos);
    this.marks.set(marks);
    this.comments.set(comments);
    this.photosChanged.clear();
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
   *
   * `made`, given only by `submissionFor`, asks for the save even with no answer (it then sends
   * none, and the server creates the empty draft photos join) and hears the submission id or
   * the error. A failed save with no answer is not recorded in `failedSaves`: the footer's
   * Retry could never clear it; the photo tiles show that failure instead.
   */
  private saveDraft(exerciseId: string, made?: AsyncSubject<string>): Observable<unknown> {
    return defer(() => {
      if (this.isLocked(exerciseId)) {
        made?.complete();
        return EMPTY;
      }
      const exerciseAnswers = this.answersMap().get(exerciseId);
      const hasAnswers = !!exerciseAnswers?.size;
      if (!hasAnswers && !made) return EMPTY;
      const questions = this.questionsMap().get(exerciseId) ?? [];

      const answers: AnswerRequest[] = hasAnswers
        ? questions.map(q => ({ questionId: q.id, answer: exerciseAnswers?.get(q.id) ?? null }))
        : [];

      if (hasAnswers && exerciseId === this.activeExercise()?.id) {
        this.isDirty.set(false);
      }

      this.savesInFlight.update(n => n + 1);
      return this.submissionService.createOrUpdate(exerciseId, { answers }).pipe(
        tap(result => {
          const ids = new Map(this.submissionIds());
          ids.set(exerciseId, result.id);
          this.submissionIds.set(ids);
          this.takeMarks(exerciseId, answers, result);
          this.recordSave(exerciseId, true);
          made?.next(result.id);
          made?.complete();
        }),
        catchError(err => {
          if (hasAnswers) {
            this.isDirty.set(true);
            this.recordSave(exerciseId, false);
          }
          made?.error(err);
          return EMPTY;
        }),
        finalize(() => this.savesInFlight.update(n => n - 1)),
      );
    });
  }

  /**
   * Takes the marks a save answered with. Only a question whose text is still the text that save
   * sent takes its mark; one edited since stays hidden until its own save answers.
   */
  private takeMarks(exerciseId: string, sent: AnswerRequest[], result: SubmissionResponse): void {
    if (this.photosChanged.has(exerciseId)) return;
    const now = this.answersMap().get(exerciseId);
    const marks = new Map(this.marks());
    for (const { questionId, answer } of sent) {
      const saved = result.answers?.find(a => a.questionId === questionId);
      if (!saved || (now?.get(questionId) ?? null) !== answer) continue;
      if (saved.mark) marks.set(questionId, saved.mark);
      else marks.delete(questionId);
    }
    this.marks.set(marks);
  }

  private hideMarks(questionIds: string[]): void {
    const marks = new Map(this.marks());
    questionIds.forEach(id => marks.delete(id));
    this.marks.set(marks);
  }

  /** A photo of this exercise is being added or removed: its marks stay hidden until the next load. */
  private hideMarksForPhotos(exerciseId: string): void {
    this.photosChanged.add(exerciseId);
    this.hideMarks((this.questionsMap().get(exerciseId) ?? []).map(q => q.id));
  }

  // ── Photos ──────────────────────────────────────────────────────

  /** Reads the file box, then clears it so the same file can be picked again. */
  onPhotosPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.addPhotos(files);
  }

  /**
   * Adds picked photos to the active exercise. A name the rule refuses adds no tile. When
   * more are picked than fit under the limit, the first ones in the order picked are added
   * and the rest are dropped with the limit's message.
   */
  addPhotos(files: File[]): void {
    const exercise = this.activeExercise();
    if (!exercise || !this.photosAllowed(exercise) || this.isLocked(exercise.id)) return;

    const named = files.filter(f => isAllowedPhotoName(f.name));
    if (named.length < files.length) this.toast.error(ATTACHMENT_MESSAGES.name);

    const room = ATTACHMENT_LIMITS.maxPhotos - this.photoCount(exercise.id);
    if (named.length > room) this.toast.error(ATTACHMENT_MESSAGES.tooMany);
    const taken = named.slice(0, Math.max(0, room));
    if (taken.length === 0) return;

    const tiles = taken.map(file => {
      const key = this.nextTileKey++;
      this.tileFiles.set(key, { name: file.name, file, jpeg: null });
      this.waitingTiles.push(key);
      return { key, exerciseId: exercise.id, state: 'preparing', progress: 0, error: null } satisfies PhotoTile;
    });
    this.photoTiles.update(all => [...all, ...tiles]);
    this.startWaitingTiles();
  }

  /** Sends a failed photo again. A photo already shrunk is not shrunk again. */
  retryPhoto(key: number): void {
    const tile = this.photoTiles().find(t => t.key === key);
    if (!tile || tile.state !== 'failed') return;
    this.updateTile(key, { state: 'preparing', progress: 0, error: null });
    this.waitingTiles.push(key);
    this.startWaitingTiles();
  }

  /** Drops a photo that is preparing or was not uploaded. A late result of its shrinking is ignored. */
  removeTile(key: number): void {
    this.runningTiles.get(key)?.unsubscribe();
    this.forgetTile(key);
  }

  /** Deletes an uploaded photo for good. It leaves at once and comes back if the server refuses. */
  removePhoto(exerciseId: string, photo: AttachmentResponse): void {
    if (this.isLocked(exerciseId)) return;
    this.hideMarksForPhotos(exerciseId);
    const before = this.photosMap().get(exerciseId) ?? [];
    this.setPhotos(exerciseId, before.filter(p => p.id !== photo.id));
    this.attachmentService.remove(photo.id).subscribe({
      error: err => {
        if (this.destroyed) return;
        const now = this.photosMap().get(exerciseId) ?? [];
        if (!now.some(p => p.id === photo.id)) {
          this.setPhotos(exerciseId, [...now, photo].sort((a, b) => a.createdAt - b.createdAt));
        }
        this.toast.error(apiErrorMessage(err, 'The photo could not be removed. Try again.'));
      },
    });
  }

  /** A photo is preparing or uploading. A failed one does not count. */
  private photosUploading(): boolean {
    return this.photoTiles().some(t => t.state !== 'failed');
  }

  private photosAllowed(exercise: ExerciseResponse | null): boolean {
    return exercise?.settings?.['allowPhotos'] === true;
  }

  /** What counts against the limit: uploaded photos and every tile, a failed one until it is removed. */
  private photoCount(exerciseId: string): number {
    return (this.photosMap().get(exerciseId)?.length ?? 0)
      + this.photoTiles().filter(t => t.exerciseId === exerciseId).length;
  }

  /** An Open answer exercise with no text and at least one uploaded photo is answered. */
  private answeredByPhotoOnly(exercise: ExerciseResponse): boolean {
    if (exercise.type !== ExerciseType.OPEN_ANSWER) return false;
    if (!(this.photosMap().get(exercise.id)?.length) || !this.questionsMap().get(exercise.id)?.length) return false;
    const answers = this.answersMap().get(exercise.id);
    return ![...(answers?.values() ?? [])].some(a => a && a.trim().length > 0);
  }

  /** Starts waiting tiles, in the order picked, while a slot is free. */
  private startWaitingTiles(): void {
    while (!this.destroyed && this.runningTiles.size < UPLOADS_AT_ONCE && this.waitingTiles.length > 0) {
      const key = this.waitingTiles.shift()!;
      const tile = this.photoTiles().find(t => t.key === key);
      if (!tile) continue;
      let done = false;
      const subscription = this.sendTile(tile).pipe(
        finalize(() => {
          done = true;
          this.runningTiles.delete(key);
          this.startWaitingTiles();
        }),
      ).subscribe();
      // A tile that settled at once has already left the map; keep only one still running.
      if (!done) this.runningTiles.set(key, subscription);
    }
  }

  /** One tile: shrink (once), then the submission, then the upload. Completes and never errors. */
  private sendTile(tile: PhotoTile): Observable<unknown> {
    const key = tile.key;
    const exerciseId = tile.exerciseId;
    return defer(() => {
      const held = this.tileFiles.get(key);
      if (!held) return EMPTY;
      const jpeg$ = held.jpeg ? of(held.jpeg) : from(this.shrink(held.file!)).pipe(
        timeout(PREPARE_LIMIT_MS),
        tap(jpeg => this.tileFiles.set(key, { name: held.name, file: null, jpeg })),
      );
      return jpeg$.pipe(
        catchError(err => {
          // Refused by the name rule or by shrinking, or anything else that broke or outlasted
          // it (a canvas out of memory, a dead HEIC worker): a toast and no tile.
          this.toast.error(err instanceof ShrinkImageError ? err.message : ATTACHMENT_MESSAGES.unreadable);
          this.forgetTile(key);
          return EMPTY;
        }),
        switchMap(jpeg => this.submissionFor(exerciseId).pipe(
          switchMap(() => {
            this.hideMarksForPhotos(exerciseId);
            return this.attachmentService.upload(exerciseId, jpeg, held.name);
          }),
          tap(event => {
            if (event.type === HttpEventType.UploadProgress) {
              const progress = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
              this.updateTile(key, { state: 'uploading', progress });
            } else if (event.type === HttpEventType.Sent) {
              this.updateTile(key, { state: 'uploading', progress: 0 });
            } else if (event.type === HttpEventType.Response && event.body) {
              this.photoUploaded(key, exerciseId, event.body.submissionId, event.body.attachment);
            }
          }),
          catchError(err => {
            this.updateTile(key, {
              state: 'failed',
              progress: 0,
              error: apiErrorMessage(err, 'Check your connection and try again.'),
            });
            return EMPTY;
          }),
        )),
      );
    });
  }

  /**
   * The id of the submission the exercise's photos join. With none yet, one ordinary draft
   * save goes through `saveQueue`, shared by every photo waiting on that exercise. It runs
   * after every earlier save, so a text save already queued or in flight that made the
   * submission is used and no second one is created. Skipped once the page is left.
   */
  private submissionFor(exerciseId: string): Observable<string> {
    const known = this.submissionIds().get(exerciseId);
    if (known) return of(known);
    let made = this.submissionsBeingMade.get(exerciseId);
    if (!made) {
      const subject = new AsyncSubject<string>();
      made = subject;
      this.submissionsBeingMade.set(exerciseId, subject);
      // Forgotten before any tile hears the answer, so a later tile after a failure asks again.
      const forget = () => this.submissionsBeingMade.delete(exerciseId);
      subject.subscribe({ error: forget, complete: forget });
      this.saveQueue.next(defer(() => {
        const id = this.submissionIds().get(exerciseId);
        if (id) {
          subject.next(id);
          subject.complete();
          return EMPTY;
        }
        if (this.destroyed) {
          subject.complete();
          return EMPTY;
        }
        return this.saveDraft(exerciseId, subject);
      }));
    }
    return made;
  }

  private photoUploaded(key: number, exerciseId: string, submissionId: string, attachment: AttachmentResponse): void {
    if (this.submissionIds().get(exerciseId) !== submissionId) {
      const ids = new Map(this.submissionIds());
      ids.set(exerciseId, submissionId);
      this.submissionIds.set(ids);
    }
    this.setPhotos(exerciseId, [...(this.photosMap().get(exerciseId) ?? []), attachment]);
    this.forgetTile(key);
  }

  private forgetTile(key: number): void {
    this.tileFiles.delete(key);
    this.waitingTiles = this.waitingTiles.filter(k => k !== key);
    this.photoTiles.update(all => all.filter(t => t.key !== key));
  }

  private updateTile(key: number, change: Partial<PhotoTile>): void {
    this.photoTiles.update(all => all.map(t => (t.key === key ? { ...t, ...change } : t)));
  }

  private setPhotos(exerciseId: string, photos: AttachmentResponse[]): void {
    const next = new Map(this.photosMap());
    next.set(exerciseId, photos);
    this.photosMap.set(next);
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
