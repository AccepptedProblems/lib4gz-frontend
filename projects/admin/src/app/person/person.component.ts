import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import {
  AvatarComponent, BadgeComponent, BadgeVariant, BreadcrumbComponent, ButtonComponent, DialogComponent, EmptyStateComponent, SpinnerComponent,
} from '@shared/components';
import { ToastService } from '@shared/components/toast/toast.component';
import { EnrollmentRole, EnrollmentStatus, UserRole, Visibility } from '@shared/models';
import { apiErrorMessage } from '@shared/utils/api-error';
import { AdminApiService, PersonDetail } from '../admin-api.service';
import { PersonBadgesComponent } from '../people/person-badges.component';

type Change = 'make-teacher' | 'remove-teacher' | 'block' | 'unblock';

const STATUS: Record<EnrollmentStatus, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: 'In the course', variant: 'success' },
  PENDING: { label: 'Waiting', variant: 'warning' },
  REJECTED: { label: 'Rejected', variant: 'error' },
  INACTIVE: { label: 'Removed', variant: 'neutral' },
};

const VISIBILITY: Record<Visibility, string> = { PUBLIC: 'Public', PRIVATE: 'Private', UNLISTED: 'Unlisted' };

@Component({
  selector: 'app-person',
  imports: [
    DatePipe, DecimalPipe, AvatarComponent, BadgeComponent, BreadcrumbComponent, ButtonComponent, DialogComponent, EmptyStateComponent,
    SpinnerComponent, PersonBadgesComponent,
  ],
  templateUrl: './person.component.html',
  styleUrls: ['../table.scss', './person.component.scss'],
})
export class PersonComponent {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly STATUS = STATUS;
  readonly VISIBILITY = VISIBILITY;
  readonly EnrollmentRole = EnrollmentRole;

  readonly detail = signal<PersonDetail | null>(null);
  readonly error = signal('');
  readonly asking = signal<Change | null>(null);
  readonly saving = signal(false);

  readonly isTeacher = computed(() => !!this.detail()?.user.roles.includes(UserRole.TEACHER));
  readonly isAdmin = computed(() => !!this.detail()?.user.roles.includes(UserRole.ADMIN));

  readonly question = computed(() => {
    const name = this.detail()?.user.name ?? '';
    switch (this.asking()) {
      case 'make-teacher':
        return { title: 'Make a teacher', text: `${name} will be able to create courses.`, confirm: 'Make a teacher', done: `${name} is now a teacher`, danger: false };
      case 'remove-teacher':
        return {
          title: 'Remove teacher', confirm: 'Remove teacher', done: `${name} is no longer a teacher`, danger: true,
          text: `${name} will not be able to create new courses. The courses they already have stay, and they keep teaching them.`,
        };
      case 'block':
        return {
          title: 'Block user', confirm: 'Block', done: `${name} is blocked`, danger: true,
          text: `${name} will be signed out everywhere and cannot sign in again until you unblock them. Their courses and answers stay.`,
        };
      case 'unblock':
        return { title: 'Unblock user', text: `${name} will be able to sign in again.`, confirm: 'Unblock', done: `${name} is unblocked`, danger: false };
      default:
        return null;
    }
  });

  constructor() {
    this.route.paramMap.pipe(
      switchMap(params => {
        this.detail.set(null);
        this.error.set('');
        return this.read(params.get('id')!);
      }),
      takeUntilDestroyed(),
    ).subscribe(result => this.show(result));
  }

  retry(): void {
    this.error.set('');
    this.read(this.route.snapshot.paramMap.get('id')!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => this.show(result));
  }

  cancel(): void {
    if (!this.saving()) this.asking.set(null);
  }

  confirm(): void {
    const change = this.asking();
    const id = this.detail()?.user.id;
    const done = this.question()?.done;
    if (!change || !id || !done || this.saving()) return;
    this.saving.set(true);
    const call = change === 'make-teacher' || change === 'remove-teacher'
      ? this.api.setTeacher(id, change === 'make-teacher')
      : this.api.setBlocked(id, change === 'block');
    call.subscribe({
      next: detail => {
        this.saving.set(false);
        this.asking.set(null);
        if (this.detail()?.user.id === id) this.detail.set(detail);
        this.toast.success(done);
      },
      error: err => {
        this.saving.set(false);
        this.asking.set(null);
        this.toast.error(apiErrorMessage(err, 'Nothing was changed. Check your connection and try again.'));
      },
    });
  }

  private read(id: string) {
    return this.api.person(id).pipe(
      map(detail => ({ detail, error: '' })),
      catchError(err => of({ detail: null, error: apiErrorMessage(err, 'Could not load this user. Check your connection and try again.') })),
    );
  }

  private show(result: { detail: PersonDetail | null; error: string }): void {
    this.detail.set(result.detail);
    this.error.set(result.error);
  }
}
