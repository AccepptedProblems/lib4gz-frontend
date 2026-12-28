import { inject } from '@angular/core';
import { SIGNED_OUT } from '@shared/auth/auth.service';
import { CourseCacheService } from './course-cache.service';

/** Shared-machine privacy: a sign-out drops all cached course data. Runs at start-up, so it holds even when no course was opened. */
export function clearCacheOnSignOut(): void {
  const cache = inject(CourseCacheService);
  inject(SIGNED_OUT).subscribe(() => {
    cache.clearAll().catch(() => {});
  });
}
