import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, distinctUntilChanged, filter, finalize, map, pairwise } from 'rxjs';
import { BoardService } from '../../../services';
import { ButtonComponent, EmptyStateComponent, SkeletonComponent, ToastService } from '../../../shared/components';
import { BoardNoteResponse, BoardReaction, CourseNote } from '../../../shared/models';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CourseLayoutComponent } from '../course-layout/course-layout.component';
import { BoardPostComponent } from '../lesson-board/board-post.component';
import { FeedPostComponent } from './feed-post.component';

const REMOVED = 'This was removed.';

/** The Hall of notes: the notes of all the course's whiteboards as one feed, newest first. */
@Component({
  selector: 'app-course-notes',
  imports: [ButtonComponent, EmptyStateComponent, SkeletonComponent, BoardPostComponent, FeedPostComponent],
  templateUrl: './course-notes.component.html',
  styleUrl: './course-notes.component.scss',
})
export class CourseNotesComponent {
  private readonly layout = inject(CourseLayoutComponent);
  private readonly boardService = inject(BoardService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly courseId = computed(() => this.layout.courseId());
  /** Null until the first page arrives. */
  readonly items = signal<CourseNote[] | null>(null);
  readonly nextCursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  /** The edit box or the delete question asked for, one at most: a list, so that each press gets one of its own. */
  protected readonly acting = signal<{ noteId: string; what: 'edit' | 'delete' }[]>([]);
  /** The note `?note=` names, as a list so that each note gets a window of its own. */
  protected readonly openNotes = toSignal(
    this.route.queryParamMap.pipe(map(params => params.get('note')), map(noteId => (noteId ? [{ noteId }] : []))),
    { initialValue: [] as { noteId: string }[] },
  );

  /** "1.2" by lesson id. */
  protected readonly lessonNumbers = computed(() => new Map(
    this.layout.modulesWithLessons().flatMap((m, i) => m.lessons.map((lesson, j) => [lesson.id, `${i + 1}.${j + 1}`] as const)),
  ));

  /** Stands under the last note while there are older ones. */
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');
  private page?: Subscription;
  /** Notes being read again, by id. */
  private readonly reads = new Map<string, Subscription>();
  private destroyed = false;
  /** Notes read again after a picture failed: once each, or a picture that is gone would ask for ever. */
  private reread = new Set<string>();

  constructor() {
    toObservable(this.courseId).pipe(filter(Boolean), takeUntilDestroyed()).subscribe(() => this.restart());

    // The window closes by its X, by Back and by a link: each brings its post up to date.
    this.route.queryParamMap
      .pipe(map(params => params.get('note')), distinctUntilChanged(), pairwise(), takeUntilDestroyed())
      .subscribe(([before]) => {
        if (before) this.refresh(before);
      });

    // The end is drawn anew after each page, so a page too short to fill the screen asks for the next one.
    effect(onCleanup => {
      const end = this.end()?.nativeElement;
      if (!end) return;
      const observer = new IntersectionObserver(
        entries => {
          if (entries.some(e => e.isIntersecting)) this.load();
        },
        // A margin counts only against the box that scrolls, which here is not the window.
        { root: this.host.closest('.page-scroll'), rootMargin: '0px 0px 1200px 0px' },
      );
      observer.observe(end);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnDestroy(): void {
    this.page?.unsubscribe();
    this.destroyed = true;
    this.reads.forEach(read => read.unsubscribe());
  }

  /** The first page, then each older one. A failed call is retried by calling this again. */
  load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.page = this.boardService.courseNotes(this.courseId(), this.nextCursor()).subscribe({
      next: page => {
        this.items.update(items => {
          const known = new Set(items?.map(i => i.note.id));
          return [...(items ?? []), ...page.items.filter(i => !known.has(i.note.id))];
        });
        this.nextCursor.set(page.nextCursor);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'The notes could not be loaded.'));
        this.loading.set(false);
      },
    });
  }

  act(noteId: string, what: 'edit' | 'delete'): void {
    this.acting.set([{ noteId, what }]);
  }

  openNote(noteId: string): void {
    // One still on its way would open over this note's window.
    this.acting.set([]);
    this.router.navigate([], { relativeTo: this.route, queryParams: { note: noteId }, queryParamsHandling: 'merge' });
  }

  closeNote(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { note: null, comment: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onReacted(noteId: string, reaction: BoardReaction): void {
    this.patch(noteId, note => ({
      ...note,
      reactions: [...note.reactions.filter(r => r.emoji !== reaction.emoji), reaction],
    }));
    // A read on its way may have left before the reaction was saved, and would take it off the post.
    if (this.reads.has(noteId)) this.refresh(noteId);
  }

  onReactionFailed(noteId: string, err: HttpErrorResponse): void {
    if (err.status === 404) this.onGone(noteId);
    else this.toast.error(apiErrorMessage(err, 'Could not save your reaction.'));
  }

  onPictureFailed(noteId: string): void {
    if (this.reread.has(noteId)) return;
    this.reread.add(noteId);
    this.refresh(noteId);
  }

  /** Deleted here, or found deleted: its post goes, and its window too. */
  onDeleted(noteId: string): void {
    this.acting.update(acts => acts.filter(a => a.noteId !== noteId));
    this.items.update(items => items && items.filter(i => i.note.id !== noteId));
    if (this.openNotes().some(n => n.noteId === noteId)) this.closeNote();
  }

  onGone(noteId: string): void {
    this.toast.info(REMOVED);
    this.onDeleted(noteId);
  }

  /** Reads one note of the feed again; only the last read asked for counts. A failure leaves the post as it was. */
  refresh(noteId: string): void {
    if (this.destroyed || !this.items()?.some(i => i.note.id === noteId)) return;
    this.reads.get(noteId)?.unsubscribe();
    const read = new Subscription();
    this.reads.set(noteId, read);
    const done = () => {
      if (this.reads.get(noteId) === read) this.reads.delete(noteId);
    };
    read.add(this.boardService.getNote(noteId).pipe(finalize(done)).subscribe({
      next: note => this.patch(noteId, () => note),
      error: err => {
        if (err.status === 404) this.onDeleted(noteId);
      },
    }));
  }

  /** For a write that ends after its window closed. */
  protected readonly lateWrite = (noteId: string) => () => this.refresh(noteId);

  private restart(): void {
    this.page?.unsubscribe();
    this.items.set(null);
    this.nextCursor.set(null);
    this.loading.set(false);
    this.acting.set([]);
    this.reread = new Set();
    this.load();
  }

  private patch(noteId: string, change: (note: BoardNoteResponse) => BoardNoteResponse): void {
    this.items.update(items => items && items.map(i => (i.note.id === noteId ? { ...i, note: change(i.note) } : i)));
  }
}
