import { TestBed, fakeAsync, tick, flush } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ComponentFixture } from '@angular/core/testing';
import { EnrollmentManagementComponent } from './enrollment-management.component';
import { environment } from '../../../../../environments/environment';
import { ToastService } from '../../../../shared/components/toast/toast.component';

const ENROLLMENTS = `${environment.apiUrl}/v1/courses/crs_1/enrollments`;
const COURSE = `${environment.apiUrl}/v1/courses/crs_1`;

function row(id: string, status = 'ACTIVE') {
  return {
    id, role: 'LEARNER', status, joinedAt: null,
    user: { id: 'usr_' + id, name: 'Name ' + id, email: id + '@x.test' },
  };
}

describe('EnrollmentManagementComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<EnrollmentManagementComponent>;
  let el: HTMLElement;

  async function setup(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [EnrollmentManagementComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'crs_1' })) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EnrollmentManagementComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  /** The one open list read, whatever its query. */
  function listRead(): TestRequest {
    return http.expectOne(r => r.url === ENROLLMENTS && r.method === 'GET');
  }
  function countRead(): TestRequest {
    return http.expectOne(r => r.url === COURSE && r.method === 'GET');
  }
  function answer(req: TestRequest, ids: string[], nextCursor: string | null = null, status = 'ACTIVE'): void {
    req.flush({ items: ids.map(i => row(i, status)), nextCursor });
    fixture.detectChanges();
  }
  function button(label: string): HTMLButtonElement {
    return Array.from(el.querySelectorAll('button')).find(
      b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
    )!;
  }
  function names(): string[] {
    return Array.from(el.querySelectorAll('tbody tr td:first-child')).map(td => td.firstChild!.textContent!.trim());
  }
  function chip(label: string): HTMLButtonElement {
    return Array.from(el.querySelectorAll<HTMLButtonElement>('lib-chip button'))
      .find(b => b.textContent!.trim().startsWith(label))!;
  }

  afterEach(() => http.verify());

  it('says so with a Retry when the load fails, instead of the empty message, and loads again on Retry', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    listRead().flush({ errors: [{ reason: 'The server is busy.' }] }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('The server is busy.');
    expect(el.querySelectorAll('[role="alert"]').length).toBe(1);
    expect(el.textContent).not.toContain('No students yet');

    button('Retry').click();
    fixture.detectChanges();
    const again = listRead();
    expect(el.textContent).withContext('while the read is out').not.toContain('No students yet');
    answer(again, []);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('No students yet');
  });

  it('asks for the first 20, newest first as sent, with no status and no cursor', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    const req = listRead();
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.has('status')).toBeFalse();
    expect(req.request.params.has('cursor')).toBeFalse();
    answer(req, ['b', 'a']);
    expect(names()).toEqual(['Name b', 'Name a']);
    expect(el.textContent).not.toContain(' of ');
  });

  it('sends each tag as its one state, All as none, and returns to the first page', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    answer(listRead(), ['b']);

    for (const [label, status] of [['Active', 'ACTIVE'], ['Pending', 'PENDING'], ['Rejected', 'REJECTED'], ['Inactive', 'INACTIVE']]) {
      chip(label).click();
      const req = listRead();
      expect(req.request.params.get('status')).withContext(label).toBe(status);
      expect(req.request.params.has('cursor')).withContext(label).toBeFalse();
      answer(req, ['x']);
    }
    chip('All').click();
    const all = listRead();
    expect(all.request.params.has('status')).toBeFalse();
    answer(all, ['x']);
  });

  it('shows the waiting number on the Pending tag and hides it at zero or unknown', async () => {
    await setup();
    countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 3 });
    answer(listRead(), ['a']);
    expect(chip('Pending').textContent).toContain('3');
    expect(el.querySelectorAll('.chip__count').length).toBe(1);

    fixture.destroy();
    await TestBed.resetTestingModule();
    await setup();
    countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 0 });
    answer(listRead(), ['a']);
    expect(el.querySelectorAll('.chip__count').length).toBe(0);

    fixture.destroy();
    await TestBed.resetTestingModule();
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a']);
    expect(el.querySelectorAll('.chip__count').length).toBe(0);
  });

  it('sends the cursor on Next, and Previous asks again with the remembered one', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    expect(button('Previous page').disabled).toBeTrue();
    button('Next page').click();
    const second = listRead();
    expect(second.request.params.get('cursor')).toBe('c2');
    answer(second, ['b'], 'c3');
    expect(el.textContent).toContain('Page 2');
    button('Next page').click();
    const third = listRead();
    expect(third.request.params.get('cursor')).toBe('c3');
    answer(third, ['c']);
    expect(button('Next page').disabled).toBeTrue();

    button('Previous page').click();
    const back = listRead();
    expect(back.request.params.get('cursor')).toBe('c2');
    answer(back, ['b'], 'c3');
    button('Previous page').click();
    const first = listRead();
    expect(first.request.params.has('cursor')).toBeFalse();
    answer(first, ['a'], 'c2');
    expect(names()).toEqual(['Name a']);
  });

  it('debounces the search by 300 ms, sends the last text, and returns to the first page', fakeAsync(() => {
    TestBed.configureTestingModule({
      imports: [EnrollmentManagementComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'crs_1' })) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EnrollmentManagementComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    answer(listRead(), ['b']);

    const input = el.querySelector<HTMLInputElement>('input.filter-input')!;
    for (const text of ['a', 'al', 'ali']) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      tick(100);
    }
    http.expectNone(r => r.url === ENROLLMENTS);
    tick(200);
    const req = listRead();
    expect(req.request.params.get('q')).toBe('ali');
    expect(req.request.params.has('cursor')).toBeFalse();
    answer(req, ['z']);
    flush();
  }));

  it('re-reads the page and the count after approve and after reject', async () => {
    await setup();
    countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 2 });
    answer(listRead(), ['p1', 'p2'], null, 'PENDING');

    button('Approve Name p1').click();
    http.expectOne(r => r.url.endsWith('/enrollments/p1/approve')).flush(row('p1'));
    answer(listRead(), ['p2'], null, 'PENDING');
    countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 1 });
    fixture.detectChanges();
    expect(names()).toEqual(['Name p2']);
    expect(chip('Pending').textContent).toContain('1');

    button('Reject Name p2').click();
    http.expectOne(r => r.url.endsWith('/enrollments/p2/reject')).flush(row('p2', 'REJECTED'));
    answer(listRead(), []);
    countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 0 });
    fixture.detectChanges();
    expect(el.querySelectorAll('.chip__count').length).toBe(0);
  });

  it('re-reads the page after a removal, and the count too', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a', 'b']);
    button('Remove Name a').click();
    fixture.detectChanges();
    button('Remove').click();
    http.expectOne(r => r.url.endsWith('/enrollments/a') && r.method === 'DELETE').flush(null);
    answer(listRead(), ['b']);
    countRead().flush({ id: 'crs_1' });
    expect(names()).toEqual(['Name b']);
  });

  it('steps back one page when the shown page comes back empty', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    answer(listRead(), ['b']);

    button('Remove Name b').click();
    fixture.detectChanges();
    button('Remove').click();
    http.expectOne(r => r.url.endsWith('/enrollments/b') && r.method === 'DELETE').flush(null);
    const empty = listRead();
    expect(empty.request.params.get('cursor')).toBe('c2');
    empty.flush({ items: [], nextCursor: null });
    const back = listRead();
    expect(back.request.params.has('cursor')).toBeFalse();
    answer(back, ['a']);
    countRead().flush({ id: 'crs_1' });
    expect(names()).toEqual(['Name a']);
    expect(el.textContent).toContain('Page 1');
  });

  it('drops a slow answer for an older tag', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a']);
    chip('Active').click();
    const slow = listRead();
    chip('Pending').click();
    const fresh = listRead();
    answer(fresh, ['new'], null, 'PENDING');
    expect(slow.cancelled).toBeTrue();
    expect(names()).toEqual(['Name new']);
  });

  it('keeps the shown page, undoes the move and shows the error when Next fails; Previous stays usable', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    listRead().flush({ errors: [{ reason: 'The server is busy.' }] }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(names()).toEqual(['Name a']);
    expect(el.textContent).toContain('Page 1');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('The server is busy.');
    expect(button('Next page').disabled).toBeFalse();
    expect(button('Previous page').disabled).toBeTrue();

    button('Next page').click();
    const retry = listRead();
    expect(retry.request.params.get('cursor')).toBe('c2');
    answer(retry, ['b']);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(button('Previous page').disabled).toBeFalse();
  });

  it('undoes Previous when it fails, and steps back only once when a Next lands empty', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    answer(listRead(), ['b'], 'c3');
    button('Previous page').click();
    listRead().flush({ errors: [{ reason: 'Down.' }] }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el.textContent).toContain('Page 2');
    expect(names()).toEqual(['Name b']);

    button('Next page').click();
    listRead().flush({ items: [], nextCursor: null });
    const back = listRead();
    expect(back.request.params.get('cursor')).toBe('c2');
    answer(back, ['b']);
    expect(el.textContent).toContain('Page 2');
  });

  it('reads the shown page again after a role change, and not the count', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    button('Next page').click();
    answer(listRead(), ['b']);
    button('Change role for Name b').click();
    fixture.detectChanges();
    button('Change Role').click();
    http.expectOne(r => r.url.endsWith('/enrollments/b') && r.method !== 'GET').flush(row('b'));
    const reread = listRead();
    expect(reread.request.params.get('cursor')).toBe('c2');
    http.expectNone(r => r.url === COURSE);
    answer(reread, ['b']);
  });
  it('fits a 669 px host with a 40-character email, and the email sits in the name cell', async () => {
    await setup();
    // The old stylesheet hid the email column under 768 px, and headless opens narrower: measure at 1024 px.
    const frame = window.frameElement as HTMLElement | null;
    const frameWidth = frame?.style.width ?? '';
    if (frame) frame.style.width = '1024px';
    try {
    expect(window.innerWidth).toBeGreaterThanOrEqual(1024);
    document.body.appendChild(el);
    el.style.width = '669px';
    countRead().flush({ id: 'crs_1' });
    const long = { ...row('a', 'PENDING'), joinedAt: '2026-12-14T10:00:00Z', user: { id: 'usr_a', name: 'Name a', email: 'a'.repeat(30) + '@example.com' } };
    listRead().flush({ items: [long], nextCursor: 'c2' });
    fixture.detectChanges();
    const wrap = el.querySelector<HTMLElement>('.table-wrapper')!;
    expect(long.user.email.length).toBe(42);
    expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth);
    expect(el.querySelectorAll('thead th').length).toBe(5);
    expect(el.querySelector('tbody tr td:first-child')!.textContent).toContain(long.user.email);
    } finally {
      el.remove();
      if (frame) frame.style.width = frameWidth;
    }
  });

  it('draws the next-page button with a text colour that differs from its background', async () => {
    await setup();
    document.body.appendChild(el);
    countRead().flush({ id: 'crs_1' });
    answer(listRead(), ['a'], 'c2');
    const style = getComputedStyle(button('Next page'));
    expect(style.color).not.toBe(style.backgroundColor);
    el.remove();
  });

  it('shows Student, Pending and Active in normal case, never the enum words', async () => {
    await setup();
    countRead().flush({ id: 'crs_1' });
    listRead().flush({ items: [row('a', 'PENDING'), { ...row('b'), role: 'TEACHER' }, row('c', 'REJECTED'), row('d', 'INACTIVE')], nextCursor: null });
    fixture.detectChanges();
    const cells = Array.from(el.querySelectorAll('tbody td')).map(td => td.textContent!.trim());
    for (const word of ['Student', 'Teacher', 'Active', 'Pending', 'Rejected', 'Inactive']) {
      expect(cells.some(c => c === word)).withContext(word).toBeTrue();
    }
    for (const word of ['LEARNER', 'TEACHER', 'ACTIVE', 'PENDING', 'REJECTED', 'INACTIVE']) {
      expect(cells.some(c => c === word)).withContext(word).toBeFalse();
    }
    expect(el.querySelector('[aria-label="Pending"]')).not.toBeNull();
  });

  describe('reject with Undo', () => {
    const ENROLLMENT = (id: string) => `${environment.apiUrl}/v1/enrollments/${id}`;
    function toasts() {
      return TestBed.inject(ToastService).messages();
    }
    function sent(id: string, action: 'approve' | 'reject'): TestRequest {
      return http.expectOne(r => r.url === `${ENROLLMENT(id)}/${action}` && r.method === 'POST');
    }
    function noApprove(): void {
      http.expectNone(r => r.url.endsWith('/approve'));
    }
    /** Rejects `id` from a page of pending rows and lands it; returns the toast's Undo. */
    function rejectAndLand(id: string, rows: string[]): () => void {
      button('Reject Name ' + id).click();
      sent(id, 'reject').flush(row(id, 'REJECTED'));
      listRead().flush({ items: rows.map(r => row(r, r === id ? 'REJECTED' : 'PENDING')), nextCursor: null });
      countRead().flush({ id: 'crs_1' });
      fixture.detectChanges();
      const last = toasts()[toasts().length - 1];
      expect(last.text).toBe('Request rejected');
      expect(last.action?.label).toBe('Undo');
      return last.action!.run;
    }

    it('Undo sends the request back to waiting with one update, never an approve, then reads page and count', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1'], null, 'PENDING');
      const undo = rejectAndLand('p1', ['p1']);

      undo();
      undo();
      const put = http.expectOne(r => r.url === ENROLLMENT('p1'));
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ status: 'PENDING' });
      noApprove();
      put.flush(row('p1', 'PENDING'));
      answer(listRead(), ['p1'], null, 'PENDING');
      countRead().flush({ id: 'crs_1', pendingEnrollmentCount: 1 });
      undo();
      http.expectNone(r => r.url === ENROLLMENT('p1'));
      noApprove();
    });

    it('sends one reject for two clicks before the answer, holds the row, and frees it after a failure', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1'], null, 'PENDING');
      const reject = button('Reject Name p1');
      reject.click();
      reject.click();
      const first = sent('p1', 'reject');
      fixture.detectChanges();
      expect(button('Reject Name p1').disabled).withContext('Reject while sent').toBeTrue();
      expect(button('Approve Name p1').disabled).withContext('Approve while sent').toBeTrue();

      first.flush({ errors: [{ reason: 'Nope.' }] }, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(toasts().some(t => t.variant === 'error')).toBeTrue();
      expect(toasts().some(t => t.action)).withContext('no Undo after a failure').toBeFalse();
      expect(button('Reject Name p1').disabled).toBeFalse();
      button('Reject Name p1').click();
      sent('p1', 'reject').flush(row('p1', 'REJECTED'));
      answer(listRead(), ['p1'], null, 'REJECTED');
      countRead().flush({ id: 'crs_1' });
    });

    it('keeps other rows free while one is sent', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1', 'p2'], null, 'PENDING');
      button('Reject Name p1').click();
      const p1 = sent('p1', 'reject');
      fixture.detectChanges();
      expect(button('Reject Name p2').disabled).toBeFalse();
      button('Approve Name p2').click();
      const p2 = sent('p2', 'approve');

      p1.flush(row('p1', 'REJECTED'));
      listRead().flush({ items: [row('p1', 'REJECTED'), row('p2', 'PENDING')], nextCursor: null });
      countRead().flush({ id: 'crs_1' });
      fixture.detectChanges();
      expect(button('Approve Name p2').disabled).withContext('p2 still out').toBeTrue();
      expect(button('Approve Name p1').disabled).withContext('p1 back').toBeFalse();
      p2.flush(row('p2'));
      answer(listRead(), ['p2']);
      countRead().flush({ id: 'crs_1' });
    });

    it('Undo after the list moved to another tag changes the same request and reads the list as now shown', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['a'], 'c2', 'PENDING');
      button('Next page').click();
      answer(listRead(), ['p'], null, 'PENDING');
      button('Reject Name p').click();
      sent('p', 'reject').flush(row('p', 'REJECTED'));
      expect(listRead().request.params.get('cursor')).toBe('c2');
      // Left unanswered: the tag change below takes over and drops it.
      countRead().flush({ id: 'crs_1' });
      const undo = toasts()[0].action!.run;

      chip('Rejected').click();
      answer(listRead(), ['p'], null, 'REJECTED');
      undo();
      http.expectOne(r => r.url === ENROLLMENT('p') && r.method === 'PUT').flush(row('p', 'PENDING'));
      const reread = listRead();
      expect(reread.request.params.get('status')).toBe('REJECTED');
      expect(reread.request.params.has('cursor')).toBeFalse();
      answer(reread, []);
      countRead().flush({ id: 'crs_1' });
      noApprove();
    });

    it('Undo does nothing once the rejected row was approved, or while its approve is out', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1'], null, 'PENDING');
      const undo = rejectAndLand('p1', ['p1']);

      button('Approve Name p1').click();
      const approve = sent('p1', 'approve');
      undo();
      http.expectNone(r => r.url === ENROLLMENT('p1'));
      approve.flush(row('p1'));
      answer(listRead(), ['p1']);
      countRead().flush({ id: 'crs_1' });
      undo();
      http.expectNone(r => r.url === ENROLLMENT('p1'));
    });

    it('a failed Undo says the request stays rejected and reads nothing', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1'], null, 'PENDING');
      const undo = rejectAndLand('p1', ['p1']);
      undo();
      http.expectOne(r => r.url === ENROLLMENT('p1') && r.method === 'PUT')
        .flush(null, { status: 0, statusText: 'Unknown Error' });
      fixture.detectChanges();
      expect(toasts().map(t => t.text)).toContain('Could not undo. The request stays rejected.');
      expect(toasts().find(t => t.text.startsWith('Could not undo'))!.variant).toBe('error');
      noApprove();
      // afterEach's verify: no re-read of the page or the count.
    });

    it('a reject answered after the screen closed still offers Undo, which still sends', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1'], null, 'PENDING');
      button('Reject Name p1').click();
      const req = sent('p1', 'reject');
      fixture.destroy();
      expect(req.cancelled).toBeFalse();
      req.flush(row('p1', 'REJECTED'));
      const toast = toasts().find(t => t.text === 'Request rejected')!;
      toast.action!.run();
      http.expectOne(r => r.url === ENROLLMENT('p1') && r.method === 'PUT').flush(row('p1', 'PENDING'));
      noApprove();
      // afterEach's verify: the closed screen reads nothing.
    });

    it('shows Approve on a rejected row, before its two icon buttons, and approving it sends approve', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['r1'], null, 'REJECTED');
      expect(button('Approve Name r1')).toBeTruthy();
      expect(button('Reject Name r1')).toBeUndefined();
      const labels = Array.from(el.querySelector('tbody tr .row-actions')!.querySelectorAll('button'))
        .map(b => b.getAttribute('aria-label'));
      expect(labels[0]).toBe('Approve Name r1');
      expect(labels[1]).toBe('Change role for Name r1');
      expect(labels[2]).toBe('Remove Name r1');
      button('Approve Name r1').click();
      sent('r1', 'approve').flush(row('r1'));
      answer(listRead(), ['r1']);
      countRead().flush({ id: 'crs_1' });
    });

    it('shows Approve and no Remove on an inactive row, and approving it sends approve', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['i1'], null, 'INACTIVE');
      const labels = Array.from(el.querySelector('tbody tr .row-actions')!.querySelectorAll('button'))
        .map(b => b.getAttribute('aria-label'));
      expect(labels).toEqual(['Approve Name i1', 'Change role for Name i1']);
      button('Approve Name i1').click();
      sent('i1', 'approve').flush(row('i1'));
      answer(listRead(), ['i1']);
      countRead().flush({ id: 'crs_1' });
    });

    it('the Remove dialog says the person stays in the list as Inactive, and the toast says Member removed', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['a']);
      button('Remove Name a').click();
      fixture.detectChanges();
      expect(el.textContent).toContain(
        'They lose access to the course and stay in the list as Inactive. '
        + 'They cannot come back by link or join code until you approve them.');
      button('Remove').click();
      http.expectOne(r => r.url.endsWith('/enrollments/a') && r.method === 'DELETE').flush(null);
      expect(toasts().some(t => t.text === 'Member removed')).toBeTrue();
      answer(listRead(), ['a'], null, 'INACTIVE');
      countRead().flush({ id: 'crs_1' });
      expect(button('Remove Name a')).toBeUndefined();
    });

    it('shows the server\'s sentence when approve or reject is refused', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['p1', 'p2'], null, 'PENDING');
      fixture.detectChanges();
      button('Approve Name p1').click();
      sent('p1', 'approve').flush(
        { errors: [{ reason: 'This request was withdrawn.' }] },
        { status: 409, statusText: 'Conflict' },
      );
      expect(toasts().map(t => t.text)).toContain('This request was withdrawn.');
      fixture.detectChanges();
      button('Reject Name p2').click();
      sent('p2', 'reject').flush(null, { status: 0, statusText: 'Unknown Error' });
      expect(toasts().map(t => t.text)).toContain('Failed to reject enrollment');
    });

    it('marks a rejected row\'s Approve as busy while it is sent', async () => {
      await setup();
      countRead().flush({ id: 'crs_1' });
      answer(listRead(), ['r1'], null, 'REJECTED');
      button('Approve Name r1').click();
      fixture.detectChanges();
      expect(button('Approve Name r1').disabled).toBeTrue();
      expect(button('Approve Name r1').getAttribute('aria-busy')).toBe('true');
      sent('r1', 'approve').flush(row('r1'));
      answer(listRead(), ['r1']);
      countRead().flush({ id: 'crs_1' });
    });
  });
});
