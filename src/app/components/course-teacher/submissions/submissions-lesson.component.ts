import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, skip, switchMap } from 'rxjs/operators';
import { ReviewService } from '../../../services';
import { CursorPage, ReviewLessonsResponse, ReviewStudentRow } from '../../../shared/models';
import {
  AvatarComponent, BadgeComponent, ButtonComponent, DialogComponent,
  SkeletonComponent, TabItem, TabsComponent, ToastService,
} from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CursorPager } from '../../../shared/utils/cursor-pager';
import { SubmissionsQuestionsComponent } from './submissions-questions.component';

type ScreenState = 'loading' | 'loaded' | 'error';
type View = 'student' | 'questions';

const PAGE_SIZE = 20;

/** One of the two lists of By student, with the page it shows. */
class StudentList {
  readonly rows = signal<ReviewStudentRow[]>([]);
  readonly pageNumber = signal(1);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly busy = signal(false);
  readonly pager = new CursorPager();
  /** The next cursor the shown page came with; a failed Previous puts it back. */
  shownNext: string | null = null;
  read?: Subscription;

  constructor(readonly list: 'toReview' | 'reviewed', readonly title: string) {}

  show(page: CursorPage<ReviewStudentRow>): void {
    this.shownNext = page.nextCursor;
    this.pager.loaded(page.nextCursor);
    this.rows.set(page.items);
    this.busy.set(false);
    this.sync();
  }

  sync(): void {
    this.pageNumber.set(this.pager.page());
    this.hasNext.set(this.pager.hasNext());
    this.hasPrevious.set(this.pager.hasPrevious());
  }

  reset(): void {
    this.read?.unsubscribe();
    this.pager.reset();
    this.busy.set(false);
    this.rows.set([]);
    this.sync();
  }
}

/** One lesson's hand-ins, by student (who is left to review and who is reviewed) or by question. */
@Component({
  selector: 'app-submissions-lesson',
  imports: [
    AvatarComponent, BadgeComponent, ButtonComponent, DialogComponent, NgTemplateOutlet, RouterLink, SkeletonComponent,
    SubmissionsQuestionsComponent, TabsComponent,
  ],
  templateUrl: './submissions-lesson.component.html',
  styleUrl: './submissions-lesson.component.scss',
})
export class SubmissionsLessonComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reviewService = inject(ReviewService);
  private readonly toast = inject(ToastService);

  readonly tabs: TabItem[] = [{ id: 'student', label: 'By student' }, { id: 'questions', label: 'By question' }];

  courseId = signal('');
  lessonId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  /** Undefined when the lesson has no hand-ins. */
  lesson = signal<ReviewLessonsResponse['lessons'][number] | undefined>(undefined);

  private readonly query = toSignal(this.route.queryParamMap);
  view = computed<View>(() => this.query()?.get('view') === 'questions' ? 'questions' : 'student');

  readonly lists = [new StudentList('toReview', 'To review'), new StudentList('reviewed', 'Reviewed')];
  nobody = computed(() => this.lists.every(l => l.rows().length === 0));

  /** The number of students waiting is being read, for the dialog to name. */
  counting = signal(false);
  confirming = signal(false);
  markingAll = signal(false);
  waiting = computed(() => {
    const count = this.lesson()?.toReview ?? 0;
    return count === 1 ? '1 student' : `${count} students`;
  });
  private countRead?: Subscription;

  private readonly load$ = new Subject<void>();

  ngOnInit(): void {
    // switchMap drops the answer of an older read when a newer one has started.
    this.load$.pipe(
      switchMap(() => {
        const lessonId = this.lessonId();
        return forkJoin({
          response: this.reviewService.lessons(this.courseId()),
          // By question shows none of the students, so it asks for none.
          pages: this.view() === 'questions' ? of([]) : forkJoin(
            this.lists.map(l => this.reviewService.students(lessonId, { list: l.list, limit: PAGE_SIZE }))),
        }).pipe(
          map(data => ({ data, error: undefined as unknown })),
          catchError((error: unknown) => of({ data: undefined, error })),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ data, error }) => {
      if (!data) {
        this.errorMessage.set(apiErrorMessage(error, 'Failed to load the submissions. Please try again.'));
        this.screenState.set('error');
        return;
      }
      this.lesson.set(data.response.lessons.find(l => l.lessonId === this.lessonId()));
      data.pages.forEach((page, i) => this.lists[i].show(page));
      this.screenState.set('loaded');
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const courseId = params.get('id') ?? '';
      const lessonId = params.get('lessonId') ?? '';
      if (courseId === this.courseId() && lessonId === this.lessonId()) return;
      this.courseId.set(courseId);
      this.lessonId.set(lessonId);
      this.lesson.set(undefined);
      this.markingAll.set(false);
      this.load();
    });

    // Marks made on By question move students between the lists: coming back reads them again.
    this.route.queryParamMap.pipe(
      map(params => params.get('view') === 'questions'),
      distinctUntilChanged(),
      skip(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(byQuestion => {
      if (byQuestion) this.stopAsking();
      else this.load();
    });
  }

  /** The first read, or Retry after a failed one. */
  load(): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.stopAsking();
    this.lists.forEach(l => l.reset());
    this.load$.next();
  }

  setView(id: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: id === 'questions' ? { view: 'questions' } : { view: null, q: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Asks first, with a number read now: students may have handed in since the lists were loaded. */
  askMarkAll(): void {
    if (this.counting()) return;
    this.counting.set(true);
    this.countRead = this.reviewService.lessons(this.courseId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        this.counting.set(false);
        this.lesson.set(response.lessons.find(l => l.lessonId === this.lessonId()));
        // Another teacher has finished the list meanwhile.
        if (!this.lesson()?.toReview) this.load();
        else this.confirming.set(true);
      },
      error: (err: unknown) => {
        this.counting.set(false);
        this.toast.error(apiErrorMessage(err, 'Could not count the students to review. Please try again.'));
      },
    });
  }

  markAll(): void {
    if (this.markingAll()) return;
    const lessonId = this.lessonId();
    this.markingAll.set(true);
    this.reviewService.markAllReviewed(lessonId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ students }) => {
        this.toast.success(`${students === 1 ? '1 student' : students + ' students'} marked as reviewed`);
        if (lessonId !== this.lessonId()) return;
        this.markingAll.set(false);
        this.load();
      },
      error: (err: unknown) => {
        this.toast.error(apiErrorMessage(err, 'The students were not marked as reviewed. Please try again.'));
        if (lessonId === this.lessonId()) this.markingAll.set(false);
      },
    });
  }

  private stopAsking(): void {
    this.countRead?.unsubscribe();
    this.counting.set(false);
    this.confirming.set(false);
  }

  cancelMarkAll(): void {
    if (!this.markingAll()) this.confirming.set(false);
  }

  next(list: StudentList): void {
    if (list.busy() || !list.pager.hasNext()) return;
    list.pager.next();
    this.turn(list, () => list.pager.previous());
  }

  previous(list: StudentList): void {
    if (list.busy() || !list.pager.hasPrevious()) return;
    list.pager.previous();
    this.turn(list, () => {
      list.pager.next();
      list.pager.loaded(list.shownNext);
    });
  }

  /** Reads the page the pager has moved to; a failure moves it back and keeps the rows. */
  private turn(list: StudentList, undo: () => void): void {
    list.busy.set(true);
    list.sync();
    list.read = this.reviewService
      .students(this.lessonId(), { list: list.list, limit: PAGE_SIZE, cursor: list.pager.current() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          // Everyone on it has moved to the other list since the page before was read.
          if (page.items.length === 0 && list.pager.page() > 1) {
            list.pager.previous();
            // The pager is already back on the rows shown: a failure here has no move to undo.
            this.turn(list, () => {});
            return;
          }
          list.show(page);
        },
        error: (err: unknown) => {
          undo();
          list.busy.set(false);
          list.sync();
          this.toast.error(apiErrorMessage(err, 'Could not load that page. Please try again.'));
        },
      });
  }
}
