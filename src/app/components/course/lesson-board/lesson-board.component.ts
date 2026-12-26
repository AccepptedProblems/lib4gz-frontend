import { Component, DestroyRef, ElementRef, HostListener, computed, effect, inject, model, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkDrag, CdkDragEnd, CdkDragMove } from '@angular/cdk/drag-drop';
import { EMPTY, Subject, catchError, distinctUntilChanged, filter, interval, map, pairwise, switchMap } from 'rxjs';
import { AuthService, BoardService } from '../../../services';
import { BoardColor, BoardNoteFace, BoardPerson, BoardResponse } from '../../../shared/models';
import { ToastService } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';
import { BOARD_HEIGHT, BOARD_WIDTH, NOTE_SIDE, Point, fits, slideInward } from './board-geometry';
import { BoardNoteFaceComponent } from './board-note-face.component';
import { BoardComposerComponent } from './board-composer.component';
import { BoardPostComponent } from './board-post.component';
import { toStored } from './mention-text';
import { PictureDraft } from './picture-draft';

const RELOAD_MS = 30_000;
const REMOVED = 'This was removed.';

/** The "Create a new note" menu: where it opened on the slate, and the spot it stands for. */
interface SpotMenu {
  left: number;
  top: number;
  spot: Point;
}

/** The whiteboard of one lesson, shown in its Summary tab. */
@Component({
  selector: 'app-lesson-board',
  imports: [CdkDrag, BoardNoteFaceComponent, BoardComposerComponent, BoardPostComponent],
  templateUrl: './lesson-board.component.html',
  styleUrl: './lesson-board.component.scss',
})
export class LessonBoardComponent {
  private readonly parent = inject(CourseLessonComponent);
  private readonly boardService = inject(BoardService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** The note being moved by tapping a free spot: the way to move on a phone. */
  move = model<string | null>(null);
  /** The note `?note=` names, as a list so that each note gets a post of its own. */
  protected readonly openPosts = toSignal(
    this.route.queryParamMap.pipe(map(params => params.get('note')), map(noteId => (noteId ? [{ noteId }] : []))),
    { initialValue: [] as { noteId: string }[] },
  );
  protected readonly openComment = toSignal(
    this.route.queryParamMap.pipe(map(params => params.get('comment'))),
    { initialValue: null },
  );
  /** The pictures of the note being written, kept like its colour and text. */
  readonly pictures = new PictureDraft(this.boardService, this.toast);

  board = signal<BoardResponse | null>(null);
  loadError = signal('');
  /** The server's sentence for the last refused write. */
  notice = signal('');
  private readonly menu = signal<SpotMenu | null>(null);
  /** Where the mouse would put a note, and where a dragged note would land. */
  private readonly pointer = signal<Point | null>(null);
  private readonly drag = signal<{ id: string; spot: Point } | null>(null);
  /** Where the note being written goes; null while the composer is closed. */
  spot = signal<Point | null>(null);
  draftColor = signal<BoardColor>('YELLOW');
  draftContent = signal('');
  draftPeople = signal<BoardPerson[]>([]);
  composerError = signal('');
  /** A pin or a move is on its way. */
  writing = signal(false);

  private readonly surface = viewChild<ElementRef<HTMLElement>>('surface');
  private readonly slate = viewChild<ElementRef<HTMLElement>>('slate');
  private readonly menuItem = viewChild<ElementRef<HTMLButtonElement>>('menuItem');
  private readonly reload$ = new Subject<string | null>();
  private dragging = false;
  private destroyed = false;
  /** Counts the lessons shown, so the answer to a write of an earlier one is dropped. */
  private visit = 0;
  /** From `pointerdown`: Safari before 18.2 does not say it on the click. */
  private pressedBy = '';

  /** Dragging needs a pointer that can hover; a finger moves a note through `move`. */
  protected readonly canDrag = !window.matchMedia('(hover: none)').matches;
  protected readonly side = NOTE_SIDE;
  protected readonly boardLessonId = computed(() => this.parent.lessonId());
  protected readonly me = computed(() => this.authService.currentUser()?.id);

  /** Why no new note can be pinned, or empty. The teacher is bound by the board's limit only. */
  protected readonly limit = computed(() => {
    const board = this.board();
    if (!board) return '';
    if (board.notes.length >= board.maxNotes) return 'This board is full.';
    if (!this.parent.isTeacher() && board.myNoteCount >= board.maxNotesPerPerson) {
      return `You already have ${board.myNoteCount} notes on this board.`;
    }
    return '';
  });

  /** The hand over a free spot or a bad one; the plain pointer when nothing can be put down. */
  protected readonly hand = computed<'free' | 'blocked' | null>(() => {
    const spot = this.pointer();
    const moving = this.movingNote();
    if (!spot || this.writing() || (!moving && this.limit())) return null;
    return this.isFree(spot, moving?.id) ? 'free' : 'blocked';
  });

  protected readonly dragBlocked = computed(() => {
    const drag = this.drag();
    return drag && !this.isFree(drag.spot, drag.id) ? drag.id : null;
  });

  protected readonly limitLine = computed(() =>
    !this.move() && this.limit() !== this.notice() ? this.limit() : '');

  /** How many lines are shown under the board; their height comes out of the board's. */
  protected readonly lines = computed(() =>
    [this.move(), this.notice(), this.limitLine()].filter(Boolean).length);

  /** The menu goes by itself when a reload fills its spot or the board. */
  protected readonly openMenu = computed(() => {
    const menu = this.menu();
    return menu && !this.limit() && !this.movingNote() && this.isFree(menu.spot) ? menu : null;
  });

  constructor() {
    effect(() => this.menuItem()?.nativeElement.focus({ preventScroll: true }));
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.pictures.reset();
    });

    // `?note=` changes by a press, a link and Back: each new note clears the removed line, and
    // the board reads again when a post closes, so what was saved in it shows.
    this.route.queryParamMap
      .pipe(map(params => params.get('note')), distinctUntilChanged(), pairwise(), takeUntilDestroyed())
      .subscribe(([before, now]) => {
        if (now) this.clearRemoved();
        else if (before) this.reload();
      });

    // One read at a time: a newer one, or `null`, drops the answer on its way.
    this.reload$
      .pipe(
        switchMap(lessonId => lessonId
          ? this.boardService.get(lessonId).pipe(catchError(err => {
              if (!this.board()) this.loadError.set(apiErrorMessage(err, 'Failed to load the board.'));
              return EMPTY;
            }))
          : EMPTY),
        takeUntilDestroyed(),
      )
      .subscribe(board => {
        this.loadError.set('');
        this.board.set(board);
        // The note being moved may have been deleted meanwhile.
        if (this.move() && !this.movingNote()) this.move.set(null);
        // A menu this board rules out must not come back, and take the focus, after a later read.
        if (this.menu() && !this.openMenu()) this.menu.set(null);
      });

    toObservable(this.parent.lessonId)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => {
        this.visit++;
        this.writing.set(false);
        this.board.set(null);
        this.loadError.set('');
        this.notice.set('');
        this.pointer.set(null);
        this.drag.set(null);
        this.dragging = false;
        this.menu.set(null);
        this.spot.set(null);
        this.draftContent.set('');
        this.draftPeople.set([]);
        this.pictures.reset();
        this.move.set(null);
        this.reload();
      });

    interval(RELOAD_MS)
      .pipe(
        filter(() => document.visibilityState === 'visible' && !this.dragging && !this.writing()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.reload());
  }

  reload(): void {
    this.reload$.next(this.parent.lessonId());
  }

  /** For a write of a closed post. */
  protected readonly lateWrite = () => {
    if (!this.destroyed && !this.writing() && !this.dragging) this.reload();
  };

  onPointerDown(event: PointerEvent): void {
    this.pressedBy = event.pointerType;
  }

  onPointerMove(event: PointerEvent): void {
    // Over a note the pointer is there to open it, not to put one down.
    const onNote = !!(event.target as Element).closest('.slot') && !this.movingNote();
    this.pointer.set(event.pointerType === 'mouse' && !onNote && !this.dragging ? this.pointAt(event) : null);
  }

  onPointerLeave(): void {
    this.pointer.set(null);
  }

  onSurfaceClick(event: MouseEvent): void {
    // A click elsewhere only closes the menu.
    if (this.openMenu()) {
      this.menu.set(null);
      return;
    }
    if (this.dragging || this.writing() || !this.board()) return;
    const moving = this.movingNote();
    if (!moving && this.limit()) return;
    const spot = this.pointAt(event);
    if (!this.isFree(spot, moving?.id)) {
      if (this.pressedBy === 'touch') this.toast.info('No room here');
      return;
    }
    this.notice.set('');
    if (moving) {
      this.moveNote(moving, spot);
    } else {
      const box = this.slate()!.nativeElement.getBoundingClientRect();
      this.menu.set({
        left: (event.clientX - box.left) * 100 / box.width,
        top: (event.clientY - box.top) * 100 / box.height,
        spot,
      });
    }
  }

  createNote(): void {
    const menu = this.openMenu();
    if (!menu) return;
    this.menu.set(null);
    this.composerError.set('');
    this.spot.set(menu.spot);
  }

  /** From the keyboard: the focus goes back to the board, not to the page's start. */
  @HostListener('document:keydown.escape')
  closeMenu(): void {
    if (!this.openMenu()) return;
    this.menu.set(null);
    this.surface()?.nativeElement.focus({ preventScroll: true });
  }

  /** Clicks on the slate are dealt with there. */
  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: Node): void {
    if (!this.slate()?.nativeElement.contains(target)) this.menu.set(null);
  }

  /** The note being written holds something a close would seem to lose. */
  protected readonly draftHeld = () =>
    !!this.draftContent().trim() || this.pictures.pictures().length > 0 || this.pictures.tiles().length > 0;

  discardDraft(): void {
    this.draftContent.set('');
    this.draftPeople.set([]);
    this.pictures.reset();
  }

  /** While a pin is on its way the composer stays, so a refusal is seen. */
  closeComposer(): void {
    if (!this.writing()) this.spot.set(null);
  }

  onNotePress(note: BoardNoteFace, event: Event): void {
    // While a note is being moved a press is a tap on the board.
    if (this.movingNote()) return;
    event.stopPropagation();
    if (this.dragging) return;
    this.menu.set(null);
    this.clearRemoved();
    this.router.navigate([], { relativeTo: this.route, queryParams: { note: note.id }, queryParamsHandling: 'merge' });
  }

  closePost(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { note: null, comment: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onPostGone(): void {
    this.closePost();
    this.notice.set(REMOVED);
    this.reload();
  }

  onPostDeleted(noteId: string): void {
    this.closePost();
    this.board.update(b => b && { ...b, notes: b.notes.filter(n => n.id !== noteId) });
    this.reload();
  }

  /** The Move button of a post: the next tap on a free spot puts the note there. */
  onPostMove(noteId: string): void {
    this.closePost();
    this.notice.set('');
    this.move.set(noteId);
  }

  cancelMove(): void {
    this.move.set(null);
    this.notice.set('');
  }

  onDragStart(): void {
    this.dragging = true;
    this.pointer.set(null);
    this.menu.set(null);
    this.reload$.next(null);
  }

  onDragMove(note: BoardNoteFace, event: CdkDragMove): void {
    this.drag.set({ id: note.id, spot: this.dragTarget(note, event.source) });
  }

  onDragEnd(note: BoardNoteFace, event: CdkDragEnd): void {
    const spot = this.dragTarget(note, event.source);
    // The note is placed by its position again, not by the drag's transform.
    event.source.reset();
    this.drag.set(null);
    // Not at the drag's start: the board grows as the line goes, and the dragged note would jump.
    this.notice.set('');
    // The click that ends a drag comes before this runs, and must not open the note.
    setTimeout(() => (this.dragging = false));
    if ((spot.x !== note.x || spot.y !== note.y) && this.isFree(spot, note.id)) {
      this.moveNote(note, spot);
    } else {
      this.reload();
    }
  }

  pin(): void {
    const spot = this.spot();
    const lessonId = this.parent.lessonId();
    const visit = this.visit;
    if (!spot || this.writing()) return;
    this.writing.set(true);
    this.composerError.set('');
    this.reload$.next(null);
    this.boardService
      .pin(lessonId, {
        ...spot,
        color: this.draftColor(),
        content: toStored(this.draftContent(), this.draftPeople()),
        attachmentIds: this.pictures.ids(),
      })
      .subscribe({
        next: note => {
          if (this.gone(visit)) return;
          this.writing.set(false);
          this.spot.set(null);
          this.draftContent.set('');
          this.draftPeople.set([]);
          this.pictures.reset();
          this.board.update(b => b && { ...b, myNoteCount: b.myNoteCount + 1, notes: [...b.notes, note] });
          this.reload();
        },
        error: err => {
          if (this.gone(visit)) return;
          this.writing.set(false);
          const sentence = apiErrorMessage(err, 'Could not pin the note.');
          // Refused by the board's state: close, so another spot can be picked. The text is kept.
          if (err.status === 409) {
            this.spot.set(null);
            this.notice.set(sentence);
          } else {
            this.composerError.set(sentence);
          }
          this.reload();
        },
      });
  }

  private moveNote(note: BoardNoteFace, spot: Point): void {
    const visit = this.visit;
    this.writing.set(true);
    this.reload$.next(null);
    this.patchNote(note.id, spot);
    this.boardService.move(note.id, spot).subscribe({
      next: face => {
        if (this.gone(visit)) return;
        this.writing.set(false);
        this.patchNote(note.id, { x: face.x, y: face.y });
        this.move.set(null);
        this.reload();
      },
      error: err => {
        if (this.gone(visit)) return;
        this.writing.set(false);
        this.patchNote(note.id, { x: note.x, y: note.y });
        this.notice.set(apiErrorMessage(err, 'Could not move the note.'));
        this.reload();
      },
    });
  }

  private clearRemoved(): void {
    if (this.notice() === REMOVED) this.notice.set('');
  }

  /** The screen or the lesson a write was for is no longer on screen. */
  private gone(visit: number): boolean {
    return this.destroyed || visit !== this.visit;
  }

  private patchNote(id: string, spot: Point): void {
    this.board.update(b => b && { ...b, notes: b.notes.map(n => (n.id === id ? { ...n, x: spot.x, y: spot.y } : n)) });
  }

  private movingNote(): BoardNoteFace | undefined {
    return this.board()?.notes.find(n => n.id === this.move());
  }

  private isFree(spot: Point, except?: string): boolean {
    return fits(spot, (this.board()?.notes ?? []).filter(n => n.id !== except));
  }

  private pointAt(event: MouseEvent): Point {
    const box = this.surface()!.nativeElement.getBoundingClientRect();
    return slideInward({
      x: (event.clientX - box.left) * BOARD_WIDTH / box.width,
      y: (event.clientY - box.top) * BOARD_HEIGHT / box.height,
    });
  }

  private dragTarget(note: BoardNoteFace, drag: CdkDrag): Point {
    const box = this.surface()!.nativeElement.getBoundingClientRect();
    const by = drag.getFreeDragPosition();
    return slideInward({ x: note.x + by.x * BOARD_WIDTH / box.width, y: note.y + by.y * BOARD_HEIGHT / box.height });
  }
}
