import { Component, DestroyRef, computed, inject, signal, HostListener, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService, MeService, NotificationService } from '../../../services';
import { NotificationPanelComponent } from '../notification-panel/notification-panel.component';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, NotificationPanelComponent],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss'
})
export class NavbarComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly meService = inject(MeService);
  private readonly router = inject(Router);
  private readonly notificationService = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly userInitial = this.authService.userInitial;
  readonly userName = this.authService.userName;
  readonly avatarMenuOpen = signal(false);
  readonly bellOpen = signal(false);
  readonly unseenCount = this.notificationService.unseenCount;
  readonly badge = computed(() => (this.unseenCount() > 99 ? '99+' : `${this.unseenCount()}`));

  ngOnInit(): void {
    // Refresh the stored user once per app load: picks up role grants and fills in
    // sessions stored before the full user was kept in localStorage.
    if (this.authService.isAuthenticated()) {
      this.meService.getMe().subscribe({
        next: user => this.authService.setCurrentUser(user),
        error: () => {},
      });
    }

    this.refreshCount();
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.refreshCount());
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') this.refreshCount();
  }

  private refreshCount(): void {
    if (this.authService.isAuthenticated()) this.notificationService.refreshCount();
  }

  toggleAvatarMenu(event: Event): void {
    event.stopPropagation();
    this.closeBell();
    this.avatarMenuOpen.update(open => !open);
  }

  toggleBell(event: Event): void {
    event.stopPropagation();
    this.closeMenu();
    this.bellOpen.update(open => !open);
  }

  closeBell(): void {
    this.bellOpen.set(false);
  }

  closeMenu(): void {
    this.avatarMenuOpen.set(false);
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  // One method for both: of two HostListeners for one event, Angular keeps only the last.
  @HostListener('document:click')
  closeMenus(): void {
    this.closeMenu();
    this.closeBell();
  }
}
