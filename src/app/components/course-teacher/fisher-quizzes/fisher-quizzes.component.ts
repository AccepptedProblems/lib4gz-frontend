import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { FisherService } from '../../../services';
import { CursorPage, FisherQuizSummary } from '../../../shared/models';
import { ButtonComponent, DialogComponent, IconButtonComponent, SkeletonComponent, SmallInputComponent } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CursorPager } from '../../../shared/utils/cursor-pager';
import { MAX_TITLE_LENGTH, titleFault } from './fisher-quiz-limits';

type ScreenState = 'loading' | 'loaded' | 'error';

/**
 * The course's Tangerine Fisher quizzes, latest change first, 20 a page with Previous and Next and
 * no total. The page holds the list as the server last sent it and changes it only after the
 * server has answered: a create is one POST and a delete is one DELETE after the dialog, and a
 * delete reads the shown page again. Nothing waits unsaved.
 */
@Component({
  selector: 'app-fisher-quizzes',
  imports: [ButtonComponent, DatePipe, DialogComponent, IconButtonComponent, RouterLink, SkeletonComponent, SmallInputComponent],
  templateUrl: './fisher-quizzes.component.html',
  styleUrl: './fisher-quizzes.component.scss',
})
export class FisherQuizzesComponent implements OnInit {
  readonly maxTitle = MAX_TITLE_LENGTH;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fisher = inject(FisherService);

  courseId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  quizzes = signal<FisherQuizSummary[]>([]);
  readonly pageSize = 20;
  pageNumber = signal(1);
  hasNext = signal(false);
  hasPrevious = signal(false);
  /** A read after the first is out: Previous and Next wait. */
  refreshing = signal(false);

  private readonly pager = new CursorPager();
  private readonly load$ = new Subject<void>();
  /** Puts the pager back on the shown page when the read that moved it fails. */
  private undo: (() => void) | null = null;

  newTitle = signal('');
  /** What the last create or delete said was wrong; cleared by the next action. */
  titleError = signal('');
  actionError = signal('');
  status = signal('');
  /** A call is out: the buttons that send one wait. */
  busy = signal(false);
  deleteTarget = signal<FisherQuizSummary | null>(null);

  ngOnInit(): void {
    // switchMap drops the answer of an older read when a newer one has started.
    this.load$.pipe(
      switchMap(() => this.fisher.quizPage(this.courseId(), this.pageSize, this.pager.current()).pipe(
        map(page => ({ page }) as { page?: CursorPage<FisherQuizSummary>; error?: unknown }),
        catchError(error => of({ error } as { page?: CursorPage<FisherQuizSummary>; error?: unknown })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      this.refreshing.set(false);
      if (!result.page) {
        this.undo?.();
        this.undo = null;
        this.syncPager();
        if (this.screenState() === 'loading') {
          this.errorMessage.set(apiErrorMessage(result.error, 'Failed to load the quizzes. Please try again.'));
          this.screenState.set('error');
        } else {
          this.actionError.set(apiErrorMessage(result.error, 'Could not load that page. Please try again.'));
        }
        return;
      }
      if (result.page.items.length === 0 && this.pager.page() > 1) {
        this.pager.previous();
        this.undo = null;
        this.read();
        return;
      }
      this.undo = null;
      this.pager.loaded(result.page.nextCursor ?? null);
      this.quizzes.set(result.page.items);
      this.syncPager();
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

  /** The first read, or Retry after a failed one: back to the first page. */
  load(): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.pager.reset();
    this.undo = null;
    this.syncPager();
    this.read();
  }

  private read(): void {
    this.refreshing.set(true);
    this.load$.next();
  }

  private syncPager(): void {
    this.pageNumber.set(this.pager.page());
    this.hasNext.set(this.pager.hasNext());
    this.hasPrevious.set(this.pager.hasPrevious());
  }

  nextPage(): void {
    if (this.refreshing() || !this.pager.hasNext()) return;
    this.actionError.set('');
    this.status.set('');
    this.pager.next();
    this.undo = () => this.pager.previous();
    this.read();
  }

  previousPage(): void {
    if (this.refreshing() || !this.pager.hasPrevious()) return;
    this.actionError.set('');
    this.status.set('');
    this.pager.previous();
    this.undo = () => this.pager.next();
    this.read();
  }

  /** Refuses the title the server would refuse, then sends one POST and opens the new quiz. */
  create(): void {
    if (this.busy()) return;
    this.titleError.set('');
    this.actionError.set('');
    this.status.set('');
    const fault = titleFault(this.newTitle());
    if (fault) {
      this.titleError.set(fault);
      return;
    }
    this.busy.set(true);
    this.fisher.createQuiz(this.courseId(), this.newTitle().trim()).subscribe({
      next: quiz => {
        this.busy.set(false);
        void this.router.navigate(['/course', this.courseId(), 'manage', 'fisher-quizzes', quiz.id]);
      },
      error: err => {
        this.busy.set(false);
        this.titleError.set(apiErrorMessage(err, 'Could not create the quiz. Please try again.'));
      },
    });
  }

  askDelete(quiz: FisherQuizSummary): void {
    if (!this.busy()) this.deleteTarget.set(quiz);
  }

  cancelDelete(): void {
    if (!this.busy()) this.deleteTarget.set(null);
  }

  /** One DELETE. The row goes on a 204 or a 404 (already gone); any other failure leaves it and says why. */
  confirmDelete(): void {
    const quiz = this.deleteTarget();
    if (!quiz || this.busy()) return;
    this.busy.set(true);
    this.actionError.set('');
    this.status.set('');
    this.fisher.deleteQuiz(this.courseId(), quiz.id).subscribe({
      next: () => this.removed(quiz.id),
      error: err => {
        this.busy.set(false);
        this.deleteTarget.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.removed(quiz.id);
          return;
        }
        this.actionError.set(apiErrorMessage(err, 'Could not delete the quiz. It is still in the list.'));
      },
    });
  }

  /** The shown page is read again; until it answers, the row is gone from the list. */
  private removed(id: string): void {
    this.busy.set(false);
    this.deleteTarget.set(null);
    this.quizzes.update(list => list.filter(q => q.id !== id));
    this.status.set('Quiz deleted.');
    this.read();
  }
}
