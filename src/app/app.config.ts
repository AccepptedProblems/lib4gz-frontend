import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { RouterConfigOptions, provideRouter, withRouterConfig } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { routes } from './app.routes';
import { jwtInterceptor } from './interceptors/jwt.interceptor';
import { errorInterceptor } from './interceptors/error.interceptor';

/**
 * 'computed': a guard that refuses a Back or Forward moves the browser back to the page it left,
 * instead of writing that page's address over the history entry it had moved to.
 */
export const routerOptions: RouterConfigOptions = {
  paramsInheritanceStrategy: 'always',
  canceledNavigationResolution: 'computed',
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withRouterConfig(routerOptions)),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor]))
  ]
};
