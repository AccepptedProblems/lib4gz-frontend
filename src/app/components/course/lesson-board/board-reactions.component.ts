import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from '../../../services';
import { BoardEmoji, BoardReaction } from '../../../shared/models';

export const REACTIONS: { emoji: BoardEmoji; sign: string; label: string }[] = [
  { emoji: 'LIKE', sign: '👍', label: 'Like' },
  { emoji: 'LOVE', sign: '❤️', label: 'Love' },
  { emoji: 'LAUGH', sign: '😂', label: 'Laugh' },
  { emoji: 'WOW', sign: '😮', label: 'Wow' },
  { emoji: 'SAD', sign: '😢', label: 'Sad' },
  { emoji: 'THINK', sign: '🤔', label: 'Think' },
];

/**
 * The six reactions of a note or a comment. A press shows at once and is held here until the server
 * answers, so a reload of the host's data cannot undo it and a refusal only has to drop it.
 */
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
export class BoardReactionsComponent {
  private readonly authService = inject(AuthService);

  reactions = input.required<BoardReaction[]>();
  /** The call that sets or takes back one reaction. */
  send = input.required<(emoji: BoardEmoji, mine: boolean) => Observable<void>>();
  /** The server took it: the host puts it in its own data. */
  settled = output<BoardReaction>();
  failed = output<HttpErrorResponse>();

  /** Reactions on their way; a second press waits, so two answers cannot cross. */
  private readonly pending = signal<ReadonlyMap<BoardEmoji, BoardReaction>>(new Map());
  private destroyed = false;

  protected readonly shown = computed(() =>
    REACTIONS.map(r => {
      const given = this.pending().get(r.emoji) ?? this.reactions().find(g => g.emoji === r.emoji);
      const count = given?.count ?? 0;
      const names = (given?.people ?? []).map(p => p.name).join(', ');
      // The server names at most 20.
      const more = count - (given?.people.length ?? 0);
      return { ...r, count, mine: given?.mine ?? false, names: names && more > 0 ? `${names} and ${more} more` : names };
    }));

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  toggle(emoji: BoardEmoji): void {
    const me = this.authService.currentUser();
    if (!me || this.pending().has(emoji)) return;
    const before = this.reactions().find(r => r.emoji === emoji) ?? { emoji, count: 0, mine: false, people: [] };
    const mine = !before.mine;
    const after: BoardReaction = {
      emoji,
      mine,
      count: before.count + (mine ? 1 : -1),
      people: mine
        ? [...before.people, { id: me.id, name: me.name, avatarUrl: me.avatarUrl ?? null }]
        : before.people.filter(p => p.id !== me.id),
    };
    this.pending.update(all => new Map(all).set(emoji, after));
    const done = () => this.pending.update(all => new Map([...all].filter(([e]) => e !== emoji)));
    this.send()(emoji, mine).subscribe({
      next: () => {
        if (!this.destroyed) this.settled.emit(after);
        done();
      },
      error: err => {
        done();
        if (!this.destroyed) this.failed.emit(err);
      },
    });
  }
}
