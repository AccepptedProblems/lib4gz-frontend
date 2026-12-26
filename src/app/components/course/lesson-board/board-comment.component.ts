import { Component, DestroyRef, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { BoardService } from '../../../services';
import { AvatarComponent, ButtonComponent, DialogComponent, PhotoViewerComponent, ToastService } from '../../../shared/components';
import { BoardCommentResponse, BoardEmoji, BoardPerson, BoardReaction } from '../../../shared/models';
// From its own file, not the pipes barrel: `markdown-it` stays in the board's chunk.
import { BoardMarkdownPipe } from '../../../shared/pipes/board-markdown.pipe';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { BoardPicturesComponent } from './board-pictures.component';
import { BoardReactionsComponent } from './board-reactions.component';
import { BoardTextBoxComponent } from './board-text-box.component';
import { excerptText, taggedIn, toDisplay, toStored } from './mention-text';
import { PictureDraft } from './picture-draft';

export const COMMENT_TEXT_MAX = 600;
/** From here on the count shows. */
export const COMMENT_COUNT_FROM = 500;

/** One comment of a post, with its own edit and delete. */
@Component({
  selector: 'app-board-comment',
  imports: [
    DatePipe,
    AvatarComponent,
    ButtonComponent,
    DialogComponent,
    PhotoViewerComponent,
    BoardMarkdownPipe,
    BoardPicturesComponent,
    BoardReactionsComponent,
    BoardTextBoxComponent,
  ],
  templateUrl: './board-comment.component.html',
  styleUrl: './board-comment.component.scss',
  host: {
    tabindex: '-1',
    '(keydown.escape)': 'onEscape($event)',
  },
})
export class BoardCommentComponent {
  private readonly boardService = inject(BoardService);
  private readonly toast = inject(ToastService);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  comment = input.required<BoardCommentResponse>();
  lessonId = input.required<string>();
  marked = input(false);

  reply = output<void>();
  /** The quote of the message answered was pressed. */
  jump = output<string>();
  saved = output<BoardCommentResponse>();
  removed = output<void>();
  reacted = output<BoardReaction>();
  /** The server no longer has it. */
  gone = output<void>();

  /** The pictures of the edit under way; null while not editing. */
  readonly editor = signal<PictureDraft | null>(null);
  readonly editText = signal('');
  readonly editPeople = signal<BoardPerson[]>([]);
  readonly editError = signal('');
  readonly saving = signal(false);
  readonly discarding = signal(false);
  readonly confirmingDelete = signal(false);
  readonly deleting = signal(false);
  readonly viewerOpen = signal(false);
  readonly viewerIndex = signal(0);
  private destroyed = false;
  /** What the edit started from, to know whether Esc would lose something. */
  private before = { text: '', pictures: '' };

  protected readonly max = COMMENT_TEXT_MAX;
  protected readonly countFrom = COMMENT_COUNT_FROM;
  protected readonly length = computed(() => toStored(this.editText(), this.editPeople()).length);
  protected readonly ready = computed(() =>
    this.editText().trim().length > 0 && this.length() <= COMMENT_TEXT_MAX && !this.editor()?.busy());
  protected readonly excerpt = computed(() =>
    excerptText(this.comment().replyTo?.excerpt ?? '', this.comment().mentions));
  protected readonly viewerPhotos = computed(() =>
    this.comment().attachments.map((a, i) => ({ url: a.url, alt: `Picture ${i + 1}` })));

  protected readonly sendReaction = (emoji: BoardEmoji, mine: boolean) => mine
    ? this.boardService.reactComment(this.comment().id, emoji)
    : this.boardService.unreactComment(this.comment().id, emoji);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.editor()?.reset();
    });
  }

  openPicture(index: number): void {
    this.viewerIndex.set(index);
    this.viewerOpen.set(true);
  }

  startEdit(): void {
    const comment = this.comment();
    const people = taggedIn(comment.content, comment.mentions);
    this.editPeople.set(people);
    this.editText.set(toDisplay(comment.content, people));
    this.editError.set('');
    this.editor.set(new PictureDraft(this.boardService, this.toast, comment.attachments));
    this.before = { text: this.editText(), pictures: this.editor()!.ids().join() };
  }

  /** Cancel and Esc: a changed edit is dropped only after asking. */
  cancelEdit(): void {
    if (!this.editor() || this.saving()) return;
    if (this.changed()) this.discarding.set(true);
    else this.closeEdit();
  }

  /** An edit is under way and holds a change. */
  changed(): boolean {
    const draft = this.editor();
    return !!draft && (this.editText() !== this.before.text || draft.ids().join() !== this.before.pictures
      || draft.tiles().length > 0);
  }

  closeEdit(): void {
    this.discarding.set(false);
    this.editor()?.reset();
    this.editor.set(null);
    this.element.focus({ preventScroll: true });
  }

  save(): void {
    const draft = this.editor();
    if (!draft || !this.ready() || this.saving()) return;
    this.saving.set(true);
    this.editError.set('');
    const content = toStored(this.editText(), this.editPeople());
    this.boardService.updateComment(this.comment().id, { content, attachmentIds: draft.ids() }).subscribe({
      next: comment => {
        if (this.destroyed) return;
        this.saving.set(false);
        this.saved.emit(comment);
        this.closeEdit();
      },
      error: err => {
        if (this.destroyed) {
          this.toast.error(apiErrorMessage(err, 'Could not save the comment.'));
          return;
        }
        this.saving.set(false);
        if (err.status === 404) this.gone.emit();
        else this.editError.set(apiErrorMessage(err, 'Could not save the comment.'));
      },
    });
  }

  cancelDelete(): void {
    if (!this.deleting()) this.confirmingDelete.set(false);
  }

  remove(): void {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.boardService.removeComment(this.comment().id).subscribe({
      next: () => {
        if (!this.destroyed) this.removed.emit();
      },
      error: err => {
        if (this.destroyed) return;
        this.deleting.set(false);
        this.confirmingDelete.set(false);
        if (err.status === 404) this.gone.emit();
        else this.toast.error(apiErrorMessage(err, 'Could not delete the comment.'));
      },
    });
  }

  onReactionFailed(err: HttpErrorResponse): void {
    if (err.status === 404) this.gone.emit();
    else this.toast.error(apiErrorMessage(err, 'Could not save your reaction.'));
  }

  /** Esc closes what this comment has open, and stops there so the post stays. */
  onEscape(event: Event): void {
    if (this.confirmingDelete()) this.cancelDelete();
    else if (this.discarding()) this.discarding.set(false);
    else if (this.editor()) this.cancelEdit();
    else return;
    event.stopPropagation();
  }
}
