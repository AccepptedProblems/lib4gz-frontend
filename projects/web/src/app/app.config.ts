import { ApplicationConfig, provideEnvironmentInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { routes } from './app.routes';
import { clearCacheOnSignOut } from './services/clear-cache-on-sign-out';
import { routerOptions } from '@shared/router-options';
import { jwtInterceptor } from '@shared/auth/jwt.interceptor';
import { errorInterceptor } from '@shared/auth/error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withRouterConfig(routerOptions)),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor])),
    provideEnvironmentInitializer(clearCacheOnSignOut)
  ]
};
