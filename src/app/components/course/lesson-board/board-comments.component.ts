import {
  Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, computed, effect, inject, input, output, signal,
  untracked, viewChild, viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, filter, firstValueFrom, interval, map, switchMap } from 'rxjs';
import { BoardService } from '../../../services';
import { ButtonComponent, ToastService } from '../../../shared/components';
import { BoardCommentResponse, BoardPerson, BoardReaction, CursorPage } from '../../../shared/models';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { BoardCommentComponent, COMMENT_COUNT_FROM, COMMENT_TEXT_MAX } from './board-comment.component';
import { BoardPicturesComponent } from './board-pictures.component';
import { BoardTextBoxComponent } from './board-text-box.component';
import { CommentList, mergeNewest, without } from './comment-list';
import { excerptText, toStored } from './mention-text';
import { PictureDraft } from './picture-draft';

const RELOAD_MS = 15_000;
const MARK_MS = 2_000;

const oldestFirst = (page: CursorPage<BoardCommentResponse>): CommentList =>
  ({ items: [...page.items].reverse(), cursor: page.nextCursor });

/** The conversation under a note. Made anew for each note. */
@Component({
  selector: 'app-board-comments',
  imports: [ButtonComponent, BoardCommentComponent, BoardPicturesComponent, BoardTextBoxComponent],
  templateUrl: './board-comments.component.html',
  styleUrl: './board-comments.component.scss',
  host: { tabindex: '-1' },
})
export class BoardCommentsComponent implements OnInit {
  private readonly boardService = inject(BoardService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  noteId = input.required<string>();
  lessonId = input.required<string>();
  /** The comment `?comment=` names; it may change while the post is open. */
  commentId = input<string | null>(null);
  /** Told of a write that ends after the post is closed, when `changed` can no longer be heard. */
  lateWrite = input<() => void>(() => undefined);
  /** The number of comments changed: the board reads again. */
  changed = output<void>();
  /** The note no longer exists. */
  gone = output<void>();

  private readonly list = signal<CommentList>({ items: [], cursor: null });
  readonly comments = computed(() => this.list().items);
  readonly hasEarlier = computed(() => !!this.list().cursor);
  readonly loaded = signal(false);
  readonly loadError = signal('');
  readonly loadingEarlier = signal(false);
  readonly marked = signal<string | null>(null);
  readonly draft = signal('');
  readonly draftPeople = signal<BoardPerson[]>([]);
  readonly pictures = new PictureDraft(this.boardService, this.toast);
  readonly replyingTo = signal<BoardCommentResponse | null>(null);
  readonly sending = signal(false);
  readonly error = signal('');

  private readonly items = viewChildren(BoardCommentComponent);
  private readonly box = viewChild<BoardTextBoxComponent>('box');
  private readonly reload$ = new Subject<boolean>();
  /** Each newest page read, or false for a read that failed. */
  private readonly read$ = new Subject<boolean>();
  private destroyed = false;
  /** What the comment on its way holds, or held for the last one. */
  private sent = { text: '', pictures: [] as string[] };
  /** Counts the jumps, so that only the last one asked for scrolls. */
  private jumps = 0;
  private markTimer?: ReturnType<typeof setTimeout>;

  protected readonly max = COMMENT_TEXT_MAX;
  protected readonly countFrom = COMMENT_COUNT_FROM;
  protected readonly length = computed(() => toStored(this.draft(), this.draftPeople()).length);
  protected readonly ready = computed(() =>
    this.draft().trim().length > 0 && this.length() <= COMMENT_TEXT_MAX && !this.pictures.busy());
  protected readonly replyExcerpt = computed(() => {
    const to = this.replyingTo();
    return to ? excerptText(to.content.slice(0, 80), to.mentions) : '';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.pictures.reset();
      clearTimeout(this.markTimer);
    });

    // One read at a time; `false` drops the answer on its way, which a write has made old.
    this.reload$
      .pipe(
        switchMap(read => read
          ? this.boardService.comments(this.noteId()).pipe(
              map(oldestFirst),
              catchError(err => {
                if (err.status === 404) this.gone.emit();
                else if (!this.loaded()) this.loadError.set(apiErrorMessage(err, 'Failed to load the comments.'));
                this.read$.next(false);
                return EMPTY;
              }),
            )
          : EMPTY),
        takeUntilDestroyed(),
      )
      .subscribe(page => {
        this.takeNewest(page);
        this.read$.next(true);
      });

    interval(RELOAD_MS)
      .pipe(filter(() => document.visibilityState === 'visible'), takeUntilDestroyed())
      .subscribe(() => this.reload$.next(true));

    effect(() => {
      const id = this.commentId();
      if (id && this.loaded()) untracked(() => void this.jumpTo(id));
    });
  }

  ngOnInit(): void {
    this.reload$.next(true);
  }

  async loadEarlier(): Promise<void> {
    if (this.loadingEarlier()) return;
    await this.readEarlier();
    if (!this.destroyed && !this.hasEarlier()) this.element.focus({ preventScroll: true });
  }

  /** Scrolls to a comment and marks it briefly, reading further back until it is found. */
  async jumpTo(id: string): Promise<void> {
    const jump = ++this.jumps;
    const current = () => !this.destroyed && jump === this.jumps;
    const found = () => this.comments().some(c => c.id === id);
    if (!found()) {
      // A new one, which the bell can name before the 15 seconds are over.
      const read = firstValueFrom(this.read$);
      this.reload$.next(true);
      if (!(await read)) return;
    }
    while (current() && !found() && this.hasEarlier()) {
      if (!(await this.readEarlier())) return;
    }
    if (!current()) return;
    if (!found()) {
      this.toast.info('This was removed.');
      return;
    }
    this.marked.set(id);
    clearTimeout(this.markTimer);
    this.markTimer = setTimeout(() => this.marked.set(null), MARK_MS);
    this.scrollTo(id, 'center');
  }

  replyTo(comment: BoardCommentResponse): void {
    this.replyingTo.set(comment);
    this.box()?.focus();
  }

  cancelReply(): void {
    this.replyingTo.set(null);
    this.box()?.focus();
  }

  /** Something written here, or in an edit, that closing the post would lose. */
  unsaved(): boolean {
    // A comment on its way is posted whether or not the post stays; a refusal then shows a toast.
    const sent = this.sending() ? this.sent : null;
    const text = this.draft();
    return (!!text.trim() && text !== sent?.text)
      || this.pictures.pictures().some(p => !sent?.pictures.includes(p.id))
      || this.pictures.tiles().length > 0
      || this.items().some(i => i.changed());
  }

  submit(): void {
    if (!this.ready() || this.sending()) return;
    this.sending.set(true);
    this.error.set('');
    const sent = (this.sent = { text: this.draft(), pictures: this.pictures.ids() });
    this.boardService
      .addComment(this.noteId(), {
        content: toStored(sent.text, this.draftPeople()),
        replyToId: this.replyingTo()?.id ?? null,
        attachmentIds: sent.pictures,
      })
      .subscribe({
        next: comment => {
          if (this.destroyed) {
            this.lateWrite()();
            return;
          }
          this.sending.set(false);
          // Text typed while it was on its way stays.
          if (this.draft() === sent.text) {
            this.draft.set('');
            this.draftPeople.set([]);
          }
          sent.pictures.forEach(id => this.pictures.pictures.update(all => all.filter(p => p.id !== id)));
          this.replyingTo.set(null);
          this.list.update(l => ({ ...l, items: [...l.items.filter(c => c.id !== comment.id), comment] }));
          // A read asked for before the post would not hold it. Before the first one, this is that one.
          this.reload$.next(true);
          this.changed.emit();
          this.scrollTo(comment.id, 'nearest');
        },
        error: err => {
          if (this.destroyed) {
            this.toast.error(apiErrorMessage(err, 'Could not post the comment.'));
            return;
          }
          this.sending.set(false);
          this.error.set(apiErrorMessage(err, 'Could not post the comment.'));
          // A 404 may be the note or the message answered: the read tells which.
          if (err.status === 404) {
            this.replyingTo.set(null);
            this.reload$.next(true);
          }
        },
      });
  }

  onSaved(comment: BoardCommentResponse): void {
    this.reload$.next(false);
    this.list.update(l => ({ ...l, items: l.items.map(c => (c.id === comment.id ? comment : c)) }));
  }

  onReacted(id: string, reaction: BoardReaction): void {
    this.reload$.next(false);
    this.list.update(l => ({
      ...l,
      items: l.items.map(c => c.id === id
        ? { ...c, reactions: [...c.reactions.filter(r => r.emoji !== reaction.emoji), reaction] }
        : c),
    }));
  }

  onRemoved(id: string): void {
    this.drop(id);
    this.element.focus({ preventScroll: true });
  }

  /** A write was told the comment is not there. */
  onGone(id: string): void {
    this.drop(id);
    this.toast.info('This was removed.');
    this.reload$.next(true);
  }

  private drop(id: string): void {
    this.reload$.next(false);
    if (this.replyingTo()?.id === id) this.replyingTo.set(null);
    this.list.update(l => ({ ...l, items: without(l.items, id) }));
    this.changed.emit();
  }

  private takeNewest(page: CommentList): void {
    const editing = new Set(this.items().filter(i => i.editor()).map(i => i.comment().id));
    const before = this.comments();
    const after = mergeNewest(this.list(), page, editing);
    // What is being typed in stays where it is on the screen, whatever comes in or goes above it.
    const focused = document.activeElement as HTMLElement | null;
    const writing = focused && this.element.contains(focused) && focused.closest('.composer, .comment__edit');
    // A box scrolled out of view is left alone: the person is reading, and that is what must stay.
    const typing = writing && this.onScreen(focused) ? focused : undefined;
    this.holding(typing, () => this.list.set(after));
    this.loadError.set('');
    // Someone else wrote or deleted: the note's count on the board follows.
    if (this.loaded() && before.map(c => c.id).join() !== after.items.map(c => c.id).join()) this.changed.emit();
    this.loaded.set(true);
  }

  /** False when the read failed or was already running. */
  private async readEarlier(): Promise<boolean> {
    const cursor = this.list().cursor;
    if (!cursor || this.loadingEarlier()) return false;
    this.loadingEarlier.set(true);
    try {
      const page = oldestFirst(await firstValueFrom(this.boardService.comments(this.noteId(), cursor)));
      if (this.destroyed) return false;
      // Measured now, not before the request: the person may have scrolled meanwhile.
      this.holding(this.items()[0]?.element, () => this.list.update(l => {
        const have = new Set(l.items.map(c => c.id));
        return { items: [...page.items.filter(c => !have.has(c.id)), ...l.items], cursor: page.cursor };
      }));
      return true;
    } catch (err) {
      if (!this.destroyed) this.toast.error(apiErrorMessage(err as never, 'Failed to load earlier comments.'));
      return false;
    } finally {
      this.loadingEarlier.set(false);
    }
  }

  private onScreen(element: HTMLElement): boolean {
    const view = this.element.closest('.post')?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return !!view && box.bottom > view.top && box.top < view.bottom;
  }

  /** Changes the list and scrolls the post so that `anchor` does not move on the screen. */
  private holding(anchor: HTMLElement | undefined, change: () => void): void {
    const top = anchor?.getBoundingClientRect().top ?? 0;
    change();
    if (!anchor) return;
    afterNextRender(() => {
      const scroller = this.element.closest<HTMLElement>('.post');
      if (scroller && anchor.isConnected) scroller.scrollTop += anchor.getBoundingClientRect().top - top;
    }, { injector: this.injector });
  }

  private scrollTo(id: string, block: ScrollLogicalPosition): void {
    afterNextRender(
      () => this.items().find(i => i.comment().id === id)?.element.scrollIntoView({ block }),
      { injector: this.injector },
    );
  }
}
