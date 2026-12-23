import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { ReviewService } from '../../../services';
import { ReviewLessonsResponse } from '../../../shared/models';
import { BadgeComponent, ButtonComponent, SkeletonComponent } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type ScreenState = 'loading' | 'loaded' | 'error';

/** The lessons that have hand-ins, in the course's order, each with what is left to review. */
@Component({
  selector: 'app-submissions-lessons',
  imports: [BadgeComponent, ButtonComponent, RouterLink, SkeletonComponent],
  templateUrl: './submissions-lessons.component.html',
  styleUrl: './submissions-lessons.component.scss',
})
export class SubmissionsLessonsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reviewService = inject(ReviewService);

  courseId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  lessons = signal<ReviewLessonsResponse['lessons']>([]);

  private readonly load$ = new Subject<void>();

  ngOnInit(): void {
    // switchMap drops the answer of an older read when a newer one has started.
    this.load$.pipe(
      switchMap(() => this.reviewService.lessons(this.courseId()).pipe(
        map(response => ({ response }) as { response?: ReviewLessonsResponse; error?: unknown }),
        catchError(error => of({ error } as { response?: ReviewLessonsResponse; error?: unknown })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      if (!result.response) {
        this.errorMessage.set(apiErrorMessage(result.error, 'Failed to load the submissions. Please try again.'));
        this.screenState.set('error');
        return;
      }
      this.lessons.set(result.response.lessons);
      this.screenState.set('loaded');
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id && id !== this.courseId()) {
        this.courseId.set(id);
        this.load();
      }
    });
  }

  /** The first read, or Retry after a failed one. */
  load(): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.load$.next();
  }
}
