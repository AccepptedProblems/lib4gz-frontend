import { Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, filter } from 'rxjs';
import { SubmissionService } from '../../../services';
import {
  ExerciseSubmissionsGroup,
  LessonResponse,
  AttachmentResponse,
  QuestionResponse,
  StudentAnswerResponse,
  SubmissionResponse,
  ExerciseType,
  SubmissionStatus,
} from '../../../shared/models';
import {
  BadgeComponent,
  EmptyStateComponent,
  SideSheetComponent,
  SkeletonComponent,
} from '../../../shared/components';
import { BadgeVariant } from '../../../shared/components/badge/badge.component';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';

/**
 * Teacher review queue, rendered inside a lesson page.
 *
 * One round-trip via `GET /v1/lessons/{id}/submissions?expand=answers,questions`
 * fully populates the screen. The previous pattern (`1 + 3N + M` round-trips with a
 * per-submission re-fetch on drawer open) is gone.
 */
@Component({
  selector: 'app-lesson-submissions',
  imports: [
    BadgeComponent,
    EmptyStateComponent,
    SideSheetComponent,
    SkeletonComponent,
  ],
  templateUrl: './lesson-submissions.component.html',
  styleUrl: './lesson-submissions.component.scss',
})
export class LessonSubmissionsComponent {
  private readonly parent = inject(CourseLessonComponent);
  private readonly submissionService = inject(SubmissionService);
  private readonly destroyRef = inject(DestroyRef);

  isTeacher = computed(() => this.parent.isTeacher());

  // Single source of truth: the composite payload from the server.
  private exerciseGroups = signal<ExerciseSubmissionsGroup[]>([]);
  loading = signal(false);

  expandedExerciseId = signal<string | null>(null);

  /** The one cache-free re-read a stay on this lesson gets after a photo link fails. */
  private reread = false;

  drawerOpen = signal(false);
  drawerQuestionId = signal<string | null>(null);
  drawerQuestionContent = signal('');
  drawerExerciseId = signal<string | null>(null);

  sortedExercises = computed(() =>
    [...this.exerciseGroups()].sort((a, b) => a.orderIndex - b.orderIndex)
  );

  /** All submissions for the currently expanded exercise. */
  drawerSubmissions = computed<SubmissionResponse[]>(() => {
    const exId = this.drawerExerciseId();
    if (!exId) return [];
    const group = this.exerciseGroups().find(g => g.id === exId);
    return group?.submissions ?? [];
  });

  constructor() {
    toObservable(this.parent.lesson)
      .pipe(
        filter((l): l is LessonResponse => !!l),
        distinctUntilChanged((a, b) => a.id === b.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(lesson => this.loadFor(lesson));
  }

  toggleExerciseExpand(exercise: { id: string; type: ExerciseType }): void {
    // A closed Open answer drawer leaves its card expanded: the next click opens it again.
    const reopen = this.isOpenAnswer(exercise.type) && !this.drawerOpen();
    if (this.expandedExerciseId() === exercise.id && !reopen) {
      this.expandedExerciseId.set(null);
      this.closeDrawer();
      return;
    }
    this.expandedExerciseId.set(exercise.id);
    this.closeDrawer();
    // An Open answer exercise has one built-in question: no list to pick from.
    if (this.isOpenAnswer(exercise.type)) {
      const question = this.questionsFor(exercise.id)[0];
      this.openQuestionDrawer(question ?? { id: '', content: '' } as QuestionResponse, exercise);
    }
  }

  isOpenAnswer(type: ExerciseType): boolean {
    return type === ExerciseType.OPEN_ANSWER;
  }

  photosOf(sub: SubmissionResponse): AttachmentResponse[] {
    return sub.attachments ?? [];
  }

  /**
   * A view link lasts 6 hours and the tab's data may be cached longer. The first photo that
   * fails to load triggers one read without the cache, kept for the rest of this stay on the
   * page: fresh links that fail too cause no second read. The drawer stays open meanwhile.
   */
  onPhotoError(): void {
    const lesson = this.parent.lesson();
    if (this.reread || !lesson) return;
    this.reread = true;
    const lessonId = lesson.id;
    this.submissionService.listByLesson(lessonId, { expand: ['answers', 'questions'] })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // An answer for a lesson the teacher has since left must not replace the new one.
        next: ({ exercises }) => {
          if (this.parent.lesson()?.id === lessonId) this.exerciseGroups.set(exercises);
        },
        error: () => {},
      });
  }

  questionsFor(exerciseId: string): QuestionResponse[] {
    const group = this.exerciseGroups().find(g => g.id === exerciseId);
    return group?.questions ?? [];
  }

  submissionsCount(exerciseId: string): number {
    const group = this.exerciseGroups().find(g => g.id === exerciseId);
    return group?.submissions.length ?? 0;
  }

  openQuestionDrawer(question: QuestionResponse, exercise: { id: string }): void {
    this.drawerQuestionId.set(question.id);
    this.drawerQuestionContent.set(question.content);
    this.drawerExerciseId.set(exercise.id);
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    this.drawerQuestionId.set(null);
    this.drawerQuestionContent.set('');
    this.drawerExerciseId.set(null);
  }

  getAnswerForQuestion(sub: SubmissionResponse): StudentAnswerResponse | null {
    const qId = this.drawerQuestionId();
    if (!qId || !sub.answers) return null;
    return sub.answers.find(a => a.questionId === qId) ?? null;
  }

  getExerciseTypeLabel(type: ExerciseType): string {
    switch (type) {
      case ExerciseType.MULTIPLE_CHOICE: return 'Multiple Choice';
      case ExerciseType.TEXT_ANSWER: return 'Text Answer';
      case ExerciseType.CODE: return 'Code';
      case ExerciseType.FILE_UPLOAD: return 'File Upload';
      case ExerciseType.PROJECT_LINK: return 'Project Link';
      case ExerciseType.OPEN_ANSWER: return 'Open answer';
      default: return type;
    }
  }

  getSubmissionStatusLabel(sub: SubmissionResponse | null | undefined): string {
    if (!sub) return '';
    switch (sub.status) {
      case SubmissionStatus.DRAFT: return 'Draft';
      case SubmissionStatus.SUBMITTED: return 'Submitted';
      case SubmissionStatus.APPROVED: return 'Approved';
      case SubmissionStatus.NEEDS_REVISION: return 'Needs Revision';
      default: return '';
    }
  }

  getSubmissionBadgeVariant(sub: SubmissionResponse | null | undefined): BadgeVariant {
    if (!sub) return 'neutral';
    switch (sub.status) {
      case SubmissionStatus.DRAFT: return 'neutral';
      case SubmissionStatus.SUBMITTED: return 'primary';
      case SubmissionStatus.APPROVED: return 'success';
      case SubmissionStatus.NEEDS_REVISION: return 'warning';
      default: return 'neutral';
    }
  }

  /**
   * Fetch the entire review queue in a single request when the lesson changes.
   * Teachers only; the server enforces.
   */
  private loadFor(lesson: LessonResponse): void {
    this.reread = false;
    this.expandedExerciseId.set(null);
    this.closeDrawer();
    this.exerciseGroups.set([]);

    if (!this.isTeacher()) return;
    if ((lesson.exerciseCount ?? 0) === 0) {
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.submissionService.listByLesson(lesson.id, { expand: ['answers', 'questions'], courseId: this.parent.courseId() }).subscribe({
      next: ({ exercises }) => {
        this.exerciseGroups.set(exercises);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
