import { Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CourseCacheService, NotificationService } from '../../../services';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { NotificationItem } from '../../../shared/models';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { notificationIcon, notificationLine } from './notification-text';

const PAGE_SIZE = 20;

/** The list under the bell. It exists only while open, so each opening reads the lines afresh. */
@Component({
  selector: 'app-notification-panel',
  imports: [ButtonComponent, SpinnerComponent],
  templateUrl: './notification-panel.component.html',
  styleUrl: './notification-panel.component.scss',
  host: { role: 'dialog', 'aria-label': 'Notifications' },
})
export class NotificationPanelComponent implements OnInit {
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly cache = inject(CourseCacheService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** A line was pressed. */
  readonly closed = output<void>();

  /** Null until the first page arrives. */
  private readonly items = signal<NotificationItem[] | null>(null);
  readonly lines = computed(() => this.items()?.map(item => ({ item, icon: notificationIcon(item), ...notificationLine(item) })) ?? null);
  readonly nextCursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    this.load();
  }

  /** The first page, then each older one. A failed call is retried by calling this again. */
  load(): void {
    if (this.loading()) return;
    const cursor = this.nextCursor();
    this.loading.set(true);
    this.error.set('');
    this.notifications.page({ limit: PAGE_SIZE, cursor }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: page => {
        this.items.update(items => [...(items ?? []), ...page.items]);
        this.nextCursor.set(page.nextCursor);
        this.loading.set(false);
        if (cursor === null) this.markSeen();
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Your notifications could not be loaded.'));
        this.loading.set(false);
      },
    });
  }

  markAllRead(): void {
    this.notifications.markAllRead().subscribe({
      next: () => this.items.update(items => items?.map(item => ({ ...item, read: true })) ?? null),
      error: (err: unknown) => this.toast.error(apiErrorMessage(err, 'Your notifications could not be marked as read.')),
    });
  }

  press(line: { item: NotificationItem; route: string | null; url: string | null }): void {
    // An announcement has no read state. A failure leaves the line bold, which is true.
    if (line.item.kind === 'NOTIFICATION') {
      this.notifications.markRead(line.item.id).subscribe({ error: () => {} });
    }
    this.closed.emit();
    if (line.route) this.open(line.route);
    else if (line.url) window.open(line.url, '_blank', 'noopener');
  }

  /**
   * The router does not reload a screen for the address already open, whatever its query. So leave
   * it and come back, which builds the screen anew; neither step writes to the address bar or history.
   */
  private async open(route: string): Promise<void> {
    const here = this.router.url;
    if (here.split(/[?#]/)[0] !== route) {
      await this.router.navigateByUrl(route);
      return;
    }
    // The change the line is about may be newer than the last freshness check.
    this.cache.bustFreshness();
    // No route has this address: any screen that is not the one to build again will do.
    // Not left: another navigation took over, or a file did not load. Going back would override it.
    if (!(await this.router.navigateByUrl('/reopening', { skipLocationChange: true }).catch(() => false))) return;
    await this.router.navigateByUrl(here, { skipLocationChange: true });
  }

  /**
   * Only after the first page: an announcement is bold while the seen time is older than it.
   * Not tied to this panel's life, so closing it at once does not cancel the call.
   */
  private markSeen(): void {
    this.notifications.markSeen().subscribe({ error: () => {} });
    this.notifications.clearCount();
  }
}
