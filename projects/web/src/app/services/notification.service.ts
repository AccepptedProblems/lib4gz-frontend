import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { CursorPage, NotificationItem, UnseenCount } from '../shared/models';
import { SIGNED_OUT } from '@shared/auth/auth.service';

/** The shortest time between an answered count call and the next one. */
const COUNT_GAP_MS = 30_000;

/** The bell: the caller's lines, their read marks and the number of new ones. Nothing here is cached. */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/v1/notifications`;

  /** Lines that arrived since the bell was last opened, as far as this tab knows. */
  readonly unseenCount = signal(0);
  private countCall: Subscription | null = null;
  private countedAt: number | null = null;

  constructor() {
    inject(SIGNED_OUT).subscribe(() => {
      // A reply still on its way belongs to the person who just left.
      this.countCall?.unsubscribe();
      this.countedAt = null;
      this.unseenCount.set(0);
    });
  }

  /** One page of the lines, newest first. */
  page(opts: { limit: number; cursor?: string | null }): Observable<CursorPage<NotificationItem>> {
    let params = new HttpParams().set('limit', opts.limit);
    if (opts.cursor) params = params.set('cursor', opts.cursor);
    return this.http.get<CursorPage<NotificationItem>>(this.url, { params });
  }

  getUnseenCount(): Observable<UnseenCount> {
    return this.http.get<UnseenCount>(`${this.url}/unseen-count`);
  }

  /** Tells the server the bell was opened (204). */
  markSeen(): Observable<void> {
    return this.http.post<void>(`${this.url}/seen`, {});
  }

  /** Marks one line read (204). An announcement has no read state: its id is a 404. */
  markRead(id: string): Observable<void> {
    return this.http.post<void>(`${this.url}/${id}/read`, {});
  }

  markAllRead(): Observable<void> {
    return this.http.post<void>(`${this.url}/read-all`, {});
  }

  /**
   * The bell was opened: the number is 0. A count call still in flight is dropped, so its late
   * answer cannot bring the old number back, and the 30-second gap starts.
   */
  clearCount(): void {
    this.countCall?.unsubscribe();
    this.countedAt = Date.now();
    this.unseenCount.set(0);
  }

  /**
   * Asks for the number again, unless a count call is in flight or one was answered less than 30
   * seconds ago. A failed call keeps the old number and does not start the gap.
   */
  refreshCount(): void {
    if (this.countCall && !this.countCall.closed) return;
    if (this.countedAt !== null && Date.now() - this.countedAt < COUNT_GAP_MS) return;
    this.countCall = this.getUnseenCount().subscribe({
      next: ({ count }) => {
        this.countedAt = Date.now();
        this.unseenCount.set(count);
      },
      error: () => {},
    });
  }
}
