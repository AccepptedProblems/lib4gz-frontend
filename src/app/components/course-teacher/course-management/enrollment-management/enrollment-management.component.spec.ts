import { TestBed, fakeAsync, tick, flush } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ComponentFixture } from '@angular/core/testing';
import { EnrollmentManagementComponent } from './enrollment-management.component';
import { environment } from '../../../../../environments/environment';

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
    return Array.from(el.querySelectorAll('tbody tr td:nth-child(2)')).map(td => td.textContent!.trim());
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
    expect(el.textContent).not.toContain('No students enrolled yet');

    button('Retry').click();
    fixture.detectChanges();
    const again = listRead();
    expect(el.textContent).withContext('while the read is out').not.toContain('No students enrolled yet');
    answer(again, []);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('No students enrolled yet');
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
});
