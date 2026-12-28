import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AdminAccessService } from './admin-access.service';

export const adminGuard: CanActivateFn = () => {
  const signIn = inject(Router).createUrlTree(['/login']);
  return inject(AdminAccessService).check().pipe(map(isAdmin => isAdmin || signIn));
};
