/**
 * Previous and Next over a cursor-paged list. Remembers the cursor each page was asked with;
 * holds no rows. The cursors are opaque.
 */
export class CursorPager {
  /** cursors[i] is the cursor that fetched page i + 1; cursors[0] is null (first page). */
  private cursors: (string | null)[] = [null];
  private index = 0;
  private next_: string | null = null;

  /** Cursor to send for the shown page; null for the first page. */
  current(): string | null {
    return this.cursors[this.index];
  }

  /** 1-based number of the shown page. */
  page(): number {
    return this.index + 1;
  }

  /** Records the answer for the shown page. */
  loaded(nextCursor: string | null): void {
    this.next_ = nextCursor;
  }

  hasNext(): boolean {
    return this.next_ !== null;
  }

  hasPrevious(): boolean {
    return this.index > 0;
  }

  next(): void {
    if (this.next_ === null) return;
    this.cursors = this.cursors.slice(0, this.index + 1);
    this.cursors.push(this.next_);
    this.index++;
    this.next_ = null;
  }

  previous(): void {
    if (this.index === 0) return;
    this.index--;
    this.next_ = this.cursors[this.index + 1] ?? null;
  }

  reset(): void {
    this.cursors = [null];
    this.index = 0;
    this.next_ = null;
  }
}
