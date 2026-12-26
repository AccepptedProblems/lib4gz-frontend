import {
  Component, DestroyRef, ElementRef, HostListener, OnInit, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { tap } from 'rxjs';
import { A11yModule } from '@angular/cdk/a11y';
import { BoardService } from '../../../services';
import { AvatarComponent, ButtonComponent, DialogComponent, PhotoViewerComponent, ToastService } from '../../../shared/components';
import { BoardColor, BoardEmoji, BoardNoteResponse, BoardPerson, BoardReaction } from '../../../shared/models';
// From its own file, not the pipes barrel: `markdown-it` stays in the board's chunk.
import { BoardMarkdownPipe } from '../../../shared/pipes/board-markdown.pipe';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { BoardComposerComponent } from './board-composer.component';
import { BoardCommentsComponent } from './board-comments.component';
import { BoardReactionsComponent } from './board-reactions.component';
import { taggedIn, toDisplay, toStored } from './mention-text';
import { PictureDraft } from './picture-draft';

/** One note opened as a post, over the board. Made anew for each note. */
@Component({
  selector: 'app-board-post',
  imports: [
    A11yModule,
    DatePipe,
    AvatarComponent,
    ButtonComponent,
    DialogComponent,
    PhotoViewerComponent,
    BoardMarkdownPipe,
    BoardComposerComponent,
    BoardCommentsComponent,
    BoardReactionsComponent,
  ],
  templateUrl: './board-post.component.html',
  styleUrl: './board-post.component.scss',
})
export class BoardPostComponent implements OnInit {
  private readonly boardService = inject(BoardService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  noteId = input.required<string>();
  /** The comment `?comment=` names. */
  commentId = input<string | null>(null);
  /** Told of a write that ends after the post is closed, when `changed` can no longer be heard. */
  lateWrite = input<() => void>(() => undefined);
  /** Off where no board is on screen: Move needs one. */
  movable = input(true);
  /** Only the edit box or the delete question, with no post behind it; closing it closes the post. */
  only = input<'edit' | 'delete' | null>(null);
  closed = output<void>();
  /** The note no longer exists. */
  gone = output<void>();
  deleted = output<string>();
  /** A write of this person's went through: the board reads again. */
  changed = output<void>();
  move = output<string>();

  note = signal<BoardNoteResponse | null>(null);
  loadError = signal('');
  /** The pictures of the edit under way; null while the note is not being edited. */
  editor = signal<PictureDraft | null>(null);
  editColor = signal<BoardColor>('YELLOW');
  editContent = signal('');
  editPeople = signal<BoardPerson[]>([]);
  editError = signal('');
  saving = signal(false);
  /** The kebab's menu, with Edit and Delete. */
  menuOpen = signal(false);
  confirmingDelete = signal(false);
  deleting = signal(false);
  /** The way out waiting for the person to say that what they wrote may go. */
  leaving = signal<(() => void) | null>(null);
  viewerOpen = signal(false);
  viewerIndex = signal(0);
  private destroyed = false;
  private readonly comments = viewChild(BoardCommentsComponent);
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  /** What the edit of the note started from. */
  private before = { content: '', color: '', pictures: '' };
  private pressedOn: EventTarget | null = null;

  protected readonly viewerPhotos = computed(() =>
    (this.note()?.attachments ?? []).map((a, i) => ({ url: a.url, alt: `Picture ${i + 1}` })));

  protected readonly sendReaction = (emoji: BoardEmoji, mine: boolean) =>
    (mine ? this.boardService.react(this.noteId(), emoji) : this.boardService.unreact(this.noteId(), emoji)).pipe(
      tap(() => {
        if (this.destroyed) this.lateWrite()();
      }),
    );

  constructor() {
    effect(() => this.menu()?.nativeElement.querySelector('button')?.focus({ preventScroll: true }));
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.editor()?.reset();
    });
  }

  ngOnInit(): void {
    this.boardService.getNote(this.noteId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: note => {
        this.note.set(note);
        if (this.only() === 'edit') this.startEdit();
        if (this.only() === 'delete') this.confirmingDelete.set(true);
      },
      error: err => {
        if (err.status === 404) this.gone.emit();
        else if (this.only()) {
          this.toast.error(apiErrorMessage(err, 'Failed to load the note.'));
          this.closed.emit();
        } else this.loadError.set(apiErrorMessage(err, 'Failed to load the note.'));
      },
    });
  }

  /** X, a press beside the post and Esc: asks first when a comment or an edit would be lost. */
  requestClose(): void {
    this.leave(() => this.closed.emit());
  }

  requestMove(noteId: string): void {
    this.leave(() => this.move.emit(noteId));
  }

  onEscape(event: Event): void {
    // Or the question it opens would hear the same key.
    event.stopPropagation();
    if (this.menuOpen()) this.closeMenu();
    else this.requestClose();
  }

  /** Focus goes back to the kebab, where a dialog opened from the menu returns it too. */
  closeMenu(): void {
    this.menuOpen.set(false);
    this.menuButton()?.nativeElement.focus({ preventScroll: true });
  }

  /** Two items at most, so up and down both go to the other one. */
  onMenuArrow(event: Event): void {
    event.preventDefault();
    const items = Array.from(this.menu()!.nativeElement.querySelectorAll('button'));
    items.find(item => item !== document.activeElement)?.focus();
  }

  /** Esc with the focus nowhere, which the post itself does not hear. */
  @HostListener('document:keydown.escape', ['$event'])
  onDocumentEscape(event: Event): void {
    if (event.target !== document.body || this.editor() || this.confirmingDelete()) return;
    // A dialog or the photo viewer over the post takes its own Esc.
    if (document.querySelector('.dialog, .viewer')) return;
    if (this.menuOpen()) this.closeMenu();
    else this.requestClose();
  }

  private leave(go: () => void): void {
    if (this.comments()?.unsaved()) this.leaving.set(go);
    else go();
  }

  onLayerPress(event: PointerEvent): void {
    // A press outside the open menu only closes the menu.
    if (this.menuOpen() && !(event.target as Element).closest('.post__options')) {
      this.menuOpen.set(false);
      this.pressedOn = null;
      return;
    }
    this.pressedOn = event.target;
  }

  /** A press beside the post closes it: one that began there, not a text selection let go there. */
  onLayerClick(event: MouseEvent): void {
    if (event.target === event.currentTarget && this.pressedOn === event.currentTarget) this.requestClose();
  }

  openPicture(index: number): void {
    this.viewerIndex.set(index);
    this.viewerOpen.set(true);
  }

  onReacted(reaction: BoardReaction): void {
    this.note.update(note => note && {
      ...note,
      reactions: [...note.reactions.filter(r => r.emoji !== reaction.emoji), reaction],
    });
    this.changed.emit();
  }

  onReactionFailed(err: HttpErrorResponse): void {
    if (err.status === 404) this.gone.emit();
    else this.toast.error(apiErrorMessage(err, 'Could not save your reaction.'));
  }

  startEdit(): void {
    const note = this.note();
    if (!note) return;
    this.editColor.set(note.color);
    const people = taggedIn(note.content, note.mentions);
    this.editPeople.set(people);
    this.editContent.set(toDisplay(note.content, people));
    this.editError.set('');
    this.editor.set(new PictureDraft(this.boardService, this.toast, note.attachments));
    this.before = { content: this.editContent(), color: note.color, pictures: this.editor()!.ids().join() };
  }

  protected readonly editChanged = (): boolean => {
    const draft = this.editor();
    return !!draft && (this.editContent() !== this.before.content || this.editColor() !== this.before.color
      || draft.ids().join() !== this.before.pictures || draft.tiles().length > 0);
  };

  cancelEdit(): void {
    if (this.saving()) return;
    this.editor()?.reset();
    this.editor.set(null);
    if (this.only()) this.closed.emit();
  }

  save(): void {
    const draft = this.editor();
    if (!draft || this.saving()) return;
    this.saving.set(true);
    this.editError.set('');
    this.boardService
      .updateNote(this.noteId(), {
        content: toStored(this.editContent(), this.editPeople()),
        color: this.editColor(),
        attachmentIds: draft.ids(),
      })
      .subscribe({
        next: note => {
          if (this.destroyed) {
            this.lateWrite()();
            return;
          }
          this.saving.set(false);
          this.note.set(note);
          this.editor.set(null);
          this.changed.emit();
          if (this.only()) this.closed.emit();
        },
        error: err => {
          if (this.destroyed) {
            this.toast.error(apiErrorMessage(err, 'Could not save the note.'));
            return;
          }
          this.saving.set(false);
          if (err.status === 404) this.gone.emit();
          else this.editError.set(apiErrorMessage(err, 'Could not save the note.'));
        },
      });
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.confirmingDelete.set(false);
    if (this.only()) this.closed.emit();
  }

  remove(): void {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.boardService.removeNote(this.noteId()).subscribe({
      next: () => {
        if (this.destroyed) this.lateWrite()();
        else this.deleted.emit(this.noteId());
      },
      error: err => {
        if (this.destroyed) return;
        this.deleting.set(false);
        this.confirmingDelete.set(false);
        if (err.status === 404) this.gone.emit();
        else {
          this.toast.error(apiErrorMessage(err, 'Could not delete the note.'));
          if (this.only()) this.closed.emit();
        }
      },
    });
  }
}
