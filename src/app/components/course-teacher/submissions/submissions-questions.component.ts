import { Component, DestroyRef, ElementRef, Injector, NgZone, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, Subscription, of } from 'rxjs';
import { catchError, map, pairwise, startWith, switchMap } from 'rxjs/operators';
import { ReviewService } from '../../../services';
import { ExerciseType, ReviewAnswerRow, ReviewQuestionsResponse, StudentAnswerResponse } from '../../../shared/models';
import {
  AvatarComponent, BadgeComponent, ButtonComponent, EmptyStateComponent, SideSheetComponent, SkeletonComponent,
  ToastService,
} from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { ReviewAnswerComponent } from '../../course/review-answer/review-answer.component';
import { AnswerMarksService, compareAge } from '../../course/review-answer/answer-marks.service';
import { hasAnswer } from '../../course/review-answer/has-answer';

type ReadState = 'loading' | 'loaded' | 'error';
type Exercise = ReviewQuestionsResponse['exercises'][number];

const PAGE_SIZE = 20;
const NARROW = '(max-width: 768px)';

const needsMark = (a: StudentAnswerResponse) => !a.mark && a.answeredAt > 0;
const commented = (a: StudentAnswerResponse) => !!a.teacherComment?.trim();

/** One lesson's hand-ins question by question: the questions, and every student's answer to the chosen one. */
@Component({
  selector: 'app-submissions-questions',
  imports: [
    AvatarComponent, BadgeComponent, ButtonComponent, EmptyStateComponent, NgTemplateOutlet, ReviewAnswerComponent,
    RouterLink, SideSheetComponent, SkeletonComponent,
  ],
  templateUrl: './submissions-questions.component.html',
  styleUrl: './submissions-questions.component.scss',
})
export class SubmissionsQuestionsComponent {
  readonly ExerciseType = ExerciseType;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly reviewService = inject(ReviewService);
  private readonly toast = inject(ToastService);
  private readonly marks = inject(AnswerMarksService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  courseId = input.required<string>();
  lessonId = input.required<string>();

  /** Under the breakpoint: the list opens in a sheet, from the bar over the answers. */
  narrow = signal(matchMedia(NARROW).matches);
  picking = signal(false);
  /** Keeps a screen's height under the bar, so the page does not fall back to its header while new answers load. */
  held = signal(false);

  state = signal<ReadState>('loading');
  errorMessage = signal('');
  private readonly exercises = signal<Exercise[]>([]);

  /** The lesson's exercises and questions, in order. */
  groups = computed(() => [...this.exercises()]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(e => ({ ...e, questions: [...e.questions].sort((a, b) => a.question.orderIndex - b.question.orderIndex) })));
  private readonly all = computed(() => this.groups().flatMap(exercise =>
    exercise.questions.map((entry, i) => ({ exercise, entry, number: exercise.questions.length > 1 ? `${i + 1}. ` : '' }))));

  private readonly query = toSignal(this.route.queryParamMap);
  /** The place of `q` among the lesson's questions; the first one when there is no such question. */
  index = computed(() => Math.max(0, this.all().findIndex(x => x.entry.question.id === this.query()?.get('q'))));
  chosen = computed(() => this.all()[this.index()]);
  total = computed(() => this.all().length);
  chosenId = computed<string | null>(() => this.chosen()?.entry.question.id ?? null);

  tally = computed(() => {
    const entry = this.chosen()?.entry;
    if (!entry?.tally) return null;
    const options: { text: string; isCorrect?: boolean }[] = entry.question.meta?.['options'] ?? [];
    const right = new Set(options.filter(o => o.isCorrect).map(o => o.text.trim()));
    const all = entry.tally.reduce((sum, line) => sum + line.count, 0);
    return entry.tally.map(line => ({
      ...line, right: right.has(line.text.trim()), share: all ? Math.round(100 * line.count / all) : 0,
    }));
  });

  rows = signal<ReviewAnswerRow[]>([]);
  rowsState = signal<ReadState>('loading');
  rowsError = signal('');
  nextCursor = signal<string | null>(null);
  loadingMore = signal(false);
  rereading = signal(false);
  private moreRead?: Subscription;
  /** True once a failed photo has had its one re-read for this question. */
  private reread = false;

  /** Each answer read, as the list's numbers last counted it, by answer id. */
  private readonly counted = new Map<string, StudentAnswerResponse>();

  private readonly load$ = new Subject<void>();
  /** `quiet`: the screen keeps the answers it shows while they are read again. */
  private readonly read$ = new Subject<{ questionId: string; quiet: boolean } | null>();

  constructor() {
    const media = matchMedia(NARROW);
    const follow = () => {
      this.narrow.set(media.matches);
      this.picking.set(false);
      this.afterRender(() => this.showRow());
    };
    media.addEventListener('change', follow);
    this.destroyRef.onDestroy(() => media.removeEventListener('change', follow));

    this.afterRender(() => this.followPage());

    // switchMap drops the answer of an older read, so one for a lesson or question already left never lands.
    this.load$.pipe(
      switchMap(() => this.reviewService.questions(this.lessonId()).pipe(
        map(response => ({ response, error: undefined as unknown })),
        catchError((error: unknown) => of({ response: undefined, error })),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ response, error }) => {
      if (!response) {
        this.errorMessage.set(apiErrorMessage(error, 'Failed to load the questions. Please try again.'));
        this.state.set('error');
        return;
      }
      this.exercises.set(response.exercises);
      this.state.set('loaded');
    });

    this.read$.pipe(
      switchMap(read => !read ? EMPTY : this.reviewService.answers(read.questionId, { limit: PAGE_SIZE }).pipe(
        map(page => ({ quiet: read.quiet, page, error: undefined as unknown })),
        catchError((error: unknown) => of({ quiet: read.quiet, page: undefined, error })),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ quiet, page, error }) => {
      this.rereading.set(false);
      if (!page) {
        if (quiet) {
          this.toast.error(apiErrorMessage(error, 'The latest answer could not be loaded.'));
        } else {
          this.rowsError.set(apiErrorMessage(error, 'Failed to load the answers. Please try again.'));
          this.rowsState.set('error');
        }
        return;
      }
      this.rows.set(page.items.map(row => ({ ...row, answer: this.take(row.answer) })));
      this.nextCursor.set(page.nextCursor);
      this.rowsState.set('loaded');
    });

    // A mark can be answered after its question was left, when no card is there to say so.
    this.marks.events.pipe(takeUntilDestroyed()).subscribe(({ answerId, kind }) => {
      const counted = this.counted.get(answerId);
      if (kind === 'saved' && counted) this.onAnswerChange(counted);
    });

    toObservable(this.lessonId).pipe(takeUntilDestroyed()).subscribe(() => this.load());
    toObservable(this.chosenId).pipe(startWith(null), pairwise(), takeUntilDestroyed()).subscribe(([left, id]) => {
      const above = !!left && !!id && this.topIsAbove();
      if (above) this.held.set(true);
      this.open(id);
      this.afterRender(() => {
        this.showRow();
        if (above) this.host.querySelector('.split')?.scrollIntoView({ block: 'start' });
      });
    });
  }

  /** Opens the list of questions, under the breakpoint. */
  pick(): void {
    this.picking.set(true);
    this.afterRender(() => this.showRow());
  }

  /** Moves to the question at a place. */
  go(index: number): void {
    const q = this.all()[index]?.entry.question.id;
    if (q) this.router.navigate([], { relativeTo: this.route, queryParams: { q }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** The first read of the lesson's questions, or Retry after a failed one. */
  load(): void {
    this.state.set('loading');
    this.picking.set(false);
    this.held.set(false);
    this.errorMessage.set('');
    this.exercises.set([]);
    this.counted.clear();
    this.load$.next();
  }

  /** The first page of a question's answers, or Retry after a failed one. */
  open(questionId = this.chosenId()): void {
    this.stopMore();
    this.reread = false;
    this.rereading.set(false);
    this.rows.set([]);
    this.nextCursor.set(null);
    this.rowsState.set('loading');
    this.rowsError.set('');
    this.read$.next(questionId ? { questionId, quiet: false } : null);
  }

  loadMore(): void {
    const questionId = this.chosenId();
    const cursor = this.nextCursor();
    if (!questionId || !cursor || this.loadingMore() || this.rereading()) return;
    this.loadingMore.set(true);
    this.moreRead = this.reviewService.answers(questionId, { limit: PAGE_SIZE, cursor })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.loadingMore.set(false);
          const more = page.items.map(row => ({ ...row, answer: this.take(row.answer) }));
          this.rows.update(rows => [...rows, ...more]);
          this.nextCursor.set(page.nextCursor);
        },
        error: (err: unknown) => {
          this.loadingMore.set(false);
          this.toast.error(apiErrorMessage(err, 'Could not load that page. Please try again.'));
        },
      });
  }

  /** Reads the question's answers again from the first page; a page still on its way belongs to the old list. */
  readAgain(): void {
    const questionId = this.chosenId();
    if (!questionId || this.rowsState() !== 'loaded') return;
    this.stopMore();
    this.rereading.set(true);
    this.read$.next({ questionId, quiet: true });
  }

  /** A photo's link lasts 6 hours; fresh links that fail too cause no second read. */
  onPhotoError(): void {
    if (this.reread) return;
    this.reread = true;
    this.readAgain();
  }

  onAnswerChange(saved: StudentAnswerResponse): void {
    const answer = this.take(saved);
    this.rows.update(rows => rows.map(row => row.answer.id === answer.id ? { ...row, answer } : row));
  }

  canMark(row: ReviewAnswerRow): boolean {
    return hasAnswer(this.chosen().exercise.type, row.answer, row.attachments);
  }

  private afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }

  /** The list ends where the screen does, wherever the page has scrolled and however tall the header over it is. */
  private followPage(): void {
    const page = this.host.closest('.page-scroll');
    if (!page) return;
    const fit = () => this.fitList();
    const sizes = new ResizeObserver(fit);
    this.zone.runOutsideAngular(() => {
      page.addEventListener('scroll', fit, { passive: true });
      Array.from(page.children).forEach(child => sizes.observe(child));
    });
    this.destroyRef.onDestroy(() => {
      page.removeEventListener('scroll', fit);
      sizes.disconnect();
    });
  }

  private fitList(): void {
    const list = this.host.querySelector('.list--beside');
    const page = list?.closest('.page-scroll');
    if (!list || !page) return;
    const top = list.getBoundingClientRect().top - page.getBoundingClientRect().top;
    this.host.style.setProperty('--list-top', `${Math.max(0, top)}px`);
  }

  /** Moves the list alone: scrollIntoView would move the page under it too. */
  private showRow(): void {
    this.fitList();
    const row = this.host.querySelector('.item--on');
    const box = row?.closest('.list--beside, .side-sheet__body');
    if (!row || !box) return;
    const at = row.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (at.top >= area.top && at.bottom <= area.bottom) return;
    box.scrollTop += at.top - area.top - (area.height - at.height) / 2;
  }

  private topIsAbove(): boolean {
    const split = this.host.querySelector('.split');
    const page = split?.closest('.page-scroll');
    return !!split && !!page && split.getBoundingClientRect().top < page.getBoundingClientRect().top;
  }

  private stopMore(): void {
    this.moreRead?.unsubscribe();
    this.loadingMore.set(false);
  }

  /** The newest copy of an answer just read or saved; the question's numbers move by what it changes. */
  private take(read: StudentAnswerResponse): StudentAnswerResponse {
    const before = this.counted.get(read.id) ?? read;
    const held = this.marks.newest(read);
    const answer = compareAge(before, held) > 0 ? before : held;
    this.counted.set(answer.id, answer);
    const toMark = Number(needsMark(answer)) - Number(needsMark(before));
    const comments = Number(commented(answer)) - Number(commented(before));
    if (toMark || comments) {
      this.exercises.update(exercises => exercises.map(e => ({
        ...e,
        questions: e.questions.map(q => q.question.id !== answer.questionId ? q
          : { ...q, toMark: Math.max(0, q.toMark + toMark), comments: Math.max(0, q.comments + comments) }),
      })));
    }
    return answer;
  }
}
