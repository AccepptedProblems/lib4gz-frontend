import { signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { apiErrorMessage } from '@shared/utils/api-error';
import { Page } from './admin-api.service';

/** A list that grows by a page at a time. A new `load` drops the answer of any read still on its way. */
export class PagedList<T> {
  readonly items = signal<T[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly hasMore = signal(false);

  private cursor: string | null = null;
  private running?: Subscription;

  constructor(private readonly read: (cursor: string | null) => Observable<Page<T>>) {}

  load(): void {
    this.cursor = null;
    this.fetch(true);
  }

  more(): void {
    if (!this.loading()) this.fetch(false);
  }

  stop(): void {
    this.running?.unsubscribe();
  }

  private fetch(fresh: boolean): void {
    this.running?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.running = this.read(this.cursor).subscribe({
      next: page => {
        this.items.update(items => (fresh ? page.items : [...items, ...page.items]));
        this.cursor = page.nextCursor;
        this.hasMore.set(page.nextCursor !== null);
        this.loading.set(false);
      },
      error: err => {
        if (fresh) {
          this.items.set([]);
          this.hasMore.set(false);
        }
        this.error.set(apiErrorMessage(err, 'Could not load this. Check your connection and try again.'));
        this.loading.set(false);
      },
    });
  }
}
