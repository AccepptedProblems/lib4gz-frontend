import { Component, computed, input, output } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';

export interface ViewerPhoto {
  url: string;
  alt: string;
}

/** One photo large over the page. The parent owns `open` and `index`. */
@Component({
  selector: 'lib-photo-viewer',
  standalone: true,
  imports: [A11yModule],
  template: `
    @if (open() && photo(); as current) {
      <div
        class="viewer"
        role="dialog"
        aria-modal="true"
        aria-label="Photo viewer"
        tabindex="-1"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        (keydown)="onKey($event)"
      >
        <div class="viewer__bar viewer__bar--top">
          <button type="button" class="viewer__button" aria-label="Close" (click)="close.emit()">
            <span class="material-icons" aria-hidden="true">close</span>
          </button>
        </div>

        <div class="viewer__stage">
          <img class="viewer__photo" [src]="current.url" [alt]="current.alt" />
        </div>

        <div class="viewer__bar">
          @if (photos().length > 1) {
            <button type="button" class="viewer__button" aria-label="Previous photo" (click)="move(-1)">
              <span class="material-icons" aria-hidden="true">chevron_left</span>
            </button>
            <button type="button" class="viewer__button" aria-label="Next photo" (click)="move(1)">
              <span class="material-icons" aria-hidden="true">chevron_right</span>
            </button>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './photo-viewer.component.scss',
})
export class PhotoViewerComponent {
  photos = input<ViewerPhoto[]>([]);
  index = input<number>(0);
  open = input<boolean>(false);

  close = output<void>();
  indexChange = output<number>();

  photo = computed(() => this.photos()[this.index()]);

  /** Wraps at both ends, so neither button is ever disabled and drops the focus. */
  move(step: 1 | -1): void {
    const count = this.photos().length;
    if (count > 1) this.indexChange.emit((this.index() + step + count) % count);
  }

  /**
   * Keys are heard on the viewer itself and stop here: a side sheet or dialog underneath listens on
   * the document, and its Esc must not fire too. With a modifier they are the browser's (Alt+Left is Back).
   */
  onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') this.close.emit();
    else if (event.key === 'ArrowLeft') this.move(-1);
    else if (event.key === 'ArrowRight') this.move(1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
}
