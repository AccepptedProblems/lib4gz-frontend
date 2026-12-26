import { Component } from '@angular/core';
import { ReactionPresses } from './reaction-presses';

/** The six reactions of a note or a comment, each with its count. */
@Component({
  selector: 'app-board-reactions',
  template: `
    <div class="reactions" role="group" aria-label="Reactions">
      @for (reaction of shown(); track reaction.emoji) {
        <button
          type="button"
          class="reaction"
          [class.reaction--mine]="reaction.mine"
          [attr.aria-pressed]="reaction.mine"
          [attr.aria-label]="reaction.label + ', ' + reaction.count"
          [title]="reaction.names || reaction.label"
          (click)="toggle(reaction.emoji)"
        >
          <span aria-hidden="true">{{ reaction.sign }}</span>
          @if (reaction.count) {
            <span class="reaction__count text-label-medium">{{ reaction.count }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    .reactions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--spacing-xs);
    }

    .reaction {
      gap: var(--spacing-xs);
      min-width: 44px;
      min-height: 36px;
      padding: 0 var(--spacing-sm);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-full);
      background: var(--neutral-color-0);
      color: var(--text-primary-color);

      &:hover:not(:disabled) { background: var(--surface-hover); transform: none }

      &--mine,
      &--mine:hover:not(:disabled) {
        border-color: var(--primary-color-600);
        background: var(--primary-color-100);
        color: var(--primary-color-800);
      }
    }
  `,
})
export class BoardReactionsComponent extends ReactionPresses {}
