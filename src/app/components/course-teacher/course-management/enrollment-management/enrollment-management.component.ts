import { Component, inject, signal, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, of } from 'rxjs';
import { catchError, debounceTime, finalize, map, switchMap } from 'rxjs/operators';
import {
  CourseService,
  EnrollmentService,
} from '../../../../services';
import {
  EnrollmentResponse,
  EnrollmentStatus,
  EnrollmentRole,
  CursorPage,
} from '../../../../shared/models';
import {
  ButtonComponent,
  IconButtonComponent,
  SmallInputComponent,
  BadgeComponent,
  DialogComponent,
  ChipComponent,
  EmptyStateComponent,
  SpinnerComponent,
} from '../../../../shared/components';
import { ToastService } from '../../../../shared/components/toast/toast.component';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { CursorPager } from '../../../../shared/utils/cursor-pager';

@Component({
  selector: 'app-enrollment-management',
  imports: [
    DatePipe,
    ButtonComponent,
    IconButtonComponent,
    SmallInputComponent,
    BadgeComponent,
    DialogComponent,
    ChipComponent,
    EmptyStateComponent,
    SpinnerComponent,
  ],
  templateUrl: './enrollment-management.component.html',
  styleUrl: './enrollment-management.component.scss',
})
export class EnrollmentManagementComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly courseService = inject(CourseService);
  private readonly enrollmentService = inject(EnrollmentService);
  private readonly toast = inject(ToastService);

  readonly EnrollmentStatus = EnrollmentStatus;
  readonly EnrollmentRole = EnrollmentRole;

  // Self-loading
  courseId = signal('');
  enrollments = signal<EnrollmentResponse[]>([]);
  /** True until the first answer (or failure) arrives; later reads keep the screen and set `refreshing`. */
  loading = signal(true);
  refreshing = signal(false);
  /** The last read's failure, in words for the teacher; empty while all is well. */
  loadError = signal('');
  /** Why Next or Previous failed: the rows of the page still shown stay, with the pager usable. */
  pageError = signal('');

  // Filter / pagination state
  /** What the box shows right now; the server hears `query` 300 ms after the last keystroke. */
  search = signal('');
  private query = signal('');
  statusFilter = signal<string>('All');
  pageNumber = signal(1);
  hasNext = signal(false);
  hasPrevious = signal(false);
  /** Waiting requests, from the course read; null while unknown. */
  pendingCount = signal<number | null>(null);
  readonly pageSize = 20;

  private readonly pager = new CursorPager();
  private readonly load$ = new Subject<void>();
  private readonly count$ = new Subject<void>();
  private readonly search$ = new Subject<string>();
  /** Puts the pager back on the shown page when the read that moved it fails. */
  private undo: (() => void) | null = null;
  /** The next cursor the shown page came with; Previous's undo puts it back. */
  private shownNext: string | null = null;

  // Delete dialog
  deleteDialogOpen = signal(false);
  deleteEnrollmentId = signal('');
  deleteEnrollmentName = signal('');
  deleting = signal(false);

  // Role-change dialog
  roleDialogOpen = signal(false);
  roleChangeEnrollment = signal<EnrollmentResponse | null>(null);
  roleChangeTarget = signal<EnrollmentRole>(EnrollmentRole.LEARNER);
  changingRole = signal(false);

  /** Rows whose approve, reject or Undo is on its way; their buttons wait and a second click does nothing. */
  readonly sending = signal<ReadonlySet<string>>(new Set());
  /**
   * Rejections whose Undo may still run. An approve or a removal of the row ends it, so a late
   * Undo cannot send an enrolled or removed student back to waiting.
   */
  private readonly undoableRejects = new Set<string>();

  ngOnInit(): void {
    // switchMap drops the answer of an older search, tag or page when a newer read has started.
    this.load$.pipe(
      switchMap(() => {
        const status = this.statusFilter();
        return this.enrollmentService.page(this.courseId(), {
          limit: this.pageSize,
          cursor: this.pager.current(),
          status: status === 'All' ? null : [status as EnrollmentStatus],
          q: this.query(),
        }).pipe(
          map(page => ({ page }) as { page?: CursorPage<EnrollmentResponse>; error?: unknown }),
          catchError(error => of({ error } as { page?: CursorPage<EnrollmentResponse>; error?: unknown })),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      this.loading.set(false);
      this.refreshing.set(false);
      if (!result.page) {
        if (this.undo) {
          this.undo();
          this.undo = null;
          this.syncPager();
          this.pageError.set(apiErrorMessage(result.error, 'Could not load that page. Please try again.'));
          return;
        }
        this.loadError.set(apiErrorMessage(result.error, 'Failed to load the enrollments. Please try again.'));
        return;
      }
      this.undo = null;
      if (result.page.items.length === 0 && this.pager.page() > 1) {
        this.pager.previous();
        this.read();
        return;
      }
      this.loadError.set('');
      this.shownNext = result.page.nextCursor ?? null;
      this.pager.loaded(this.shownNext);
      this.enrollments.set(result.page.items);
      this.syncPager();
    });

    this.count$.pipe(
      switchMap(() => this.courseService.get(this.courseId(), 'pendingCount').pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(course => this.pendingCount.set(course.pendingEnrollmentCount ?? null));

    this.search$.pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(q => {
      if (q.trim() === this.query().trim()) return;
      this.query.set(q);
      this.pager.reset();
      this.read();
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id && id !== this.courseId()) {
        this.courseId.set(id);
        this.loading.set(true);
        this.pager.reset();
        this.read();
        this.count$.next();
      }
    });
  }

  private read(): void {
    this.refreshing.set(true);
    this.loadError.set('');
    this.pageError.set('');
    this.undo = null;
    this.load$.next();
  }

  private syncPager(): void {
    this.pageNumber.set(this.pager.page());
    this.hasNext.set(this.pager.hasNext());
    this.hasPrevious.set(this.pager.hasPrevious());
  }

  retryLoad(): void {
    this.read();
  }

  // ── Filter and page actions ────────────────────────────────────────
  onSearchChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
    this.search$.next(value);
  }

  onChipFilter(value: string): void {
    if (value === this.statusFilter()) return;
    this.statusFilter.set(value);
    this.pager.reset();
    this.read();
  }

  nextPage(): void {
    if (this.refreshing() || !this.pager.hasNext()) return;
    this.pager.next();
    this.syncPager();
    this.read();
    this.undo = () => this.pager.previous();
  }

  previousPage(): void {
    if (this.refreshing() || !this.pager.hasPrevious()) return;
    this.pager.previous();
    this.syncPager();
    this.read();
    this.undo = () => {
      this.pager.next();
      this.pager.loaded(this.shownNext);
    };
  }

  /** Reads the shown page again; `count` also reads the waiting number again. */
  private refresh(count: boolean): void {
    this.read();
    if (count) this.count$.next();
  }

  // ── Enrollment actions ─────────────────────────────────────────────
  // Not cancelled when the screen goes: the server may already have acted, so its answer still shows.
  approveEnrollment(enrollment: EnrollmentResponse): void {
    const id = enrollment.id;
    if (!this.startSending(id)) return;
    this.enrollmentService.approve(id).pipe(finalize(() => this.stopSending(id))).subscribe({
      next: () => {
        this.undoableRejects.delete(id);
        this.refresh(true);
        this.toast.success('Enrollment approved');
      },
      error: err => this.toast.error(apiErrorMessage(err, 'Failed to approve enrollment')),
    });
  }

  rejectEnrollment(enrollment: EnrollmentResponse): void {
    const id = enrollment.id;
    if (!this.startSending(id)) return;
    this.enrollmentService.reject(id).pipe(finalize(() => this.stopSending(id))).subscribe({
      next: () => {
        this.undoableRejects.add(id);
        this.refresh(true);
        this.toast.success('Request rejected', { label: 'Undo', run: () => this.undoReject(id) });
      },
      error: err => this.toast.error(apiErrorMessage(err, 'Failed to reject enrollment')),
    });
  }

  /** Back to waiting, never `approve`: that would enrol the student. */
  private undoReject(id: string): void {
    if (!this.undoableRejects.has(id) || !this.startSending(id)) return;
    this.undoableRejects.delete(id);
    this.enrollmentService.update(id, { status: EnrollmentStatus.PENDING })
      .pipe(finalize(() => this.stopSending(id)))
      .subscribe({
        next: () => this.refresh(true),
        error: () => this.toast.error('Could not undo. The request stays rejected.'),
      });
  }

  private startSending(id: string): boolean {
    if (this.sending().has(id)) return false;
    this.sending.update(ids => new Set(ids).add(id));
    return true;
  }

  private stopSending(id: string): void {
    this.sending.update(ids => {
      const next = new Set(ids);
      next.delete(id);
      return next;
    });
  }

  // ── Role change (with confirmation dialog) ──────────────────────────
  confirmRoleChange(enrollment: EnrollmentResponse): void {
    const newRole = enrollment.role === EnrollmentRole.LEARNER ? EnrollmentRole.TEACHER : EnrollmentRole.LEARNER;
    this.roleChangeEnrollment.set(enrollment);
    this.roleChangeTarget.set(newRole);
    this.roleDialogOpen.set(true);
  }

  cancelRoleChange(): void {
    this.roleDialogOpen.set(false);
  }

  executeRoleChange(): void {
    const enrollment = this.roleChangeEnrollment();
    if (!enrollment) return;
    this.changingRole.set(true);
    this.enrollmentService.update(enrollment.id, { role: this.roleChangeTarget() }).subscribe({
      next: () => {
        this.roleDialogOpen.set(false);
        this.changingRole.set(false);
        this.refresh(false);
        this.toast.success(`Role changed to ${this.getRoleLabel(this.roleChangeTarget())}`);
      },
      error: () => {
        this.changingRole.set(false);
        this.toast.error('Failed to change role');
      },
    });
  }

  // ── Delete ─────────────────────────────────────────────────────────
  confirmRemove(enrollmentId: string, name: string): void {
    this.deleteEnrollmentId.set(enrollmentId);
    this.deleteEnrollmentName.set(name);
    this.deleteDialogOpen.set(true);
  }

  cancelDelete(): void {
    this.deleteDialogOpen.set(false);
  }

  executeDelete(): void {
    this.deleting.set(true);
    const id = this.deleteEnrollmentId();
    this.enrollmentService.delete(id).subscribe({
      next: () => {
        this.undoableRejects.delete(id);
        this.deleteDialogOpen.set(false);
        this.deleting.set(false);
        this.refresh(true);
        this.toast.success('Member removed');
      },
      error: () => {
        this.deleting.set(false);
        this.toast.error('Failed to remove enrollment');
      },
    });
  }

  // ── Badge helpers ──────────────────────────────────────────────────
  getStatusBadgeVariant(status: EnrollmentStatus): 'success' | 'warning' | 'error' | 'neutral' {
    const map: Record<string, 'success' | 'warning' | 'error' | 'neutral'> = {
      [EnrollmentStatus.ACTIVE]: 'success',
      [EnrollmentStatus.PENDING]: 'warning',
      [EnrollmentStatus.REJECTED]: 'error',
      [EnrollmentStatus.INACTIVE]: 'neutral',
    };
    return map[status] ?? 'neutral';
  }

  getRoleLabel(role: EnrollmentRole): string {
    return role === EnrollmentRole.TEACHER ? 'Teacher' : 'Student';
  }

  getStatusLabel(status: EnrollmentStatus): string {
    switch (status) {
      case EnrollmentStatus.ACTIVE: return 'Active';
      case EnrollmentStatus.PENDING: return 'Pending';
      case EnrollmentStatus.REJECTED: return 'Rejected';
      case EnrollmentStatus.INACTIVE: return 'Inactive';
      default: return status;
    }
  }

  getRoleBadgeVariant(role: EnrollmentRole): 'primary' | 'neutral' {
    return role === EnrollmentRole.TEACHER ? 'primary' : 'neutral';
  }
}
