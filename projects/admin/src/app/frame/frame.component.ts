import { Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { ButtonComponent, PageColumnComponent } from '@shared/components';

@Component({
  selector: 'app-frame',
  imports: [RouterOutlet, ButtonComponent, PageColumnComponent],
  templateUrl: './frame.component.html',
  styleUrl: './frame.component.scss'
})
export class FrameComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly userName = this.auth.userName;

  signOut(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
