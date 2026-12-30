import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { ButtonComponent, IconButtonComponent, PageColumnComponent, SideSheetComponent, ToastComponent } from '@shared/components';

@Component({
  selector: 'app-frame',
  imports: [
    NgTemplateOutlet, RouterOutlet, RouterLink, RouterLinkActive,
    ButtonComponent, IconButtonComponent, PageColumnComponent, SideSheetComponent, ToastComponent,
  ],
  templateUrl: './frame.component.html',
  styleUrl: './frame.component.scss'
})
export class FrameComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly userName = this.auth.userName;
  readonly menuOpen = signal(false);
  readonly links = [
    { path: '/', label: 'Overview', icon: 'dashboard' },
    { path: '/users', label: 'Users', icon: 'group' },
    { path: '/teachers', label: 'Teachers', icon: 'school' },
    { path: '/announcements', label: 'Announcements', icon: 'campaign' },
    { path: '/history', label: 'History', icon: 'history' },
  ];

  signOut(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
