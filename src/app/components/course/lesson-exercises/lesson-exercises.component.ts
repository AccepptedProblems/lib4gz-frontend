import { Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, filter } from 'rxjs';
import { ExerciseService, ProgressService } from '../../../services';
import {
  ExerciseResponse,
  LessonResponse,
  ExerciseType,
  SubmissionStatus,
} from '../../../shared/models';
import {
  ButtonComponent,
  CardComponent,
  BadgeComponent,
  SkeletonComponent,
} from '../../../shared/components';
import { BadgeVariant } from '../../../shared/components/badge/badge.component';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';

/**
 * Student-facing exercise list under a lesson.
 *
 * Reads `mySubmissionStatus` directly off each exercise row — populated by the backend
 * via Phase 1 denormalization. The per-exercise `getMySubmission` fan-out is gone.
 */
@Component({
  selector: 'app-lesson-exercises',
  imports: [ButtonComponent, CardComponent, BadgeComponent, SkeletonComponent],
  templateUrl: './lesson-exercises.component.html',
  styleUrl: './lesson-exercises.component.scss',
})
export class LessonExercisesComponent {
  private readonly parent = inject(CourseLessonComponent);
  private readonly router = inject(Router);
  private readonly exerciseService = inject(ExerciseService);
  private readonly progressService = inject(ProgressService);
  private readonly destroyRef = inject(DestroyRef);

  exercises = signal<ExerciseResponse[]>([]);
  loading = signal(false);

  sortedExercises = computed(() =>
    [...this.exercises()].sort((a, b) => a.orderIndex - b.orderIndex)
  );

  constructor() {
    toObservable(this.parent.lesson)
      .pipe(
        filter((l): l is LessonResponse => !!l),
        distinctUntilChanged((a, b) => a.id === b.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(lesson => this.loadFor(lesson));
  }

  /** Opens the attempt screen focused on the clicked exercise (UX plan 2.3). */
  navigateToExercise(exerciseIndex: number): void {
    const lesson = this.parent.lesson();
    if (!lesson) return;
    const prefix = this.parent.lessonPrefix();
    this.router.navigate(
      ['/course', this.parent.courseId(), 'lesson', lesson.id, 'attempt'],
      { queryParams: { ...(prefix ? { prefix } : {}), exercise: exerciseIndex } }
    );
  }

  getActionLabel(status: SubmissionStatus | null | undefined): string {
    switch (status) {
      case SubmissionStatus.DRAFT: return 'Continue';
      case SubmissionStatus.SUBMITTED: return 'Edit answers';
      case SubmissionStatus.APPROVED: return 'View answers';
      case SubmissionStatus.NEEDS_REVISION: return 'Revise';
      default: return 'Start';
    }
  }

  isActionPrimary(status: SubmissionStatus | null | undefined): boolean {
    return !status || status === SubmissionStatus.DRAFT || status === SubmissionStatus.NEEDS_REVISION;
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

  /** The card's meta line: an Open answer exercise has no question count. */
  getExerciseMeta(exercise: ExerciseResponse): string {
    const label = this.getExerciseTypeLabel(exercise.type);
    if (exercise.type === ExerciseType.OPEN_ANSWER) {
      return exercise.settings?.['allowPhotos'] === true ? `${label} · photos allowed` : label;
    }
    const n = exercise.questionCount ?? 0;
    return `${label} · ${n} ${n === 1 ? 'Question' : 'Questions'}`;
  }

  getSubmissionStatusLabel(status: SubmissionStatus | null | undefined): string {
    if (!status) return '';
    switch (status) {
      case SubmissionStatus.DRAFT: return 'Draft';
      case SubmissionStatus.SUBMITTED: return 'Submitted';
      case SubmissionStatus.APPROVED: return 'Approved';
      case SubmissionStatus.NEEDS_REVISION: return 'Needs Revision';
      default: return '';
    }
  }

  getSubmissionBadgeVariant(status: SubmissionStatus | null | undefined): BadgeVariant {
    if (!status) return 'neutral';
    switch (status) {
      case SubmissionStatus.DRAFT: return 'neutral';
      case SubmissionStatus.SUBMITTED: return 'primary';
      case SubmissionStatus.APPROVED: return 'success';
      case SubmissionStatus.NEEDS_REVISION: return 'warning';
      default: return 'neutral';
    }
  }

  /**
   * Single round-trip via `GET /v1/lessons/{id}/exercises`. Each row already carries
   * `mySubmissionStatus` — no per-row fan-out. Network-only for a student.
   */
  private loadFor(lesson: LessonResponse): void {
    this.exercises.set([]);

    if ((lesson.exerciseCount ?? 0) === 0) {
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    // Each row carries the reader's own mySubmissionStatus, but the list is cached under
    // EXERCISE, which a draft save or a submit never moves (a draft moves no token, a
    // submit only SUBMISSION). A teacher still reads through the cache, so a teacher's
    // own status on this list can be stale.
    const courseId = this.parent.isTeacher() ? this.parent.courseId() : undefined;
    this.exerciseService.listByLesson(lesson.id, { courseId }).subscribe({
      next: exs => {
        this.exercises.set(exs);
        this.loading.set(false);
        this.syncCompletion(lesson, exs);
      },
      error: () => this.loading.set(false),
    });
  }

  /**
   * Client-side completion derivation (UX plan 1.2): a lesson with exercises counts
   * as complete once every exercise has a SUBMITTED or APPROVED submission.
   */
  private syncCompletion(lesson: LessonResponse, exercises: ExerciseResponse[]): void {
    if (this.parent.isTeacher()) return;
    const doneIds = exercises
      .filter(
        ex =>
          ex.mySubmissionStatus === SubmissionStatus.SUBMITTED ||
          ex.mySubmissionStatus === SubmissionStatus.APPROVED,
      )
      .map(ex => ex.id);
    this.progressService.markExercisesSubmitted(this.parent.courseId(), lesson.id, doneIds);
    if (exercises.length > 0 && doneIds.length === exercises.length) {
      this.progressService.markLessonCompleted(this.parent.courseId(), lesson.id);
    }
  }
}
