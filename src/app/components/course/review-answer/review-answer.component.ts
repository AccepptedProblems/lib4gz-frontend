import {
  Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AnswerMark, AttachmentResponse, StudentAnswerResponse } from '../../../shared/models';
import {
  ButtonComponent, PhotoViewerComponent, TextareaComponent, ToastService, ViewerPhoto,
} from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { AnswerMarksService } from './answer-marks.service';

/**
 * One student's answer as a teacher reviews it: the text, the photos, right or wrong, and a comment.
 * The host says with `canMark` whether the answer can be marked, and reads it again on `stale`.
 */
@Component({
  selector: 'app-review-answer',
  imports: [ButtonComponent, PhotoViewerComponent, TextareaComponent],
  templateUrl: './review-answer.component.html',
  styleUrl: './review-answer.component.scss',
})
export class ReviewAnswerComponent {
  private readonly marks = inject(AnswerMarksService);
  private readonly toast = inject(ToastService);
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private destroyed = false;

  answer = input.required<StudentAnswerResponse | null>();
  photos = input<AttachmentResponse[]>([]);
  studentName = input.required<string>();
  canMark = input<boolean>(false);

  /** The answer as the server saved it, after a mark or a comment. */
  answerChange = output<StudentAnswerResponse>();
  /** The answer changed on the server: read it and its photos again. */
  stale = output<void>();
  photoError = output<void>();

  private readonly answerId = computed(() => this.answer()?.id ?? null);

  held = computed(() => {
    const answer = this.answer();
    return answer && this.marks.newest(answer);
  });
  private readonly pending = computed(() => {
    const held = this.held();
    return held && this.marks.pending(held);
  });
  /** A press shows at once, before the server has answered. */
  mark = computed<AnswerMark | null>(() => {
    const pending = this.pending();
    return pending ? pending.mark : this.held()?.mark ?? null;
  });
  markedByKey = computed(() => !this.pending() && !!this.held()?.mark && this.held()?.markSource === 'KEY');

  text = computed(() => {
    const text = this.held()?.answer;
    return text?.trim() ? text : null;
  });
  comment = computed(() => {
    const comment = this.held()?.teacherComment;
    return comment?.trim() ? comment : null;
  });

  /** Kept by id: fresh links leave the viewer open, and a photo that goes away closes it. */
  openPhotoId = signal<string | null>(null);
  viewerIndex = computed(() => this.photos().findIndex(p => p.id === this.openPhotoId()));
  viewerPhotos = computed<ViewerPhoto[]>(() =>
    this.photos().map((p, i) => ({ url: p.url, alt: `Photo ${i + 1} from ${this.studentName()}` })));

  // A host may hand the same card another answer: the editor belongs to the answer, not to the card.
  editing = linkedSignal({ source: this.answerId, computation: () => false });
  draft = linkedSignal({ source: this.answerId, computation: () => '' });
  savingComment = linkedSignal({ source: this.answerId, computation: () => false });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed = true);
    this.marks.events.pipe(takeUntilDestroyed()).subscribe(({ answerId, kind }) => {
      const held = this.held();
      if (held?.id !== answerId) return;
      if (kind === 'saved') this.answerChange.emit(held);
      else this.stale.emit();
    });
  }

  press(mark: AnswerMark): void {
    const held = this.held();
    if (held) this.marks.press(held, this.mark() === mark ? null : mark);
  }

  editComment(): void {
    this.draft.set(this.held()?.teacherComment ?? '');
    this.editing.set(true);
    this.afterDraw(() => this.element.querySelector('textarea')?.focus());
  }

  cancelComment(): void {
    this.editing.set(false);
    this.focusOpener();
  }

  /** Stops here: a side sheet around the card listens on the document and would close, losing the draft. */
  escapeEditor(event: Event): void {
    event.stopPropagation();
    if (!this.savingComment()) this.cancelComment();
  }

  /** Not stopped when the card goes away: the comment is still saved and still says so. */
  saveComment(): void {
    const held = this.held();
    if (!held || this.savingComment()) return;
    const text = this.draft();
    if (!text.trim() && !this.comment()) {
      this.cancelComment();
      return;
    }
    // Saving disables the box and the buttons, and a disabled element drops the focus to the page body,
    // where Escape would close a side sheet around the card. The editor holds it meanwhile.
    this.element.querySelector<HTMLElement>('.review-answer__editor')?.focus();
    this.savingComment.set(true);
    this.marks.comment(held, text).subscribe({
      next: () => {
        this.toast.success(text.trim() ? 'Comment saved' : 'Comment removed');
        if (this.answerId() !== held.id) return;
        this.savingComment.set(false);
        this.editing.set(false);
        this.focusOpener();
      },
      error: (err: unknown) => {
        this.toast.error(apiErrorMessage(err, 'The comment was not saved.'));
        if (this.answerId() !== held.id) return;
        this.savingComment.set(false);
        this.focusInside('textarea');
      },
    });
  }

  /** Back to "Edit" or "Add comment". */
  private focusOpener(): void {
    this.focusInside('.review-answer__opener button');
  }

  /** Unless the teacher has moved on to something outside the card. */
  private focusInside(selector: string): void {
    this.afterDraw(() => {
      const active = document.activeElement;
      if (active && active !== document.body && !this.element.contains(active)) return;
      this.element.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  private afterDraw(work: () => void): void {
    if (!this.destroyed) afterNextRender(work, { injector: this.injector });
  }
}
