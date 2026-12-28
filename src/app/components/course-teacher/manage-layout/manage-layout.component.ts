import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subject, firstValueFrom, of } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CourseService, InviteService, ReviewService } from '../../../services';
import { CourseResponse } from '../../../shared/models';
import {
  ButtonComponent,
  IconButtonComponent,
  PageColumnComponent,
  SidebarToggleComponent,
  SkeletonComponent,
  SmallInputComponent,
  TextareaComponent,
} from '../../../shared/components';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type ScreenState = 'loading' | 'loaded' | 'error';

type ActiveView = 'material' | 'enrollment' | 'submissions' | 'race' | 'fisher';

interface SidebarNavItem {
  id: ActiveView;
  label: string;
  icon: string;
  badge: number | null;
  routePath: string;
}

@Component({
  selector: 'app-manage-layout',
  imports: [
    RouterOutlet,
    FormsModule,
    ButtonComponent,
    IconButtonComponent,
    PageColumnComponent,
    SidebarToggleComponent,
    SkeletonComponent,
    SmallInputComponent,
    TextareaComponent,
  ],
  templateUrl: './manage-layout.component.html',
  styleUrl: './manage-layout.component.scss',
})
export class ManageLayoutComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly courseService = inject(CourseService);
  private readonly inviteService = inject(InviteService);
  private readonly reviewService = inject(ReviewService);
  private readonly toast = inject(ToastService);

  courseId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  courseGone = signal(false);

  course = signal<CourseResponse | null>(null);

  sidebarOpen = signal(false);
  copyingLink = signal(false);

  // Active view determined by URL
  activeView = signal<ActiveView>('material');

  // Course edit mode
  editingCourse = signal(false);
  editCourseTitle = signal('');
  editCourseDescription = signal('');
  savingCourse = signal(false);

  pendingEnrollmentCount = computed(() =>
    this.course()?.pendingEnrollmentCount ?? 0
  );

  /** Students to review, added up over the lessons; 0 also while unknown. */
  toReview = signal(0);
  private readonly readToReview$ = new Subject<void>();

  navItems = computed<SidebarNavItem[]>(() => [
    { id: 'material', label: 'Course Material', icon: 'menu_book', badge: null, routePath: 'material' },
    { id: 'submissions', label: 'Submissions', icon: 'rate_review', badge: this.toReview() || null, routePath: 'submissions' },
    { id: 'enrollment', label: 'Enrollment', icon: 'group', badge: this.pendingEnrollmentCount() || null, routePath: 'enrollment' },
    { id: 'race', label: 'Game Questions', icon: 'quiz', badge: null, routePath: 'game-questions' },
    { id: 'fisher', label: 'Fisher Quizzes', icon: 'phishing', badge: null, routePath: 'fisher-quizzes' },
  ]);

  ngOnInit(): void {
    // switchMap drops the answer of an older read when a newer one has started.
    this.readToReview$.pipe(
      switchMap(() => this.reviewService.lessons(this.courseId()).pipe(
        map(response => response.toReview),
        catchError(() => of(0)),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(count => this.toReview.set(count));

    this.reviewService.allReviewed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.readToReview$.next());

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id && id !== this.courseId()) {
        this.courseId.set(id);
        this.loadInitialData(id);
        this.toReview.set(0);
        this.readToReview$.next();
      }
    });

    // Watch router events to determine active view from URL
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(e => {
      this.updateActiveView(e.urlAfterRedirects);
      if (this.activeView() === 'submissions') this.readToReview$.next();
    });

    this.updateActiveView(this.router.url);
  }

  private updateActiveView(url: string): void {
    if (url.includes('/enrollment')) {
      this.activeView.set('enrollment');
    } else if (url.includes('/submissions')) {
      this.activeView.set('submissions');
    } else if (url.includes('/game-questions')) {
      this.activeView.set('race');
    } else if (url.includes('/fisher-quizzes')) {
      this.activeView.set('fisher');
    } else {
      this.activeView.set('material');
    }
  }

  switchView(item: SidebarNavItem): void {
    this.router.navigate([item.routePath], { relativeTo: this.route });
    this.closeSidebar();
  }

  toggleSidebar(): void {
    this.sidebarOpen.update(v => !v);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  startEditCourse(): void {
    const c = this.course();
    if (!c) return;
    this.editCourseTitle.set(c.title);
    this.editCourseDescription.set(c.description ?? '');
    this.editingCourse.set(true);
  }

  cancelEditCourse(): void {
    this.editingCourse.set(false);
  }

  saveEditCourse(): void {
    const title = this.editCourseTitle().trim();
    if (!title) return;
    this.savingCourse.set(true);
    this.courseService.update(this.courseId(), {
      title,
      description: this.editCourseDescription().trim() || null,
    }).subscribe({
      next: updated => {
        this.course.update(prev => ({ ...updated, pendingEnrollmentCount: prev?.pendingEnrollmentCount }));
        this.editingCourse.set(false);
        this.savingCourse.set(false);
        this.toast.success('Course updated');
      },
      error: () => {
        this.savingCourse.set(false);
        this.toast.error('Failed to update course');
      },
    });
  }

  copyJoinCode(code: string): void {
    const write = navigator.clipboard?.writeText(code) ?? Promise.reject();
    write.then(
      () => this.toast.success('Join code copied'),
      () => this.toast.error('Could not copy. Your browser blocked clipboard access.'),
    );
  }

  /**
   * Safari refuses a clipboard write that starts after a network wait, so where ClipboardItem
   * exists the write starts inside the click with a promise of the text.
   */
  copyInviteLink(): void {
    if (this.copyingLink()) return;
    this.copyingLink.set(true);
    let apiError: unknown = null;
    const link = firstValueFrom(this.inviteService.copyLink(this.courseId()))
      .then(r => `${location.origin}/invite/${r.token}`)
      .catch(e => { apiError = e; throw e; });
    const clipboard = navigator.clipboard;
    const viaText = () => link.then(t => clipboard?.writeText(t) ?? Promise.reject());
    let write: Promise<unknown>;
    try {
      write = typeof ClipboardItem !== 'undefined' && clipboard?.write
        ? clipboard.write([new ClipboardItem({
            'text/plain': link.then(t => new Blob([t], { type: 'text/plain' })),
          })])
        : viaText();
    } catch {
      write = viaText();
    }
    write.then(
      () => this.toast.success('Invite link copied'),
      () => this.toast.error(apiError
        ? apiErrorMessage(apiError, 'Could not create the invite link. Please try again.')
        : 'Could not copy. Your browser blocked clipboard access.'),
    ).finally(() => this.copyingLink.set(false));
    link.catch(() => undefined);
  }

  navigateBackToCourse(): void {
    this.router.navigate(['/course', this.courseId()]);
  }

  retry(): void {
    this.loadInitialData(this.courseId());
  }

  private loadInitialData(courseId: string): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.courseGone.set(false);

    this.courseService.get(courseId, 'pendingCount').subscribe({
      next: course => {
        this.course.set(course);
        this.screenState.set('loaded');
      },
      error: err => {
        this.courseGone.set(err?.status === 403 || err?.status === 404);
        this.errorMessage.set(this.courseGone()
          ? 'This course does not exist, or you do not have access to it.'
          : apiErrorMessage(err, 'Failed to load course data. Please try again.'));
        this.screenState.set('error');
      },
    });
  }
}
