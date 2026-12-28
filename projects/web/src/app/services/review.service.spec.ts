import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ReviewService } from './review.service';
import { CourseCacheService } from './course-cache.service';
import { environment } from '../../environments/environment';

const API = `${environment.apiUrl}/v1`;

describe('ReviewService', () => {
  let service: ReviewService;
  let http: HttpTestingController;
  let bust: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ReviewService);
    http = TestBed.inject(HttpTestingController);
    bust = spyOn(TestBed.inject(CourseCacheService), 'bustFreshness');
  });

  afterEach(() => http.verify());

  it('sends a mark with the answeredAt, a null mark included, and busts the cache', () => {
    service.mark('ans_1', 'RIGHT', 5).subscribe();
    let req = http.expectOne(`${API}/answers/ans_1/mark`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ mark: 'RIGHT', answeredAt: 5 });
    req.flush({});
    service.mark('ans_1', null, 0).subscribe();
    req = http.expectOne(`${API}/answers/ans_1/mark`);
    expect(req.request.body).toEqual({ mark: null, answeredAt: 0 });
    req.flush({});
    expect(bust).toHaveBeenCalledTimes(2);
  });

  it('leaves the cache alone when a mark is refused', () => {
    let status = 0;
    service.mark('ans_1', 'WRONG', 5).subscribe({ error: e => status = e.status });
    http.expectOne(`${API}/answers/ans_1/mark`).flush({}, { status: 409, statusText: 'Conflict' });
    expect(status).toBe(409);
    expect(bust).not.toHaveBeenCalled();
  });

  it('posts a comment and busts the cache', () => {
    service.comment('ans_1', 'Good').subscribe();
    const req = http.expectOne(`${API}/answers/ans_1/comment`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ comment: 'Good' });
    req.flush({});
    expect(bust).toHaveBeenCalledTimes(1);
  });

  it('saves a review, answers null on a 204 and busts the cache', () => {
    let got: unknown = 'unset';
    service.saveReview('les_1', 'usr_1', '').subscribe(r => got = r);
    const req = http.expectOne(`${API}/lessons/les_1/reviews/usr_1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ content: '' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(got).toBeNull();
    expect(bust).toHaveBeenCalledTimes(1);
  });

  it('marks a lesson as reviewed, busts the cache and tells who shows the count, and does neither when refused', () => {
    let told = 0;
    let got: unknown;
    service.allReviewed.subscribe(() => told++);
    service.markAllReviewed('les_1').subscribe({ error: () => {} });
    http.expectOne(`${API}/lessons/les_1/review/mark-all-reviewed`).flush({}, { status: 403, statusText: 'x' });
    expect([told, bust.calls.count()]).toEqual([0, 0]);

    service.markAllReviewed('les_1').subscribe(r => got = r);
    const req = http.expectOne(`${API}/lessons/les_1/review/mark-all-reviewed`);
    expect(req.request.method).toBe('POST');
    req.flush({ students: 3 });
    expect(got).toEqual({ students: 3 });
    expect([told, bust.calls.count()]).toEqual([1, 1]);
  });

  it('reads my review, and null on a 204', () => {
    let got: unknown = 'unset';
    service.myReview('les_1').subscribe(r => got = r);
    const req = http.expectOne(`${API}/lessons/les_1/reviews/me`);
    expect(req.request.method).toBe('GET');
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(got).toBeNull();
    expect(bust).not.toHaveBeenCalled();
  });

  it('reads the lessons, one student and the questions', () => {
    service.lessons('crs_1').subscribe();
    service.student('les_1', 'usr_1').subscribe();
    service.questions('les_1').subscribe();
    for (const url of [
      `${API}/courses/crs_1/review/lessons`,
      `${API}/lessons/les_1/review/students/usr_1`,
      `${API}/lessons/les_1/review/questions`,
    ]) {
      const req = http.expectOne(url);
      expect(req.request.method).toBe('GET');
      req.flush({});
    }
  });

  it('pages the students of a list, leaving out an empty cursor', () => {
    service.students('les_1', { list: 'toReview', limit: 20, cursor: null }).subscribe();
    let req = http.expectOne(r => r.url === `${API}/lessons/les_1/review/students`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('list')).toBe('toReview');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.has('cursor')).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    service.students('les_1', { list: 'reviewed', limit: 20, cursor: 'c2' }).subscribe();
    req = http.expectOne(r => r.url === `${API}/lessons/les_1/review/students`);
    expect(req.request.params.get('list')).toBe('reviewed');
    expect(req.request.params.get('cursor')).toBe('c2');
    req.flush({ items: [], nextCursor: null });
  });

  it('pages the answers of a question', () => {
    service.answers('qst_1', { limit: 20 }).subscribe();
    let req = http.expectOne(r => r.url === `${API}/questions/qst_1/review/answers`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.has('cursor')).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    service.answers('qst_1', { limit: 20, cursor: 'c2' }).subscribe();
    req = http.expectOne(r => r.url === `${API}/questions/qst_1/review/answers`);
    expect(req.request.params.get('cursor')).toBe('c2');
    req.flush({ items: [], nextCursor: null });
  });
});
