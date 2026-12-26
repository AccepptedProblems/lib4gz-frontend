import { Component, input } from '@angular/core';
import { ButtonComponent } from '../../../shared/components';
import { PictureDraft } from './picture-draft';

/** The pictures of a note or comment being written: those attached, those on their way, and Add. */
@Component({
  selector: 'app-board-pictures',
  imports: [ButtonComponent],
  template: `
    <ul class="pictures" aria-label="Pictures">
      @for (picture of draft().pictures(); track picture.id; let i = $index) {
        <li class="picture">
          <img class="picture__image" [src]="picture.url" [alt]="'Picture ' + (i + 1)" />
          <button type="button" class="picture__remove" [attr.aria-label]="'Remove picture ' + (i + 1)" [disabled]="disabled()"
                  (click)="draft().remove(picture.id)">
            <span class="material-icons" aria-hidden="true">close</span>
          </button>
        </li>
      }
      @for (tile of draft().tiles(); track tile.key) {
        <li class="picture picture--pending">
          @switch (tile.state) {
            @case ('preparing') {
              <span class="text-label-medium">Preparing</span>
            }
            @case ('uploading') {
              <span class="text-label-medium">{{ tile.progress }}%</span>
              <progress max="100" [value]="tile.progress" aria-label="Uploading picture"></progress>
            }
            @case ('failed') {
              <span class="text-label-medium picture__failed" [title]="tile.error">Not uploaded</span>
              <lib-button variant="secondary" size="sm" (buttonClick)="draft().retry(tile.key)">Retry</lib-button>
            }
          }
          <lib-button class="picture__drop" variant="secondary" size="sm" (buttonClick)="draft().removeTile(tile.key)">Remove</lib-button>
        </li>
      }
      @if (!draft().full()) {
        <li class="picture">
          <button type="button" class="picture__add" [disabled]="disabled()" (click)="picker.click()">
            <span class="material-icons" aria-hidden="true">add_a_photo</span>
            <span class="text-label-medium">Add pictures</span>
          </button>
          <input #picker class="picture__input" type="file" accept="image/*,.heic,.heif" multiple (change)="onPicked($event)" />
        </li>
      }
    </ul>
    @for (tile of draft().tiles(); track tile.key) {
      @if (tile.error) {
        <p class="pictures__error text-body-small">{{ tile.error }}</p>
      }
    }
    @if (draft().busy()) {
      <p class="pictures__busy text-body-small" aria-live="polite">Photos are still uploading.</p>
    }
  `,
  styleUrl: './board-pictures.component.scss',
})
export class BoardPicturesComponent {
  draft = input.required<PictureDraft>();
  lessonId = input.required<string>();
  disabled = input(false);

  /** Reads the file box, then clears it so the same file can be picked again. */
  onPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.draft().add(this.lessonId(), files);
  }
}
