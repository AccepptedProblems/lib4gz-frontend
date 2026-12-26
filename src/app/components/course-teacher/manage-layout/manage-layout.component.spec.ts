import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ReviewService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { ManageLayoutComponent } from './manage-layout.component';

@Component({ template: '' })
class StubComponent {}

describe('ManageLayoutComponent sidebar', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'course/:id/manage',
            component: ManageLayoutComponent,
            children: [
              { path: 'material', component: StubComponent },
              { path: 'submissions', component: StubComponent },
              { path: 'submissions/lesson/:lessonId', component: StubComponent },
              { path: 'game-questions', component: StubComponent },
              { path: 'fisher-quizzes', component: StubComponent },
              { path: 'fisher-quizzes/:quizId', component: StubComponent },
            ],
          },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  /** Opens `url` and answers the layout's course read; returns the labels of the sidebar rows, active one marked. */
  async function rows(url: string, pendingEnrollmentCount?: number): Promise<{ all: string[]; active: string[]; badge: string | null }> {
    const done = harness.navigateByUrl(url);
    await new Promise(r => setTimeout(r));
    const http = TestBed.inject(HttpTestingController);
    http.match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET').forEach(r => {
      expect(r.request.params.get('expand')).toBe('pendingCount');
      r.flush({ id: 'crs_1', title: 'Course', pendingEnrollmentCount });
    });
    http.expectNone(req => req.url.includes('/enrollments'));
    await done;
    harness.detectChanges();
    const items = Array.from<HTMLElement>(harness.routeNativeElement!.closest('body')!.querySelectorAll('.nav-item'));
    const enrollmentRow = items.find(i => i.querySelector('.nav-item__label')!.textContent!.trim() === 'Enrollment')!;
    return {
      badge: enrollmentRow.querySelector('.nav-item__badge')?.textContent?.trim() ?? null,
      all: items.map(i => i.querySelector('.nav-item__label')!.textContent!.trim()),
      active: items.filter(i => i.getAttribute('aria-current') === 'page').map(i => i.querySelector('.nav-item__label')!.textContent!.trim()),
    };
  }

  it('has a Fisher Quizzes row after Game Questions, active on the list', async () => {
    const r = await rows('/course/crs_1/manage/fisher-quizzes');
    expect(r.all).toEqual(['Course Material', 'Submissions', 'Enrollment', 'Game Questions', 'Fisher Quizzes']);
    expect(r.active).toEqual(['Fisher Quizzes']);
  });

  it('keeps it active on one quiz', async () => {
    const r = await rows('/course/crs_1/manage/fisher-quizzes/fqz_1');
    expect(r.active).toEqual(['Fisher Quizzes']);
  });

  it('leaves Game Questions and Course Material as the only active row on their own pages', async () => {
    expect((await rows('/course/crs_1/manage/game-questions')).active).toEqual(['Game Questions']);
    expect((await rows('/course/crs_1/manage/material')).active).toEqual(['Course Material']);
  });

  it('asks for the course with the pending count, and shows its number on the Enrollment row', async () => {
    const r = await rows('/course/crs_1/manage/material', 4);
    expect(r.badge).toBe('4');
  });

  it('shows no badge at zero or when the number is unknown', async () => {
    expect((await rows('/course/crs_1/manage/material', 0)).badge).toBeNull();
    expect((await rows('/course/crs_1/manage/game-questions')).badge).toBeNull();
  });

  it('keeps the badge when a course edit saves', async () => {
    const http = TestBed.inject(HttpTestingController);
    const done = harness.navigateByUrl('/course/crs_1/manage/material', ManageLayoutComponent);
    await new Promise(r => setTimeout(r));
    http.match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET')
      .forEach(r => r.flush({ id: 'crs_1', title: 'Course', pendingEnrollmentCount: 3 }));
    const layout = await done;
    layout.startEditCourse();
    layout.editCourseTitle.set('Renamed');
    layout.saveEditCourse();
    // the update's answer carries no pendingEnrollmentCount
    http.expectOne(req => req.url.endsWith('/courses/crs_1') && req.method === 'PATCH')
      .flush({ id: 'crs_1', title: 'Renamed' });
    harness.detectChanges();
    const items = Array.from<HTMLElement>(harness.routeNativeElement!.closest('body')!.querySelectorAll('.nav-item'));
    const row = items.find(i => i.querySelector('.nav-item__label')!.textContent!.trim() === 'Enrollment')!;
    expect(layout.course()!.title).toBe('Renamed');
    expect(row.querySelector('.nav-item__badge')?.textContent?.trim()).toBe('3');
  });

  it('shows the join code under the title and copies it on a click', async () => {
    const done = harness.navigateByUrl('/course/crs_1/manage/material');
    await new Promise(r => setTimeout(r));
    TestBed.inject(HttpTestingController).match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET')
      .forEach(r => r.flush({ id: 'crs_1', title: 'Course', code: 'ABC123' }));
    await done;
    harness.detectChanges();
    const body = harness.routeNativeElement!.closest('body')!;
    expect(body.querySelector('.join-code')!.textContent).toContain('ABC123');
    const write = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    // defineProperty, not spyOnProperty: another spec may leave its own data property on navigator
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    try {
      body.querySelector<HTMLButtonElement>('button[aria-label="Copy join code"]')!.click();
      expect(write).toHaveBeenCalledOnceWith('ABC123');
    } finally {
      delete (navigator as unknown as Record<string, unknown>)['clipboard'];
    }
  });

  describe('Copy invite link', () => {
    let body: HTMLElement;
    let http: HttpTestingController;
    let toasts: ToastService;
    const clipboardBefore = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const itemBefore = (window as unknown as { ClipboardItem?: unknown }).ClipboardItem;

    beforeEach(async () => {
      http = TestBed.inject(HttpTestingController);
      toasts = TestBed.inject(ToastService);
      const done = harness.navigateByUrl('/course/crs_1/manage/material');
      await new Promise(r => setTimeout(r));
      http.match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET')
        .forEach(r => r.flush({ id: 'crs_1', title: 'Course' }));
      await done;
      harness.detectChanges();
      body = harness.routeNativeElement!.closest('body')!;
    });

    afterEach(() => {
      if (clipboardBefore) Object.defineProperty(navigator, 'clipboard', clipboardBefore);
      else delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = itemBefore;
    });

    function button(): HTMLButtonElement {
      return Array.from(body.querySelectorAll<HTMLButtonElement>('.invite-link button'))[0];
    }

    function stubClipboard(withItem: boolean) {
      const writeText = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
      const write = jasmine.createSpy('write').and.callFake(async (items: { text: Promise<Blob> }[]) => {
        written = await (await (items[0] as unknown as { data: Promise<Blob> }).data).text();
      });
      let written = '';
      Object.defineProperty(navigator, 'clipboard', { value: { writeText, write }, configurable: true });
      (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = withItem
        ? class { constructor(public items: Record<string, Promise<Blob>>) { (this as unknown as { data: Promise<Blob> }).data = items['text/plain']; } }
        : undefined;
      return { writeText, write, written: () => written };
    }

    it('shows the button even without a join code', () => {
      expect(button().textContent).toContain('Copy invite link');
    });

    it('asks for the link with the course id, copies the full address and toasts', async () => {
      const cb = stubClipboard(true);
      const success = spyOn(toasts, 'success');
      button().click();
      expect(cb.write).toHaveBeenCalledTimes(1);
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link') && r.method === 'POST').flush({ token: 'tok_1' });
      await new Promise(r => setTimeout(r, 20));
      expect(cb.written()).toBe(`${location.origin}/invite/tok_1`);
      expect(success).toHaveBeenCalledWith('Invite link copied');
    });

    it('falls back to writeText after the call when ClipboardItem is missing', async () => {
      const cb = stubClipboard(false);
      const success = spyOn(toasts, 'success');
      button().click();
      expect(cb.writeText).not.toHaveBeenCalled();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link')).flush({ token: 'tok_2' });
      await new Promise(r => setTimeout(r, 20));
      expect(cb.writeText).toHaveBeenCalledOnceWith(`${location.origin}/invite/tok_2`);
      expect(success).toHaveBeenCalledWith('Invite link copied');
    });

    it('waits while the call is in flight', async () => {
      stubClipboard(false);
      button().click();
      harness.detectChanges();
      expect(button().disabled).toBeTrue();
      button().click();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link')).flush({ token: 'tok_3' });
      await new Promise(r => setTimeout(r, 20));
      http.expectNone(r => r.url.endsWith('/invite-link'));
    });

    it('toasts the server text when the call is refused', async () => {
      stubClipboard(true);
      const error = spyOn(toasts, 'error');
      button().click();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link'))
        .flush({ errors: [{ reason: 'Only teachers can copy the invite link.' }] }, { status: 403, statusText: 'x' });
      await new Promise(r => setTimeout(r, 20));
      expect(error).toHaveBeenCalledWith('Only teachers can copy the invite link.');
    });

    it('is pressable again after a success and after a failure', async () => {
      stubClipboard(false);
      button().click();
      harness.detectChanges();
      expect(button().disabled).toBeTrue();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link')).flush({ token: 'tok_5' });
      await new Promise(r => setTimeout(r, 20));
      harness.detectChanges();
      expect(button().disabled).toBeFalse();

      button().click();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link'))
        .flush({ errors: [{ reason: 'x' }] }, { status: 500, statusText: 'x' });
      await new Promise(r => setTimeout(r, 20));
      harness.detectChanges();
      expect(button().disabled).toBeFalse();
    });

    it('falls back to writeText and stays usable when ClipboardItem or write throws at once', async () => {
      const cb = stubClipboard(true);
      cb.write.and.throwError('sync');
      const success = spyOn(toasts, 'success');
      button().click();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link')).flush({ token: 'tok_6' });
      await new Promise(r => setTimeout(r, 20));
      harness.detectChanges();
      expect(cb.writeText).toHaveBeenCalledOnceWith(`${location.origin}/invite/tok_6`);
      expect(success).toHaveBeenCalledWith('Invite link copied');
      expect(button().disabled).toBeFalse();
    });

    it('toasts the clipboard sentence when the clipboard is blocked', async () => {
      stubClipboard(false);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true,
      });
      const error = spyOn(toasts, 'error');
      button().click();
      http.expectOne(r => r.url.endsWith('/courses/crs_1/invite-link')).flush({ token: 'tok_4' });
      await new Promise(r => setTimeout(r, 20));
      expect(error).toHaveBeenCalledWith('Could not copy. Your browser blocked clipboard access.');
    });
  });

  describe('Submissions row', () => {
    /** Answers every read of the lessons still out; returns how many there were. */
    function answerLessons(toReview: number | 'fail'): number {
      const reads = TestBed.inject(HttpTestingController)
        .match(req => req.url.endsWith('/courses/crs_1/review/lessons'))
        .filter(r => !r.cancelled);
      reads.forEach(r => toReview === 'fail'
        ? r.flush({ errors: [{ reason: 'x' }] }, { status: 500, statusText: 'x' })
        : r.flush({ toReview, lessons: [] }));
      harness.detectChanges();
      return reads.length;
    }

    function badge(): string | null {
      const items = Array.from<HTMLElement>(harness.routeNativeElement!.closest('body')!.querySelectorAll('.nav-item'));
      const row = items.find(i => i.querySelector('.nav-item__label')!.textContent!.trim() === 'Submissions')!;
      return row.querySelector('.nav-item__badge')?.textContent?.trim() ?? null;
    }

    it('comes after Course Material and shows the number to review, read when the layout starts', async () => {
      const r = await rows('/course/crs_1/manage/material');
      expect(r.all.slice(0, 2)).toEqual(['Course Material', 'Submissions']);
      expect(answerLessons(5)).toBe(1);
      expect(badge()).toBe('5');
    });

    it('shows no number at zero', async () => {
      await rows('/course/crs_1/manage/material');
      answerLessons(0);
      expect(badge()).toBeNull();
    });

    it('shows no number and no error when the read fails', async () => {
      const error = spyOn(TestBed.inject(ToastService), 'error');
      await rows('/course/crs_1/manage/material');
      answerLessons('fail');
      expect(badge()).toBeNull();
      expect(harness.routeNativeElement!.closest('body')!.querySelector('.error-container')).toBeNull();
      expect(error).not.toHaveBeenCalled();
    });

    it('is the active row and reads again on each arrival at a submissions address, not elsewhere', async () => {
      const r = await rows('/course/crs_1/manage/material');
      answerLessons(5);
      expect(r.active).toEqual(['Course Material']);

      await harness.navigateByUrl('/course/crs_1/manage/submissions');
      expect(answerLessons(4)).toBe(1);
      expect(badge()).toBe('4');
      const active = harness.routeNativeElement!.closest('body')!.querySelector('.nav-item[aria-current="page"] .nav-item__label');
      expect(active!.textContent!.trim()).toBe('Submissions');

      await harness.navigateByUrl('/course/crs_1/manage/submissions/lesson/les_1');
      expect(answerLessons('fail')).toBe(1);
      expect(badge()).toBeNull();

      await harness.navigateByUrl('/course/crs_1/manage/material');
      expect(answerLessons(9)).toBe(0);
    });

    it('asks once when the layout starts at a submissions address', async () => {
      await rows('/course/crs_1/manage/submissions');
      expect(answerLessons(2)).toBe(1);
      expect(badge()).toBe('2');
    });

    /** The open read of one course's lessons. */
    function lessonsRead(courseId: string): TestRequest {
      return TestBed.inject(HttpTestingController).expectOne(req => req.url.endsWith(`/courses/${courseId}/review/lessons`));
    }

    it('drops the number at once on another course, and only that course answers', async () => {
      await rows('/course/crs_1/manage/material');
      answerLessons(5);
      await harness.navigateByUrl('/course/crs_1/manage/submissions');
      const old = lessonsRead('crs_1');

      await harness.navigateByUrl('/course/crs_2/manage/material');
      expect(old.cancelled).toBeTrue();
      const http = TestBed.inject(HttpTestingController);
      http.expectOne(req => req.url.endsWith('/courses/crs_2')).flush({ id: 'crs_2', title: 'Other' });
      harness.detectChanges();
      expect(badge()).toBeNull();
      lessonsRead('crs_2').flush({ toReview: 2, lessons: [] });
      harness.detectChanges();
      expect(badge()).toBe('2');
    });

    it('is read again when a lesson is marked as reviewed', async () => {
      await rows('/course/crs_1/manage/material');
      answerLessons(5);
      TestBed.inject(ReviewService).allReviewed.next();
      lessonsRead('crs_1').flush({ toReview: 2, lessons: [] });
      harness.detectChanges();
      expect(badge()).toBe('2');
    });

    it('is not overwritten by an older read that answers late', async () => {
      await rows('/course/crs_1/manage/material');
      const first = lessonsRead('crs_1');
      await harness.navigateByUrl('/course/crs_1/manage/submissions');
      lessonsRead('crs_1').flush({ toReview: 1, lessons: [] });
      // cancelled, so it can no longer answer
      expect(first.cancelled).toBeTrue();
      harness.detectChanges();
      expect(badge()).toBe('1');
    });
  });

  async function failCourse(status: number): Promise<HTMLElement> {
    const done = harness.navigateByUrl('/course/crs_1/manage/material');
    await new Promise(r => setTimeout(r));
    TestBed.inject(HttpTestingController).match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET')
      .forEach(r => r.flush({ errors: [{ reason: 'Course not found with id: crs_1' }] }, { status, statusText: 'x' }));
    await done;
    harness.detectChanges();
    return harness.routeNativeElement!.closest('body')!.querySelector('.error-container') as HTMLElement;
  }

  it('says the course is not there and offers the dashboard, no Retry, on a 404', async () => {
    const box = await failCourse(404);
    expect(box.textContent).toContain('This course does not exist, or you do not have access to it.');
    expect(box.textContent).toContain('Back to dashboard');
    expect(box.textContent).not.toContain('Retry');
  });

  it('keeps its text and Retry on a 500', async () => {
    const box = await failCourse(500);
    expect(box.textContent).toContain('Failed to load course data. Please try again.');
    expect(box.textContent).toContain('Retry');
    expect(box.textContent).not.toContain('Back to dashboard');
  });
});
