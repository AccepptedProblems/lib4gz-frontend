import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '@env';
import { AuthService } from '@shared/auth/auth.service';
import { UserResponse, UserRole } from '@shared/models';

@Injectable({ providedIn: 'root' })
export class AdminAccessService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** Why the last check kept the person out; the sign-in screen shows it. */
  readonly refusal = signal('');

  /** Asks the server for the role, never the copy in the browser. Anyone who is not an admin is signed out. */
  check(): Observable<boolean> {
    this.refusal.set('');
    if (!this.auth.isAuthenticated()) return of(false);

    return this.http.get<UserResponse>(`${environment.apiUrl}/v1/users/me`).pipe(
      map(user => {
        if (user.role === UserRole.ADMIN) {
          this.auth.setCurrentUser(user);
          return true;
        }
        this.auth.logout();
        this.refusal.set('This account is not an admin.');
        return false;
      }),
      catchError((error: HttpErrorResponse) => {
        if (error.status !== 401) {
          this.refusal.set('Could not check your account. Check your connection and try again.');
        }
        return of(false);
      })
    );
  }
}
