import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SubmissionsLessonComponent } from './submissions-lesson.component';
import { ReviewLessonsResponse, ReviewStudentRow } from '../../../shared/models';
import { ToastService } from '../../../shared/components';
import { environment } from '../../../../environments/environment';

const LESSONS = `${environment.apiUrl}/v1/courses/crs_1/review/lessons`;
const STUDENTS = `${environment.apiUrl}/v1/lessons/les_1/review/students`;
const QUESTIONS = `${environment.apiUrl}/v1/lessons/les_1/review/questions`;
const PAGE = '/course/crs_1/manage/submissions/lesson/les_1';

function row(id: string, change: Partial<ReviewStudentRow> = {}): ReviewStudentRow {
  return {
    user: { id: 'usr_' + id, name: 'Name ' + id, email: id + '@x.test', avatarUrl: null },
    exercisesHandedIn: 2, exerciseCount: 3, toMark: 0, right: 0, wrong: 0, comments: 0, ...change,
  };
}

const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('SubmissionsLessonComponent', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'course/:id/manage/submissions/lesson/:lessonId', component: SubmissionsLessonComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(url = PAGE): Promise<void> {
    await harness.navigateByUrl(url);
    el = harness.routeNativeElement!;
  }
  function read(list: 'toReview' | 'reviewed'): TestRequest {
    return http.expectOne(r => r.url === STUDENTS && r.params.get('list') === list);
  }
  function lessons(notHandedIn = 0, toReview = 1): void {
    const lesson: ReviewLessonsResponse['lessons'][number] =
      { lessonId: 'les_1', lessonTitle: 'Fractions', moduleTitle: 'Unit 1', handedIn: 3, toReview, notHandedIn };
    http.expectOne(LESSONS).flush({ toReview, lessons: [lesson] });
  }
  function load(
    toReview: ReviewStudentRow[], reviewed: ReviewStudentRow[], notHandedIn = 0,
    next: string | null = null, nextReviewed: string | null = null,
  ): void {
    lessons(notHandedIn);
    read('toReview').flush({ items: toReview, nextCursor: next });
    read('reviewed').flush({ items: reviewed, nextCursor: nextReviewed });
    harness.detectChanges();
  }
  const sections = () => Array.from(el.querySelectorAll<HTMLElement>('.student-list'));
  const titles = () => sections().map(s => text(s.querySelector('h3')));
  const rows = (list: string) => Array.from(el.querySelectorAll<HTMLAnchorElement>(`[data-list="${list}"] .student-row`));
  const button = (label: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(b => text(b) === label)!;
  const click = (label: string) => {
    button(label).click();
    harness.detectChanges();
  };

  it('shows the way back, the title and both lists, 20 asked of each', async () => {
    await open();
    lessons();
    const first = read('toReview');
    expect(first.request.params.get('limit')).toBe('20');
    expect(first.request.params.has('cursor')).toBeFalse();
    first.flush({ items: [row('a', { toMark: 3, comments: 1 })], nextCursor: null });
    read('reviewed').flush({
      items: [row('b', { right: 5, wrong: 1 }), row('c', { exercisesHandedIn: 1, exerciseCount: 1, comments: 2 })],
      nextCursor: null,
    });
    harness.detectChanges();

    expect(text(el.querySelector('h2'))).toBe('Fractions');
    const back = el.querySelector('.lesson-review__back')!;
    expect(back.getAttribute('href')).toBe('/course/crs_1/manage/submissions');
    expect(text(back)).toBe('arrow_back Submissions');
    // the lesson's name is drawn once, as the title
    expect(text(el).split('Fractions').length - 1).toBe(1);
    expect(titles()).toEqual(['To review', 'Reviewed']);
    expect(text(rows('toReview')[0])).toContain('Name a 2 of 3 exercises handed in 3 to mark 1 comment');
    expect(text(rows('reviewed')[0])).toContain('5 right, 1 wrong 0 comments');
    expect(text(rows('reviewed')[1])).toContain('1 of 1 exercise handed in No marks 2 comments');
    expect(rows('toReview')[0].getAttribute('href')).toBe(`${PAGE}/student/usr_a`);
    expect(el.querySelector('.pager')).toBeNull();
    expect(el.textContent).not.toContain('handed in yet');
    expect(el.textContent).not.toContain('not handed in');
  });

  it('says how many have not handed in', async () => {
    await open();
    load([row('a')], [], 5);
    expect(el.textContent).toContain('5 students have not handed in');
  });

  it('words one student in the singular', async () => {
    await open();
    load([row('a')], [], 1);
    expect(el.textContent).toContain('1 student has not handed in');
  });

  it('does not draw a list with nobody', async () => {
    await open();
    load([], [row('b')]);
    expect(titles()).toEqual(['Reviewed']);
  });

  it('keeps the tab in the view parameter, and By student is the default', async () => {
    await open();
    load([row('a')], []);
    const router = TestBed.inject(Router);
    const tab = (label: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(b => text(b) === label)!;
    expect(tab('By student').getAttribute('aria-selected')).toBe('true');

    tab('By question').click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe(`${PAGE}?view=questions`);
    expect(tab('By question').getAttribute('aria-selected')).toBe('true');
    expect(sections().length).toBe(0);
    http.expectOne(QUESTIONS).flush({ exercises: [] });

    tab('By student').click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe(PAGE);
    load([row('a')], []);
    expect(titles()).toEqual(['To review']);
  });

  it('opens on By question from the address', async () => {
    await open(`${PAGE}?view=questions`);
    await harness.fixture.whenStable();
    harness.detectChanges();
    lessons();
    http.expectOne(QUESTIONS).flush({ exercises: [] });
    harness.detectChanges();
    expect(el.querySelector('app-submissions-questions')).not.toBeNull();
    expect(text(el.querySelector('h2'))).toBe('Fractions');
    expect(sections().length).toBe(0);
  });

  it('shows By student for a view it does not know', async () => {
    await open(`${PAGE}?view=question`);
    load([row('a')], []);
    expect(titles()).toEqual(['To review']);
  });

  it('pages each list on its own, Previous with the remembered cursor', async () => {
    await open();
    load([row('a')], [row('r')], 0, 'c2');
    expect(el.querySelectorAll('.pager').length).toBe(1);
    expect(button('Previous').disabled).toBeTrue();

    click('Next');
    const second = read('toReview');
    expect(second.request.params.get('cursor')).toBe('c2');
    second.flush({ items: [row('b')], nextCursor: null });
    harness.detectChanges();
    expect(text(rows('toReview')[0])).toContain('Name b');
    expect(text(rows('reviewed')[0])).toContain('Name r');
    expect(el.querySelector('.pager')!.textContent).toContain('Page 2');
    expect(button('Next').disabled).toBeTrue();

    click('Previous');
    const first = read('toReview');
    expect(first.request.params.has('cursor')).toBeFalse();
    first.flush({ items: [row('a')], nextCursor: 'c2' });
    harness.detectChanges();
    expect(el.querySelector('.pager')!.textContent).toContain('Page 1');
  });

  it('pages Reviewed with its own list and cursors, leaving To review alone', async () => {
    await open();
    load([row('a')], [row('r')], 0, 'c2', 'r2');
    const pager = () => el.querySelector<HTMLElement>('[data-list="reviewed"] .pager')!;
    const press = (label: string) => {
      Array.from(pager().querySelectorAll('button')).find(b => text(b) === label)!.click();
      harness.detectChanges();
    };

    press('Next');
    const second = read('reviewed');
    expect(second.request.params.get('cursor')).toBe('r2');
    second.flush({ items: [row('s')], nextCursor: null });
    harness.detectChanges();
    expect(text(rows('reviewed')[0])).toContain('Name s');
    expect(text(pager())).toContain('Page 2');
    expect(text(rows('toReview')[0])).toContain('Name a');
    expect(text(el.querySelector('[data-list="toReview"] .pager'))).toContain('Page 1');

    press('Previous');
    const first = read('reviewed');
    expect(first.request.params.has('cursor')).toBeFalse();
    first.flush({ items: [row('r')], nextCursor: 'r2' });
    harness.detectChanges();
    expect(text(rows('reviewed')[0])).toContain('Name r');
    expect(text(pager())).toContain('Page 1');
  });

  it('keeps the page and its way on when Previous fails', async () => {
    const error = spyOn(TestBed.inject(ToastService), 'error');
    await open();
    load([row('a')], [], 0, 'c2');
    click('Next');
    read('toReview').flush({ items: [row('b')], nextCursor: 'c3' });
    harness.detectChanges();

    click('Previous');
    read('toReview').flush(null, { status: 500, statusText: 'x' });
    harness.detectChanges();
    expect(error).toHaveBeenCalledWith('Could not load that page. Please try again.');
    expect(text(rows('toReview')[0])).toContain('Name b');
    expect(el.querySelector('.pager')!.textContent).toContain('Page 2');

    expect(button('Next').disabled).toBeFalse();
    click('Next');
    const third = read('toReview');
    expect(third.request.params.get('cursor')).toBe('c3');
    third.flush({ items: [row('c')], nextCursor: null });
  });

  it('cancels a page still being read when the lesson changes', async () => {
    await open();
    load([row('a')], [], 0, 'c2');
    click('Next');
    const page = read('toReview');
    await open('/course/crs_1/manage/submissions/lesson/les_2');
    expect(page.cancelled).toBeTrue();
    http.expectOne(LESSONS).flush({ toReview: 0, lessons: [] });
    http.match(r => r.url.includes('/les_2/')).forEach(r => r.flush({ items: [], nextCursor: null }));
  });

  it('keeps the page and toasts when Next fails', async () => {
    const error = spyOn(TestBed.inject(ToastService), 'error');
    await open();
    load([row('a')], [], 0, 'c2');
    click('Next');
    read('toReview').flush({ errors: [{ reason: 'Busy.' }] }, { status: 503, statusText: 'x' });
    harness.detectChanges();
    expect(error).toHaveBeenCalledWith('Busy.');
    expect(text(rows('toReview')[0])).toContain('Name a');
    expect(el.querySelector('.pager')!.textContent).toContain('Page 1');
    expect(button('Next').disabled).toBeFalse();
  });

  it('steps back from a page that has emptied', async () => {
    await open();
    load([row('a')], [], 0, 'c2');
    click('Next');
    read('toReview').flush({ items: [], nextCursor: null });
    read('toReview').flush({ items: [row('a')], nextCursor: null });
    harness.detectChanges();
    expect(text(rows('toReview')[0])).toContain('Name a');
    expect(el.querySelector('.pager')).toBeNull();
  });

  describe('Mark all as reviewed', () => {
    const MARK_ALL = `${environment.apiUrl}/v1/lessons/les_1/review/mark-all-reviewed`;
    const LABEL = 'Mark all as reviewed';
    const dialog = () => el.parentElement!.querySelector<HTMLElement>('[role="dialog"]');
    const inDialog = (label: string) => {
      Array.from(dialog()!.querySelectorAll('button')).find(b => text(b) === label)!.click();
      harness.detectChanges();
    };
    async function ask(count: number): Promise<void> {
      await open();
      load([row('a', { toMark: 2 })], [row('b')]);
      click(LABEL);
      lessons(0, count);
      harness.detectChanges();
    }

    it('stands on To review only, and goes with it', async () => {
      await open();
      load([row('a')], [row('b')]);
      expect(sections().map(s => text(s).includes(LABEL))).toEqual([true, false]);
      await open('/course/crs_1/manage/submissions/lesson/les_2');
      http.expectOne(LESSONS).flush({ toReview: 0, lessons: [] });
      http.match(r => r.url.includes('/les_2/')).forEach(r =>
        r.flush({ items: r.request.params.get('list') === 'reviewed' ? [row('b')] : [], nextCursor: null }));
      harness.detectChanges();
      expect(titles()).toEqual(['Reviewed']);
      expect(button(LABEL)).toBeUndefined();
    });

    it('asks first with the number of now, moves nobody on Cancel, and reads the lists again after', async () => {
      const success = spyOn(TestBed.inject(ToastService), 'success');
      await ask(12);
      expect(text(dialog()!.querySelector('h3'))).toBe('Mark 12 students as reviewed?');
      inDialog('Cancel');
      expect(dialog()).toBeNull();
      http.expectNone(MARK_ALL);

      click(LABEL);
      lessons(0, 1);
      harness.detectChanges();
      expect(text(dialog()!.querySelector('h3'))).toBe('Mark 1 student as reviewed?');
      inDialog(LABEL);
      http.expectOne(MARK_ALL).flush({ students: 1 });
      harness.detectChanges();
      expect(success).toHaveBeenCalledWith('1 student marked as reviewed');
      expect(dialog()).toBeNull();
      load([], [row('a'), row('b')]);
      expect(titles()).toEqual(['Reviewed']);
    });

    it('stays open while saving and after a failure, which it says', async () => {
      const error = spyOn(TestBed.inject(ToastService), 'error');
      await ask(2);
      inDialog(LABEL);
      inDialog('Cancel');
      expect(dialog()).not.toBeNull();
      http.expectOne(MARK_ALL).flush({ errors: [{ reason: 'Busy.' }] }, { status: 503, statusText: 'x' });
      harness.detectChanges();
      expect(error).toHaveBeenCalledWith('Busy.');
      inDialog(LABEL);
      http.expectOne(MARK_ALL).flush({ students: 2 });
      load([], [row('a')]);
    });

    it('asks nothing when nobody waits any more', async () => {
      await ask(0);
      expect(dialog()).toBeNull();
      load([], [row('a')]);
      expect(titles()).toEqual(['Reviewed']);
    });

    it('says when the number could not be read', async () => {
      const error = spyOn(TestBed.inject(ToastService), 'error');
      await open();
      load([row('a')], []);
      click(LABEL);
      http.expectOne(LESSONS).flush(null, { status: 500, statusText: 'x' });
      harness.detectChanges();
      expect(error).toHaveBeenCalledWith('Could not count the students to review. Please try again.');
      expect(dialog()).toBeNull();
      expect(button(LABEL).disabled).toBeFalse();
    });
  });

  it('shows the server sentence with Retry after a failed first load', async () => {
    await open();
    lessons();
    const other = read('reviewed');
    read('toReview').flush({ errors: [{ reason: 'Only teachers can review.' }] }, { status: 403, statusText: 'x' });
    expect(other.cancelled).toBeTrue();
    harness.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toBe('Only teachers can review.');
    click('Retry');
    load([row('a')], []);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(titles()).toEqual(['To review']);
  });
});
