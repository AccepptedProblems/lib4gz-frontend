import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { ButtonComponent, InputComponent } from '@shared/components';
import { apiErrorMessage } from '@shared/utils/api-error';
import { AdminAccessService } from '../admin-access.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss'
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly access = inject(AdminAccessService);

  readonly isLoading = signal(false);
  readonly errorMessage = signal(this.access.refusal());

  readonly form = inject(FormBuilder).nonNullable.group({
    username: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.auth.login(this.form.getRawValue()).subscribe({
      next: async () => {
        await this.router.navigate(['/']);
        this.isLoading.set(false);
        this.errorMessage.set(this.access.refusal());
      },
      error: err => {
        this.isLoading.set(false);
        this.errorMessage.set(
          !err.status || err.status >= 500
            ? 'Could not reach the server. Check your connection and try again.'
            : apiErrorMessage(err, 'Invalid credentials. Please try again.')
        );
      },
    });
  }
}
