import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '@shared/auth/auth.service';
import { clearSessionKeys, storeSession } from '@shared/auth/session.spec-helpers';
import { appConfig } from './app.config';
import { CourseCacheService } from './services/course-cache.service';

describe('appConfig', () => {
  afterEach(() => clearSessionKeys());

  it('clears the course cache on sign-out, with no course opened', () => {
    const cache = jasmine.createSpyObj<CourseCacheService>('CourseCacheService', ['clearAll']);
    cache.clearAll.and.resolveTo();
    storeSession(3_600_000);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CourseCacheService, useValue: cache },
      ],
    });

    TestBed.inject(AuthService).logout();

    expect(cache.clearAll).toHaveBeenCalledTimes(1);
    TestBed.inject(HttpTestingController).expectOne(req => req.url.endsWith('/v1/auth/logout')).flush(null);
  });
});
