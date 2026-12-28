import { Component, input } from '@angular/core';
import { BoardColor } from '../../../shared/models';

/** The memo sheet of one note: the drawing is one SVG, the words lie over it. It fills its parent. */
@Component({
  selector: 'app-board-note-face',
  template: `
    <svg viewBox="0 0 240 240" aria-hidden="true">
      <path class="paper" d="M14 16C60 9 108 20 150 13S212 11 226 17C232 62 221 100 228 142S222 205 226 224C184 232 140 219 100 227S38 221 15 226C8 190 19 150 12 112S16 52 14 16Z" />
      <path class="rule" d="M28 78H212M28 103H212M28 128H212M28 153H212M28 178H212" />
      <path class="sketch" d="M22 11C90 18 160 7 231 14C225 90 233 160 229 229C160 222 70 234 10 221C16 150 7 80 17 9" />
    </svg>
    <span class="name">{{ name() }}</span>
    <span class="counts">
      <span class="count"><span class="material-icons" aria-hidden="true">favorite_border</span>{{ reactionCount() }}</span>
      <span class="count"><span class="material-icons" aria-hidden="true">chat_bubble_outline</span>{{ commentCount() }}</span>
    </span>
  `,
  styleUrl: './board-note-face.component.scss',
  host: { '[style.--note-frame]': "'var(--board-note-' + color().toLowerCase() + ')'" },
})
export class BoardNoteFaceComponent {
  color = input.required<BoardColor>();
  name = input('');
  reactionCount = input(0);
  commentCount = input(0);
}
