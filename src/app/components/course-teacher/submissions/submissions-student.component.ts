import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { ReviewService } from '../../../services';
import {
  ExerciseType, LessonReviewResponse, QuestionResponse, StudentAnswerResponse, StudentReviewResponse, SubmissionStatus,
} from '../../../shared/models';
import {
  BadgeComponent, ButtonComponent, SkeletonComponent, TextareaComponent, ToastService,
} from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { ReviewAnswerComponent } from '../../course/review-answer/review-answer.component';
import { AnswerMarksService } from '../../course/review-answer/answer-marks.service';
import { hasAnswer } from '../../course/review-answer/has-answer';

type ScreenState = 'loading' | 'loaded' | 'error';
type Exercise = StudentReviewResponse['exercises'][number];

/** The server's limit, on the trimmed text. */
const MAX_REVIEW_LENGTH = 5000;

function handedIn(exercise: Exercise): boolean {
  const status = exercise.submission?.status;
  return status === SubmissionStatus.SUBMITTED || status === SubmissionStatus.APPROVED;
}

function needsMark(exercises: Exercise[]): boolean {
  return exercises.some(e => handedIn(e) && (e.submission!.answers ?? []).some(a =>
    !a.mark && a.answeredAt > 0 && hasAnswer(e.type, a, e.submission!.attachments)));
}

function replaceAnswers(exercise: Exercise, pick: (a: StudentAnswerResponse) => StudentAnswerResponse): Exercise {
  const submission = exercise.submission;
  if (!submission?.answers) return exercise;
  return { ...exercise, submission: { ...submission, answers: submission.answers.map(pick) } };
}

/** `left` moved by one when this student starts or stops needing a mark between `before` and `after`. */
function leftToReview(left: number, before: Exercise[], after: Exercise[]): number {
  return Math.max(0, left + Number(needsMark(after)) - Number(needsMark(before)));
}

/**
 * A re-read may have left before a mark or a comment was saved: the newer copy of each answer on screen stays.
 * The review stays too, so only this screen's own save changes it.
 */
function merge(shown: StudentReviewResponse, read: StudentReviewResponse): StudentReviewResponse {
  const held = new Map(shown.exercises.flatMap(e => e.submission?.answers ?? []).map(a => [a.id, a]));
  const exercises = read.exercises.map(e => replaceAnswers(e, a => {
    const old = held.get(a.id);
    return old && (old.answeredAt - a.answeredAt || old.updatedAt - a.updatedAt) > 0 ? old : a;
  }));
  return { ...read, exercises, review: shown.review, toReview: leftToReview(read.toReview, read.exercises, exercises) };
}

/** One student's whole lesson: the review, then every answer. */
@Component({
  selector: 'app-submissions-student',
  imports: [
    BadgeComponent, ButtonComponent, DatePipe, ReviewAnswerComponent, RouterLink, SkeletonComponent, TextareaComponent,
  ],
  templateUrl: './submissions-student.component.html',
  styleUrl: './submissions-student.component.scss',
})
export class SubmissionsStudentComponent implements OnInit {
  readonly ExerciseType = ExerciseType;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reviewService = inject(ReviewService);
  private readonly toast = inject(ToastService);
  private readonly marks = inject(AnswerMarksService);

  courseId = signal('');
  lessonId = signal('');
  userId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  data = signal<StudentReviewResponse | null>(null);

  draft = signal('');
  saving = signal(false);
  tooLong = computed(() => this.draft().trim().length > MAX_REVIEW_LENGTH);
  changed = computed(() => this.draft().trim() !== (this.data()?.review?.content ?? '').trim());

  exercises = computed(() => [...(this.data()?.exercises ?? [])]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(e => ({
      ...e,
      handedIn: handedIn(e),
      // A draft is the student's own: its answers are not shown.
      shown: !!e.submission && e.submission.status !== SubmissionStatus.DRAFT,
      questions: [...e.questions].sort((a, b) => a.orderIndex - b.orderIndex),
    })));

  /** The text of each review save not yet answered, by lesson and student: it outlives a move to another student. */
  private readonly savesOut = new Map<string, string>();
  /** The text of a save still out when the teacher came back to this student. */
  private sentText?: string;
  /** What a save answered with while this student was being read: that read may hold the review from before it. */
  private savedDuringRead?: { review: LessonReviewResponse | null };

  /** True once a failed photo has had its one re-read for this student. */
  private reread = false;
  /** `quiet`: the screen keeps what it shows while the student is read again. */
  private readonly read$ = new Subject<{ quiet: boolean }>();

  ngOnInit(): void {
    // switchMap drops the answer of an older read, so one for a student already left never lands.
    this.read$.pipe(
      switchMap(({ quiet }) => this.reviewService.student(this.lessonId(), this.userId()).pipe(
        map(response => ({ quiet, response, error: undefined as unknown })),
        catchError((error: unknown) => of({ quiet, response: undefined, error })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ quiet, response, error }) => {
      const shown = this.data();
      if (quiet) {
        if (!response) this.toast.error(apiErrorMessage(error, 'The latest answer could not be loaded.'));
        else if (shown) this.data.set(merge(shown, response));
        return;
      }
      if (!response) {
        this.errorMessage.set(apiErrorMessage(error, 'Failed to load this student. Please try again.'));
        this.screenState.set('error');
        return;
      }
      // A mark may have been saved while no card here was listening: the marks service holds that answer.
      const exercises = response.exercises.map(e => replaceAnswers(e, a => this.marks.newest(a)));
      const review = this.savedDuringRead ? this.savedDuringRead.review : response.review;
      this.data.set({ ...response, exercises, review, toReview: leftToReview(response.toReview, response.exercises, exercises) });
      this.draft.set(this.sentText ?? review?.content ?? '');
      this.screenState.set('loaded');
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const courseId = params.get('id') ?? '';
      const lessonId = params.get('lessonId') ?? '';
      const userId = params.get('userId') ?? '';
      if (courseId === this.courseId() && lessonId === this.lessonId() && userId === this.userId()) return;
      this.courseId.set(courseId);
      this.lessonId.set(lessonId);
      this.userId.set(userId);
      this.load();
    });
  }

  /** The first read of a student, or Retry after a failed one. */
  load(): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.data.set(null);
    this.draft.set('');
    this.sentText = this.savesOut.get(this.key());
    this.savedDuringRead = undefined;
    this.saving.set(this.sentText !== undefined);
    this.reread = false;
    this.read$.next({ quiet: false });
  }

  private key(): string {
    return `${this.lessonId()}/${this.userId()}`;
  }

  go(userId: string | null): void {
    if (!userId) return;
    this.router.navigate(['/course', this.courseId(), 'manage', 'submissions', 'lesson', this.lessonId(), 'student', userId]);
  }

  rightAnswer(type: ExerciseType, question: QuestionResponse): string {
    if (type !== ExerciseType.MULTIPLE_CHOICE) return '';
    const options: { text: string; isCorrect?: boolean }[] = question.meta?.['options'] ?? [];
    return options.filter(o => o.isCorrect).map(o => o.text).join(', ');
  }

  answerOf(exercise: Exercise, questionId: string): StudentAnswerResponse | null {
    return exercise.submission?.answers?.find(a => a.questionId === questionId) ?? null;
  }

  canMark(exercise: Exercise, answer: StudentAnswerResponse | null): boolean {
    return handedIn(exercise) && hasAnswer(exercise.type, answer, exercise.submission?.attachments);
  }

  onAnswerChange(saved: StudentAnswerResponse): void {
    this.data.update(data => {
      if (!data) return data;
      const exercises = data.exercises.map(e => replaceAnswers(e, a => a.id === saved.id ? saved : a));
      return { ...data, exercises, toReview: leftToReview(data.toReview, data.exercises, exercises) };
    });
  }

  readAgain(): void {
    this.read$.next({ quiet: true });
  }

  /** A photo's link lasts 6 hours; fresh links that fail too cause no second read. */
  onPhotoError(): void {
    if (this.reread) return;
    this.reread = true;
    this.readAgain();
  }

  /** Not cancelled when the screen moves on: the review is still saved and still says so. */
  saveReview(): void {
    if (this.saving() || this.tooLong() || !this.changed()) return;
    const key = this.key();
    const text = this.draft();
    const still = () => this.key() === key;
    this.saving.set(true);
    this.savesOut.set(key, text);
    this.reviewService.saveReview(this.lessonId(), this.userId(), text).subscribe({
      next: review => {
        this.savesOut.delete(key);
        this.toast.success(review ? 'Review saved' : 'Review removed');
        if (!still()) return;
        this.saving.set(false);
        if (!this.data()) this.savedDuringRead = { review };
        this.data.update(data => data && { ...data, review });
        if (this.draft() === text) this.draft.set(review?.content ?? '');
      },
      error: (err: unknown) => {
        this.savesOut.delete(key);
        this.toast.error(apiErrorMessage(err, 'The review was not saved.'));
        if (still()) this.saving.set(false);
      },
    });
  }
}
