import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnrollmentService } from './enrollment.service';
import { environment } from '../../environments/environment';
import { EnrollmentStatus } from '../shared/models';

const URL = `${environment.apiUrl}/v1/courses/crs_1/enrollments`;

describe('EnrollmentService.page', () => {
  let service: EnrollmentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(EnrollmentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends only the limit when nothing else is set', () => {
    let got: unknown;
    service.page('crs_1', { limit: 25 }).subscribe(r => got = r);
    const req = http.expectOne(r => r.url === URL);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('25');
    for (const k of ['cursor', 'status', 'q']) expect(req.request.params.has(k)).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    expect(got).toEqual({ items: [], nextCursor: 'c2' });
  });

  it('leaves out null, empty and blank options', () => {
    service.page('crs_1', { limit: 25, cursor: null, status: [], q: '  ' }).subscribe();
    const req = http.expectOne(r => r.url === URL);
    for (const k of ['cursor', 'status', 'q']) expect(req.request.params.has(k)).toBeFalse();
    req.flush({ items: [], nextCursor: null });
  });

  it('sends the cursor, the statuses as a comma list and the trimmed search', () => {
    service.page('crs_1', {
      limit: 25, cursor: 'c2', status: [EnrollmentStatus.PENDING, EnrollmentStatus.ACTIVE], q: ' ann '
    }).subscribe();
    const req = http.expectOne(r => r.url === URL);
    expect(req.request.params.get('cursor')).toBe('c2');
    expect(req.request.params.get('status')).toBe('PENDING,ACTIVE');
    expect(req.request.params.get('q')).toBe('ann');
    req.flush({ items: [], nextCursor: null });
  });
});
