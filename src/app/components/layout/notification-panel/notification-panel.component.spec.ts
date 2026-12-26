import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotificationPanelComponent } from './notification-panel.component';
import { CourseCacheService, NotificationService } from '../../../services';
import { NotificationItem } from '../../../shared/models';
import { environment } from '../../../../environments/environment';

const URL = `${environment.apiUrl}/v1/notifications`;

const item = (id: string, over: Partial<NotificationItem> = {}): NotificationItem => ({
  id, kind: 'NOTIFICATION', type: 'ENROLLMENT_APPROVED', courseId: 'crs_1', lessonId: null,
  actors: [], actorCount: 0, params: { courseTitle: id },
  title: null, body: null, link: null, at: 0, read: false, ...over,
});

let built = 0;
@Component({ selector: 'app-screen-stub', template: '' })
class ScreenStub {
  constructor() { built++; }
}
@Component({ selector: 'app-other-stub', template: '' })
class OtherStub {}

describe('NotificationPanelComponent', () => {
  let fixture: ComponentFixture<NotificationPanelComponent>;
  let http: HttpTestingController;
  let service: NotificationService;
  let navigate: jasmine.Spy;
  let closed: number;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(NotificationService);
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    closed = 0;
  });

  afterEach(() => http.verify());

  const open = () => {
    fixture = TestBed.createComponent(NotificationPanelComponent);
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.detectChanges();
  };
  const listCall = () => http.expectOne(r => r.url === URL);
  const answer = (items: NotificationItem[], nextCursor: string | null = null) => {
    listCall().flush({ items, nextCursor });
    fixture.detectChanges();
  };
  const seen = () => http.expectOne(`${URL}/seen`).flush(null);
  const el = () => fixture.nativeElement as HTMLElement;
  const lines = () => Array.from(el().querySelectorAll<HTMLButtonElement>('.line'));
  const button = (label: string) => Array.from(el().querySelectorAll('button'))
    .find(b => b.textContent?.trim() === label);
  const press = (label: string) => {
    button(label)!.click();
    fixture.detectChanges();
  };

  it('asks seen only once the first page has arrived, then shows no new ones', () => {
    service.unseenCount.set(4);
    open();
    http.expectNone(`${URL}/seen`);
    expect(service.unseenCount()).toBe(4);
    answer([item('ntf_1'), item('ntf_2', { read: true })]);
    seen();
    expect(service.unseenCount()).toBe(0);
    expect(lines().map(l => l.classList.contains('line--unread'))).toEqual([true, false]);
    expect(lines()[0].textContent).toContain('You joined ntf_1.');
    expect(lines()[0].querySelector('.line-icon')?.textContent).toBe('how_to_reg');
  });

  it('keeps the number at 0 when a count call answers late', () => {
    service.refreshCount();
    const count = http.expectOne(`${URL}/unseen-count`);
    open();
    answer([]);
    seen();
    expect(count.cancelled).toBeTrue();
    expect(service.unseenCount()).toBe(0);
    service.refreshCount();
    http.expectNone(`${URL}/unseen-count`);
  });

  it('marks a pressed line read, closes and opens its screen', () => {
    open();
    answer([item('ntf_1')]);
    seen();
    lines()[0].click();
    http.expectOne(`${URL}/ntf_1/read`).flush(null);
    expect(closed).toBe(1);
    expect(navigate).toHaveBeenCalledOnceWith('/course/crs_1');
  });

  it('builds the screen anew when the line leads to the address already open', async () => {
    navigate.and.callThrough();
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    const bust = spyOn(TestBed.inject(CourseCacheService), 'bustFreshness');
    router.resetConfig([{ path: 'course/:id', component: ScreenStub }, { path: '**', component: OtherStub }]);
    built = 0;
    const harness = await RouterTestingHarness.create('/before');
    await harness.navigateByUrl('/course/crs_1?prefix=1.1');
    expect(built).toBe(1);

    open();
    answer([item('ntf_1')]);
    seen();
    navigate.calls.reset();
    lines()[0].click();
    http.expectOne(`${URL}/ntf_1/read`).flush(null);
    await harness.fixture.whenStable();

    expect(built).toBe(2);
    expect(bust).toHaveBeenCalled();
    expect(router.url).toBe('/course/crs_1?prefix=1.1');
    expect(location.path()).toBe('/course/crs_1?prefix=1.1');
    // Back leaves the screen at once: no blank or repeated entry was added.
    location.back();
    await harness.fixture.whenStable();
    expect(location.path()).toBe('/before');
  });

  // The board reads `?note=` and `?comment=` as streams, so the screen must stay and only the query change.
  it('changes only the query of a board already on screen for one of its lines', async () => {
    navigate.and.callThrough();
    const router = TestBed.inject(Router);
    const path = '/course/crs_1/lesson/les_1/summary';
    router.resetConfig([{ path: 'course/:id/lesson/:lessonId/summary', component: ScreenStub }]);
    built = 0;
    const harness = await RouterTestingHarness.create(path);
    const queries: string[] = [];
    harness.routeDebugElement!.injector.get(ActivatedRoute).queryParamMap
      .subscribe(q => queries.push(`${q.get('note')} ${q.get('comment')}`));

    open();
    answer([item('ntf_1', {
      type: 'BOARD_COMMENT_REPLIED', lessonId: 'les_1', actors: [{ id: 'usr_1', name: 'An' }], actorCount: 1,
      params: { lessonTitle: 'Lesson', noteId: 'bnt_1', commentId: 'bcm_1' },
    })]);
    seen();
    lines()[0].click();
    http.expectOne(`${URL}/ntf_1/read`).flush(null);
    await harness.fixture.whenStable();

    expect(router.url).toBe(`${path}?note=bnt_1&comment=bcm_1`);
    expect(queries).toEqual(['null null', 'bnt_1 bcm_1']);
    expect(built).toBe(1);
  });

  it('does not come back when another navigation takes over while it is leaving', async () => {
    navigate.and.callThrough();
    const router = TestBed.inject(Router);
    const later = () => new Promise<boolean>(resolve => setTimeout(() => resolve(true)));
    router.resetConfig([
      { path: 'course/:id', component: ScreenStub },
      { path: 'elsewhere', component: OtherStub, canActivate: [later] },
      { path: '**', component: OtherStub },
    ]);
    built = 0;
    const harness = await RouterTestingHarness.create('/course/crs_1');

    open();
    answer([item('ntf_1')]);
    seen();
    lines()[0].click();
    const elsewhere = router.navigateByUrl('/elsewhere');
    http.expectOne(`${URL}/ntf_1/read`).flush(null);
    await elsewhere;
    await harness.fixture.whenStable();

    expect(router.url).toBe('/elsewhere');
    expect(TestBed.inject(Location).path()).toBe('/elsewhere');
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(OtherStub);
    expect(built).toBe(1);
  });

  it('opens an announcement link in a new tab and sends no read', () => {
    const openTab = spyOn(window, 'open');
    open();
    answer([
      item('anc_1', { kind: 'ANNOUNCEMENT', type: null, title: 'News', body: 'Text', link: 'https://example.test/n' }),
      item('anc_2', { kind: 'ANNOUNCEMENT', type: null, title: 'Quiet', body: 'No link' }),
    ]);
    seen();
    lines()[0].click();
    expect(openTab).toHaveBeenCalledOnceWith('https://example.test/n', '_blank', 'noopener');
    lines()[1].click();
    expect(openTab).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    http.expectNone(r => r.url.endsWith('/read'));
  });

  it('marks every line read', () => {
    open();
    answer([item('ntf_1'), item('ntf_2')]);
    seen();
    press('Mark all as read');
    http.expectOne(`${URL}/read-all`).flush(null);
    fixture.detectChanges();
    expect(el().querySelector('.line--unread')).toBeNull();
  });

  it('loads older lines after the ones shown, without asking seen again', () => {
    open();
    answer([item('ntf_1')], 'c2');
    seen();
    press('Load older');
    const req = listCall();
    expect(req.request.params.get('cursor')).toBe('c2');
    req.flush({ items: [item('ntf_2')], nextCursor: null });
    fixture.detectChanges();
    expect(lines().length).toBe(2);
    expect(button('Load older')).toBeUndefined();
  });

  it('says when there is nothing', () => {
    open();
    answer([]);
    seen();
    expect(el().textContent).toContain('Nothing new yet.');
    expect(button('Mark all as read')).toBeUndefined();
  });

  it('shows the failure and retries, asking seen only after a page', () => {
    service.unseenCount.set(2);
    open();
    listCall().flush({ errors: [{ reason: 'private' }] }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Your notifications could not be loaded.');
    expect(el().textContent).not.toContain('private');
    expect(el().textContent).not.toContain('Nothing new yet.');
    expect(service.unseenCount()).toBe(2);
    press('Try again');
    answer([item('ntf_1')]);
    seen();
    expect(lines().length).toBe(1);
  });

  it('keeps the lines when an older page fails and asks for the same one again', () => {
    open();
    answer([item('ntf_1')], 'c2');
    seen();
    press('Load older');
    listCall().flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(lines().length).toBe(1);
    press('Try again');
    expect(listCall().request.params.get('cursor')).toBe('c2');
  });
});
