import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastService } from '@shared/components/toast/toast.component';
import { UserRole } from '@shared/models';
import { Announcement } from './admin-api.service';
import { detailOf, overviewOf, personOf } from './admin.spec-helpers';
import { AnnouncementsComponent } from './announcements/announcements.component';
import { HistoryComponent } from './history/history.component';
import { niceTop } from './overview/daily-chart.component';
import { OverviewComponent } from './overview/overview.component';
import { PeopleComponent } from './people/people.component';
import { PersonComponent } from './person/person.component';

const FAILED = { status: 500, statusText: 'Server error' };

describe('admin screens', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'overview', component: OverviewComponent },
          { path: 'users', component: PeopleComponent },
          { path: 'users/:id', component: PersonComponent },
          { path: 'teachers', component: PeopleComponent, data: { teachers: true } },
          { path: 'announcements', component: AnnouncementsComponent },
          { path: 'history', component: HistoryComponent },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  const page = () => harness.routeNativeElement!;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const open = async (path: string) => { await harness.navigateByUrl(path); };
  const ask = (path: string) => http.expectOne(req => req.url === `/api/v1/admin${path}` || req.url.endsWith(`/v1/admin${path}`));
  const answer = (request: TestRequest, body: unknown) => { request.flush(body as object); harness.detectChanges(); };
  const settle = async () => { await harness.fixture.whenStable(); harness.detectChanges(); };
  const button = (words: string, root: ParentNode = page()) =>
    Array.from(root.querySelectorAll('button')).filter(b => b.textContent!.trim() === words).at(-1)!;
  const press = (words: string) => { button(words).click(); harness.detectChanges(); };

  describe('overview', () => {
    it('shows the counts and links them to the lists behind them', async () => {
      await open('/overview');
      answer(ask('/overview'), overviewOf());
      const tiles = Array.from(page().querySelectorAll('.tile')).map(t => t.textContent!.replace(/\s+/g, ' ').trim());
      expect(tiles).toEqual([
        'Active in the last 7 days340', 'Active in the last 30 days800', 'New in the last 7 days12', 'New in the last 30 days45', 'All users1,200',
        'Active in the last 7 days9', 'Active in the last 30 days14', 'Have a course17', 'No course yet3', 'All teachers20',
      ]);
      const links = Array.from(page().querySelectorAll('a.tile')).map(a => a.getAttribute('href'));
      expect(links).toEqual(['/users?filter=ACTIVE_7', '/users?filter=ACTIVE_30', '/users', '/teachers?filter=ACTIVE_7', '/teachers?filter=ACTIVE_30', '/teachers?filter=NO_COURSE', '/teachers']);
      expect(text()).toContain('1 blocked user.');
    });

    it('draws the rebuilt days paler and says why', async () => {
      await open('/overview');
      answer(ask('/overview'), overviewOf());
      expect(page().querySelectorAll('.column').length).toBe(30);
      expect(page().querySelectorAll('.column--rebuilt').length).toBe(27);
      expect(text()).toContain('Days before Dec 26, 2026 were rebuilt');
      const plot = page().querySelector<HTMLElement>('.plot')!;
      plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      harness.detectChanges();
      expect(page().querySelector('.tip')!.textContent).toContain('Mon, Dec 28');
      expect(page().querySelector('.tip')!.textContent).toContain('29 active');
    });

    it('offers another try when it fails', async () => {
      await open('/overview');
      ask('/overview').flush(null, FAILED);
      harness.detectChanges();
      expect(text()).toContain('Could not load the overview');
      press('Try again');
      answer(ask('/overview'), overviewOf({ daily: overviewOf().daily.map(d => ({ ...d, active: 0 })) }));
      expect(page().querySelectorAll('.tile').length).toBe(10);
    });

    it('rounds the top of the chart up to a number with a whole half', () => {
      expect([0, 1, 2, 3, 5, 10, 11, 29, 41, 100, 101].map(niceTop)).toEqual([2, 2, 2, 4, 10, 10, 20, 40, 100, 100, 200]);
    });
  });

  describe('people', () => {
    it('takes the filter from the address, and loads more after the last row', async () => {
      await open('/users?filter=ACTIVE_7');
      const first = ask('/users');
      expect(first.request.params.get('filter')).toBe('ACTIVE_7');
      expect(first.request.params.has('role')).toBeFalse();
      answer(first, { items: [personOf()], nextCursor: 'next' });
      expect(text()).toContain('binh · binh@x.com');
      press('Load more');
      const second = ask('/users');
      expect(second.request.params.get('cursor')).toBe('next');
      answer(second, { items: [personOf({ id: 'usr_c', name: 'Chi', blocked: true, lastActiveDay: null })], nextCursor: null });
      expect(page().querySelectorAll('tbody tr').length).toBe(2);
      expect(text()).toContain('Blocked');
      expect(text()).toContain('Not known');
      expect(button('Load more')).toBeUndefined();
    });

    it('searches once the typing stops, and drops an older answer', async () => {
      await open('/users');
      const old = ask('/users');
      const box = page().querySelector('input')!;
      for (const value of ['b', 'bi', 'bin']) {
        box.value = value;
        box.dispatchEvent(new Event('input'));
      }
      await new Promise(done => setTimeout(done, 350));
      await settle();
      const asked = ask('/users');
      expect(asked.request.params.get('q')).toBe('bin');
      expect(old.cancelled).toBeTrue();
      expect(TestBed.inject(Router).url).toBe('/users?q=bin');
      answer(asked, { items: [], nextCursor: null });
      expect(text()).toContain('Nobody matches');
      expect(box.value).toBe('bin');
    });

    it('lists teachers with their courses and students', async () => {
      await open('/teachers?filter=BLOCKED');
      const asked = ask('/users');
      expect(asked.request.params.get('role')).toBe('TEACHER');
      expect(asked.request.params.has('filter')).toBeFalse();
      answer(asked, { items: [personOf({ roles: [UserRole.USER, UserRole.TEACHER], coursesCreated: 2, students: 1500 })], nextCursor: null });
      expect(text()).toContain('1,500');
      expect(text()).toContain('None yet');
      expect(text()).toContain('No course yet');
    });
  });

  describe('one person', () => {
    const toast = () => TestBed.inject(ToastService).messages().at(-1)?.text;

    it('makes a teacher after a yes', async () => {
      await open('/users/usr_b');
      answer(ask('/users/usr_b'), detailOf());
      expect(text()).toContain('Waiting');
      expect(text()).toContain('Days active in the last 302');
      press('Make a teacher');
      http.expectNone(() => true);
      press('Make a teacher');
      const sent = ask('/users/usr_b/teacher');
      expect(sent.request.method).toBe('PUT');
      answer(sent, detailOf({ roles: [UserRole.USER, UserRole.TEACHER] }));
      expect(button('Remove teacher')).toBeTruthy();
      expect(toast()).toBe('Bình is now a teacher');
    });

    it('blocks and unblocks', async () => {
      await open('/users/usr_b');
      answer(ask('/users/usr_b'), detailOf());
      press('Block');
      expect(text()).toContain('signed out everywhere');
      press('Block');
      answer(ask('/users/usr_b/block'), detailOf({ blocked: true }));
      press('Unblock');
      press('Unblock');
      const sent = ask('/users/usr_b/block');
      expect(sent.request.method).toBe('DELETE');
      answer(sent, detailOf());
      expect(button('Block')).toBeTruthy();
    });

    it('keeps the question open while the change is on its way', async () => {
      await open('/users/usr_b');
      answer(ask('/users/usr_b'), detailOf());
      press('Block');
      press('Block');
      press('Cancel');
      expect(text()).toContain('signed out everywhere');
      answer(ask('/users/usr_b/block'), detailOf({ blocked: true }));
      expect(text()).not.toContain('signed out everywhere');
    });

    it('offers no Block on an admin, and tells why a change was refused', async () => {
      await open('/users/usr_b');
      answer(ask('/users/usr_b'), detailOf({ roles: [UserRole.ADMIN, UserRole.TEACHER] }));
      expect(button('Block')).toBeUndefined();
      press('Remove teacher');
      press('Remove teacher');
      ask('/users/usr_b/teacher').flush({ errors: [{ reason: 'No.' }] }, { status: 400, statusText: 'Bad' });
      harness.detectChanges();
      expect(toast()).toBe('No.');
      expect(button('Remove teacher')).toBeTruthy();
    });
  });

  describe('announcements', () => {
    const item: Announcement = { id: 'anc_1', audience: 'ALL', title: 'Hi', body: 'There', link: null, publishAt: 1, expiresAt: null, state: 'LIVE' };

    function fill(label: string, value: string): void {
      const box = Array.from(page().querySelectorAll('label')).find(l => l.textContent!.includes(label))!;
      const field = box.querySelector<HTMLInputElement>('input, select')
        ?? page().querySelector<HTMLInputElement>(`#${box.getAttribute('for')}`)!;
      field.value = value;
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
      harness.detectChanges();
    }

    beforeEach(async () => {
      await open('/announcements');
      answer(ask('/announcements'), { items: [item], nextCursor: null });
    });

    it('publishes to teachers and reads the list again', () => {
      press('New announcement');
      press('Publish now');
      expect(text()).toContain('Write a title');
      fill('Who sees it', 'TEACHERS');
      fill('Title', ' New games ');
      fill('Message', 'Try them');
      press('Publish now');
      const sent = ask('/announcements');
      expect(sent.request.body).toEqual({ audience: 'TEACHERS', title: 'New games', body: 'Try them', link: null, publishAt: null, expiresAt: null });
      answer(sent, item);
      answer(ask('/announcements'), { items: [item], nextCursor: null });
      expect(button('Publish now')).toBeUndefined();
    });

    it('refuses an unsafe link and an end before the start', () => {
      press('New announcement');
      fill('Title', 'T');
      fill('Message', 'M');
      fill('Link', 'javascript:alert(1)');
      press('Publish now');
      expect(text()).toContain('Use a full address');
      fill('Link', 'https://library4gz.com');
      fill('Starts', '2099-01-02T10:00');
      fill('Ends', '2099-01-01T10:00');
      press('Schedule');
      expect(text()).toContain('The end must be later than the start');
      fill('Ends', '2099-06-01T10:00');
      press('Schedule');
      expect(text()).toContain('at most 90 days');
      fill('Ends', '2099-01-03T10:00');
      press('Schedule');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      harness.detectChanges();
      const sent = ask('/announcements');
      expect(sent.request.body.publishAt).toBe(new Date('2099-01-02T10:00').getTime());
      sent.flush(null, FAILED);
      harness.detectChanges();
      expect(text()).toContain('It was not published');
      expect(button('Schedule')).toBeTruthy();
    });

    it('ends one after a yes', () => {
      press('End');
      press('End it');
      answer(ask('/announcements/anc_1/end'), { ...item, state: 'ENDED', expiresAt: 2 });
      expect(text()).toContain('Ended');
      expect(button('End')).toBeUndefined();
    });
  });

  it('tells the history in words', async () => {
    await open('/history');
    answer(ask('/actions'), {
      items: [
        { id: '1', action: 'USER_BLOCKED', adminId: 'a', adminName: 'Alice', targetUserId: 'usr_b', targetName: 'Bình', detail: null, at: 1 },
        { id: '2', action: 'ANNOUNCEMENT_CREATED', adminId: 'a', adminName: 'Alice', targetUserId: null, targetName: null, detail: 'Hi', at: 1 },
      ],
      nextCursor: null,
    });
    const rows = Array.from(page().querySelectorAll('tbody tr')).map(r => r.textContent!.replace(/\s+/g, ' '));
    expect(rows[0]).toMatch(/Alice.*Blocked.*Bình/);
    expect(rows[1]).toContain('Published an announcement');
    expect(rows[1]).toContain('Hi');
  });
});
