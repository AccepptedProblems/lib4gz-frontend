import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonComponent, SpinnerComponent } from '../../../shared/components';
import { AuthService } from '../../../services/auth.service';
import { InviteService } from '../../../services';
import { forgetInvite, rememberInvite } from '../../../services/pending-invite';
import { InvitePreviewResponse, InviteStandingResponse } from '../../../shared/models';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { AuthBrandComponent } from '../auth-brand/auth-brand.component';

const DEAD_LINK = 'This invite link is no longer valid. Ask your teacher for a new one.';
const REFUSED = 'You cannot join this course with a link. Ask your teacher to let you in.';

/** What a person sees when they open a course's invite link. */
@Component({
  selector: 'app-invite',
  imports: [ButtonComponent, SpinnerComponent, AuthBrandComponent],
  templateUrl: './invite.component.html',
  styleUrl: './invite.component.scss'
})
export class InviteComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly invites = inject(InviteService);

  private token = '';
  readonly refused = REFUSED;

  signedIn = false;
  loading = signal(true);
  /** The dead-link sentence, set when the server says the link is dead. */
  dead = signal('');
  failed = signal(false);
  preview = signal<InvitePreviewResponse | null>(null);
  standing = signal<InviteStandingResponse | null>(null);
  refusedStanding = computed(() => {
    const s = this.standing()?.standing;
    return this.signedIn && (s === 'REJECTED' || s === 'INACTIVE');
  });
  joining = signal(false);
  joinError = signal('');

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.signedIn = this.auth.isAuthenticated();
    rememberInvite(this.token);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.invites.preview(this.token).subscribe({
      next: preview => {
        this.preview.set(preview);
        if (this.signedIn) this.loadStanding();
        else this.loading.set(false);
      },
      error: err => this.onLoadError(err),
    });
  }

  private loadStanding(): void {
    this.invites.standing(this.token).subscribe({
      next: standing => {
        this.standing.set(standing);
        // The invite is remembered only to survive a trip through sign-in.
        forgetInvite();
        this.loading.set(false);
      },
      error: err => this.onLoadError(err),
    });
  }

  private onLoadError(err: unknown): void {
    this.loading.set(false);
    if (err instanceof HttpErrorResponse && err.status === 404) {
      forgetInvite();
      this.dead.set(apiErrorMessage(err, DEAD_LINK));
    } else {
      this.failed.set(true);
    }
  }

  signIn(): void {
    this.router.navigate(['/login']);
  }

  join(): void {
    if (this.joining()) return;
    this.joining.set(true);
    this.joinError.set('');
    this.invites.accept(this.token).subscribe({
      next: ({ courseId }) => this.openCourse(courseId),
      error: err => {
        this.joining.set(false);
        this.joinError.set(apiErrorMessage(err, 'Could not join the course. Please try again.'));
      },
    });
  }

  openCourse(courseId: string | null): void {
    forgetInvite();
    this.router.navigate(['/course', courseId]);
  }

  toDashboard(): void {
    this.router.navigate(['/']);
  }
}
