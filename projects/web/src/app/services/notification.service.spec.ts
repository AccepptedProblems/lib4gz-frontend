import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NotificationService } from './notification.service';
import { SIGNED_OUT } from '@shared/auth/auth.service';
import { environment } from '../../environments/environment';

const URL = `${environment.apiUrl}/v1/notifications`;
const COUNT = `${URL}/unseen-count`;

describe('NotificationService', () => {
  let service: NotificationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(NotificationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const answer = (count: number) => http.expectOne(COUNT).flush({ count });

  it('pages the lines with a limit only on the first page', () => {
    let got: unknown;
    service.page({ limit: 20, cursor: null }).subscribe(r => got = r);
    const req = http.expectOne(r => r.url === URL);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.has('cursor')).toBeFalse();
    req.flush({ items: [], nextCursor: 'c2' });
    expect(got).toEqual({ items: [], nextCursor: 'c2' });
  });

  it('sends the cursor of an older page', () => {
    service.page({ limit: 20, cursor: 'c2' }).subscribe();
    const req = http.expectOne(r => r.url === URL);
    expect(req.request.params.get('cursor')).toBe('c2');
    req.flush({ items: [], nextCursor: null });
  });

  it('reads the unseen count with a GET', () => {
    let got: unknown;
    service.getUnseenCount().subscribe(r => got = r);
    const req = http.expectOne(COUNT);
    expect(req.request.method).toBe('GET');
    req.flush({ count: 3 });
    expect(got).toEqual({ count: 3 });
  });

  it('marks the bell seen, one line read and every line read with empty POSTs', () => {
    const calls = [
      { call: service.markSeen(), url: `${URL}/seen` },
      { call: service.markRead('ntf_1'), url: `${URL}/ntf_1/read` },
      { call: service.markAllRead(), url: `${URL}/read-all` },
    ];
    for (const { call, url } of calls) {
      call.subscribe();
      const req = http.expectOne(url);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});
      req.flush(null, { status: 204, statusText: 'No Content' });
    }
  });

  it('keeps the number the count call answers', () => {
    expect(service.unseenCount()).toBe(0);
    service.refreshCount();
    answer(5);
    expect(service.unseenCount()).toBe(5);
  });

  it('asks once while a count call is in flight', () => {
    service.refreshCount();
    service.refreshCount();
    answer(1);
  });

  it('asks nothing within 30 seconds of the answer, and again after them', fakeAsync(() => {
    service.refreshCount();
    tick(10_000);
    answer(1);
    tick(29_999);
    service.refreshCount();
    http.expectNone(COUNT);
    tick(1);
    service.refreshCount();
    answer(2);
    expect(service.unseenCount()).toBe(2);
  }));

  it('keeps the old number after a failed call and asks again at once', fakeAsync(() => {
    service.refreshCount();
    answer(4);
    tick(30_000);
    service.refreshCount();
    http.expectOne(COUNT).flush(null, { status: 500, statusText: 'Server Error' });
    expect(service.unseenCount()).toBe(4);
    service.refreshCount();
    answer(6);
    expect(service.unseenCount()).toBe(6);
  }));

  it('sets the number to 0, drops the call in flight and starts the gap when cleared', fakeAsync(() => {
    service.unseenCount.set(4);
    service.refreshCount();
    const old = http.expectOne(COUNT);
    service.clearCount();
    expect(old.cancelled).toBeTrue();
    expect(service.unseenCount()).toBe(0);
    tick(29_999);
    service.refreshCount();
    http.expectNone(COUNT);
    tick(1);
    service.refreshCount();
    answer(2);
  }));

  it('forgets the number and the last call on sign-out', () => {
    service.refreshCount();
    answer(4);
    TestBed.inject(SIGNED_OUT).next();
    expect(service.unseenCount()).toBe(0);
    service.refreshCount();
    answer(1);
  });

  it('drops the count call in flight at sign-out', () => {
    service.refreshCount();
    const old = http.expectOne(COUNT);
    TestBed.inject(SIGNED_OUT).next();
    expect(old.cancelled).toBeTrue();
    service.refreshCount();
    answer(1);
    expect(service.unseenCount()).toBe(1);
  });
});
