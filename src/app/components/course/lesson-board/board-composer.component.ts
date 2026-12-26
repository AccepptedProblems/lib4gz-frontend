import { Component, computed, input, model, output, signal } from '@angular/core';
import { DialogComponent } from '../../../shared/components';
import { BoardColor, BoardPerson } from '../../../shared/models';
import { PictureDraft } from './picture-draft';
import { BoardPicturesComponent } from './board-pictures.component';
import { BoardTextBoxComponent } from './board-text-box.component';
import { toStored } from './mention-text';

export const NOTE_COLORS: BoardColor[] = ['YELLOW', 'PINK', 'BLUE', 'GREEN', 'ORANGE'];
export const NOTE_TEXT_MAX = 2000;

/**
 * Writes a new note or changes one. Its host keeps the colour, the text and the pictures, so they
 * survive a refusal.
 */
@Component({
  selector: 'app-board-composer',
  imports: [DialogComponent, BoardTextBoxComponent, BoardPicturesComponent],
  template: `
    <lib-dialog
      [open]="true"
      [title]="title()"
      [confirmLabel]="confirmLabel()"
      [loading]="saving()"
      [confirmDisabled]="!ready()"
      (confirm)="submit()"
      (cancel)="requestCancel()"
    >
      <fieldset class="colors">
        <legend class="text-title-medium">Paper colour</legend>
        @for (option of colors; track option) {
          <label class="color" [style.--swatch]="'var(--board-note-' + option.toLowerCase() + ')'">
            <input type="radio" name="note-color" [value]="option" [checked]="color() === option" (change)="color.set(option)"
                   [attr.aria-label]="option.toLowerCase()" />
            <span class="color__swatch"></span>
          </label>
        }
      </fieldset>
      <app-board-text-box
        [(value)]="content"
        [(people)]="people"
        [pictures]="pictures()"
        [saving]="saving()"
        [lessonId]="lessonId()"
        placeholder="Write your note..."
        ariaLabel="Note text"
        [minRows]="4"
      />
      <p class="count text-body-small" [class.count--over]="length() > max">{{ length() }} / {{ max }}</p>
      <app-board-pictures [draft]="pictures()" [disabled]="saving()" />
      @if (error()) {
        <p class="error text-body-medium" role="alert">{{ error() }}</p>
      }
    </lib-dialog>
    <!-- Made only when asked for, so the Esc that asks is not also its answer. -->
    @if (discarding()) {
      <lib-dialog
        [open]="true"
        title="Discard your changes?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        confirmVariant="destructive"
        (confirm)="discard()"
        (cancel)="discarding.set(false)"
      >
        What you wrote here will be lost.
      </lib-dialog>
    }
  `,
  styleUrl: './board-composer.component.scss',
})
export class BoardComposerComponent {
  color = model.required<BoardColor>();
  /** As shown in the box, with `@Name` for a tag. */
  content = model.required<string>();
  /** The people tagged in it. */
  people = model<BoardPerson[]>([]);
  pictures = input.required<PictureDraft>();
  lessonId = input.required<string>();
  title = input('Pin a note');
  confirmLabel = input('Pin');
  saving = input(false);
  error = input('');
  /** Whether closing would lose something. Asked at the close: an input's value would lag the last key. */
  dirty = input<() => boolean>(() => false);

  pin = output<void>();
  closed = output<void>();
  /** The person said the changes may go; `closed` follows. */
  discarded = output<void>();

  protected readonly discarding = signal(false);

  protected readonly colors = NOTE_COLORS;
  protected readonly max = NOTE_TEXT_MAX;
  /** The cap counts the text as it will be stored, tags as tokens. */
  protected readonly length = computed(() => toStored(this.content(), this.people()).length);
  /** A note needs text that is not blank; pictures are extras. */
  protected readonly ready = computed(() =>
    this.content().trim().length > 0 && this.length() <= NOTE_TEXT_MAX && !this.pictures().busy());

  requestCancel(): void {
    if (this.saving() || this.discarding()) return;
    if (this.dirty()()) this.discarding.set(true);
    else this.closed.emit();
  }

  discard(): void {
    this.discarding.set(false);
    this.discarded.emit();
    this.closed.emit();
  }

  submit(): void {
    if (this.ready() && !this.saving()) this.pin.emit();
  }
}
