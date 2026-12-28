import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { InviteService } from './invite.service';
import { CourseCacheService } from './course-cache.service';
import { environment } from '../../environments/environment';

const API = `${environment.apiUrl}/v1`;
const TOKEN = 'Abc_123-xyzAbc_123-xyzAbc_123-xyzAbc_123-x';

describe('InviteService', () => {
  let service: InviteService;
  let http: HttpTestingController;
  let bust: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(InviteService);
    http = TestBed.inject(HttpTestingController);
    bust = spyOn(TestBed.inject(CourseCacheService), 'bustFreshness');
  });

  afterEach(() => http.verify());

  it('copyLink posts no body to the course\'s invite-link and keeps the cache', () => {
    let got: unknown;
    service.copyLink('crs_1').subscribe(r => got = r);
    const req = http.expectOne(`${API}/courses/crs_1/invite-link`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ token: TOKEN });
    expect(got).toEqual({ token: TOKEN });
    expect(bust).not.toHaveBeenCalled();
  });

  it('preview gets the invite and keeps the cache', () => {
    let got: unknown;
    service.preview(TOKEN).subscribe(r => got = r);
    const req = http.expectOne(`${API}/invites/${TOKEN}`);
    expect(req.request.method).toBe('GET');
    req.flush({ courseTitle: 'Maths', teacherName: 'Ann' });
    expect(got).toEqual({ courseTitle: 'Maths', teacherName: 'Ann' });
    expect(bust).not.toHaveBeenCalled();
  });

  it('standing gets the invite\'s standing and keeps the cache', () => {
    let got: unknown;
    service.standing(TOKEN).subscribe(r => got = r);
    const req = http.expectOne(`${API}/invites/${TOKEN}/standing`);
    expect(req.request.method).toBe('GET');
    req.flush({ standing: 'NEW', courseId: null });
    expect(got).toEqual({ standing: 'NEW', courseId: null });
    expect(bust).not.toHaveBeenCalled();
  });

  it('accept posts no body and busts the cache once it succeeds', () => {
    let got: unknown;
    service.accept(TOKEN).subscribe(r => got = r);
    const req = http.expectOne(`${API}/invites/${TOKEN}/accept`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    expect(bust).not.toHaveBeenCalled();
    req.flush({ courseId: 'crs_1' });
    expect(got).toEqual({ courseId: 'crs_1' });
    expect(bust).toHaveBeenCalledTimes(1);
  });

  it('accept refused leaves the cache alone', () => {
    service.accept(TOKEN).subscribe({ error: () => undefined });
    http.expectOne(`${API}/invites/${TOKEN}/accept`).flush(
      { errors: [{ reason: 'No' }] }, { status: 403, statusText: 'Forbidden' }
    );
    expect(bust).not.toHaveBeenCalled();
  });

  it('encodes a token taken from the address before it goes into the path', () => {
    service.preview('a/../b').subscribe();
    const req = http.expectOne(r => r.url.startsWith(`${API}/invites/`));
    expect(req.request.url).toBe(`${API}/invites/a%2F..%2Fb`);
    req.flush({ courseTitle: '', teacherName: '' });
  });
});
