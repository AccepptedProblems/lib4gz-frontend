import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SubmissionsLessonComponent } from './submissions-lesson.component';
import { SubmissionsQuestionsComponent } from './submissions-questions.component';
import {
  ExerciseType, ReviewAnswerRow, ReviewQuestionsResponse, StudentAnswerResponse,
} from '../../../shared/models';
import { ToastService } from '../../../shared/components';
import { AnswerMarksService } from '../../course/review-answer/answer-marks.service';
import { environment } from '../../../../environments/environment';

const API = `${environment.apiUrl}/v1`;
const LESSONS = `${API}/courses/crs_1/review/lessons`;
const STUDENTS = `${API}/lessons/les_1/review/students`;
const QUESTIONS = `${API}/lessons/les_1/review/questions`;
const answersUrl = (questionId: string) => `${API}/questions/${questionId}/review/answers`;
const PAGE = '/course/crs_1/manage/submissions/lesson/les_1';

function answer(id: string, change: Partial<StudentAnswerResponse> = {}): StudentAnswerResponse {
  return {
    id: 'ans_' + id, questionId: 'q_1', questionContent: '', answer: 'Answer ' + id, teacherComment: null,
    mark: null, markSource: null, answeredAt: 10, createdAt: 10, updatedAt: 10, ...change,
  };
}

function row(id: string, change: Partial<StudentAnswerResponse> = {}): ReviewAnswerRow {
  return {
    user: { id: 'usr_' + id, name: 'Name ' + id, email: id + '@x.test', avatarUrl: null },
    submissionId: 'sub_' + id, answer: answer(id, change), attachments: [],
  };
}

function question(id: string, orderIndex: number, content: string, meta: Record<string, unknown> = {}) {
  return { id, exerciseId: 'ex', content, orderIndex, meta, visibility: 'VISIBLE', createdAt: 1, updatedAt: 1 } as never;
}

/** Two exercises, sent out of order: two multiple choice questions, then one text question. */
function lesson(change: { toMark?: number; comments?: number } = {}): ReviewQuestionsResponse {
  const options = [{ text: 'Anna', isCorrect: false }, { text: 'Ben', isCorrect: true }, { text: 'Cara', isCorrect: false }];
  return {
    exercises: [
      {
        id: 'ex_b', title: 'Writing', type: ExerciseType.TEXT_ANSWER, orderIndex: 1,
        questions: [{ question: question('q_3', 0, 'Describe the village.'), answers: 0, toMark: 0, comments: 0, tally: null }],
      },
      {
        id: 'ex_a', title: 'Reading', type: ExerciseType.MULTIPLE_CHOICE, orderIndex: 0,
        questions: [
          { question: question('q_2', 1, 'Where is it?', { options }), answers: 1, toMark: 1, comments: 2, tally: [] },
          {
            question: question('q_1', 0, 'Who is it?\nName them.', { options }), answers: 4,
            toMark: change.toMark ?? 3, comments: change.comments ?? 1,
            tally: [{ text: 'Anna', count: 1 }, { text: 'Ben', count: 3 }, { text: 'Cara', count: 0 }],
          },
        ],
      },
    ],
  };
}

const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
/** As it is laid out: Angular drops the spaces between elements. */
const shown = (node: HTMLElement) => node.innerText.replace(/\s+/g, ' ').trim();

function longLesson(): ReviewQuestionsResponse {
  return {
    exercises: [{
      id: 'ex_long', title: 'Use the square of opposition to find the answers to these problems. '.repeat(5),
      type: ExerciseType.TEXT_ANSWER, orderIndex: 0,
      questions: Array.from({ length: 30 }, (_, i) => ({
        question: question('q_' + (i + 1), i, 'Problem ' + (i + 1)), answers: 9, toMark: 9, comments: 0, tally: null,
      })),
    }],
  };
}

@Component({
  imports: [RouterOutlet],
  template: '<main class="page-scroll" style="height: calc(100vh - 64px); overflow-y: auto"><router-outlet /></main>',
})
class FrameComponent {}

describe('SubmissionsQuestionsComponent', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let el: HTMLElement;
  let frameWidth = '';
  let frameHeight = '';
  const frame = () => window.frameElement as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{
          path: '', component: FrameComponent,
          children: [{ path: 'course/:id/manage/submissions/lesson/:lessonId', component: SubmissionsLessonComponent }],
        }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    // Headless opens under the breakpoint: the desktop layout needs a wider test page.
    frameWidth = frame().style.width;
    frame().style.width = '1024px';
    frameHeight = frame().style.height;
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    frame().style.width = frameWidth;
    frame().style.height = frameHeight;
  });

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  const lessonsRead = () => http.expectOne(LESSONS).flush({
    toReview: 1,
    lessons: [{ lessonId: 'les_1', lessonTitle: 'Fractions', moduleTitle: 'Unit 1', handedIn: 3, toReview: 1, notHandedIn: 0 }],
  });
  const read = (questionId = 'q_1'): TestRequest => http.expectOne(r => r.url === answersUrl(questionId));
  async function answers(rows: ReviewAnswerRow[], next: string | null = null, questionId = 'q_1'): Promise<void> {
    read(questionId).flush({ items: rows, nextCursor: next });
    await settle();
  }
  async function open(query = '?view=questions', response = lesson()): Promise<void> {
    await harness.navigateByUrl(PAGE + query);
    el = harness.routeNativeElement!;
    await settle();
    lessonsRead();
    http.expectOne(QUESTIONS).flush(response);
    await settle();
  }
  const items = () => Array.from(el.querySelectorAll<HTMLAnchorElement>('.item'));
  const cards = () => Array.from(el.querySelectorAll<HTMLElement>('.answer'));
  const names = () => cards().map(c => text(c.querySelector('.answer__name')));
  const button = (label: string, root: ParentNode = el) => Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find(b => text(b) === label || b.getAttribute('aria-label') === label)!;
  async function click(node: HTMLElement): Promise<void> {
    node.click();
    await settle();
  }
  const markCall = (id: string) => http.expectOne(`${API}/answers/ans_${id}/mark`);

  it('lists the questions under their exercise with their numbers, the first one chosen', async () => {
    await open();
    expect(window.innerWidth).toBeGreaterThan(768);
    expect(Array.from(el.querySelectorAll('.list__title')).map(text)).toEqual(['Reading', 'Writing']);
    expect(items().map(shown)).toEqual([
      '1. Who is it? Name them. 3 to mark 1 comment',
      '2. Where is it? 1 to mark 2 comments',
      'Describe the village. 0 to mark 0 comments',
    ]);
    expect(items()[0].getAttribute('aria-current')).toBe('true');
    expect(el.querySelector('.stepper')).toBeNull();
    const request = read();
    expect(request.request.params.get('limit')).toBe('20');
    expect(request.request.params.has('cursor')).toBeFalse();
    request.flush({ items: [row('a')], nextCursor: null });
    await settle();
    expect(el.querySelector('.chosen .card .text')!.textContent).toBe('1. Who is it?\nName them.');
    expect(names()).toEqual(['Name a']);
    expect(cards()[0].querySelector('.answer__open')!.getAttribute('href')).toBe(`${PAGE}/student/usr_a`);
    expect(button('Right', cards()[0])).toBeDefined();
    expect(button('Load more')).toBeUndefined();
  });

  it('draws no heading and no name over an open answer, and both over a text exercise with one question', async () => {
    const response = lesson();
    response.exercises.push({
      id: 'ex_c', title: 'Tell a story', type: ExerciseType.OPEN_ANSWER, orderIndex: 2,
      questions: [{ question: question('q_4', 0, 'Tell a story'), answers: 0, toMark: 0, comments: 0, tally: null }],
    });
    const headings = () => Array.from(el.querySelectorAll('.list__title')).map(text);
    const chosen = () => Array.from(el.querySelector('.chosen .card')!.children).map(text);
    await open('?view=questions&q=q_3', response);
    await answers([], null, 'q_3');
    expect(headings()).toEqual(['Reading', 'Writing']);
    expect(chosen()).toEqual(['Writing', 'Describe the village.']);

    await click(items()[3]);
    await answers([], null, 'q_4');
    expect(headings()).toEqual(['Reading', 'Writing']);
    expect(shown(items()[3])).toBe('Tell a story 0 to mark 0 comments');
    expect(chosen()).toEqual(['Tell a story']);
  });

  it('tallies the choices with a bar each and names the right one; no tally for other questions', async () => {
    await open();
    await answers([row('a')]);
    const lines = Array.from(el.querySelectorAll<HTMLElement>('.tally__line'));
    expect(lines.map(shown)).toEqual(['Anna 1', 'Ben Right answer 3', 'Cara 0']);
    expect(lines.map(l => l.querySelector<HTMLElement>('.tally__bar')!.style.width)).toEqual(['25%', '75%', '0%']);
    expect(lines.map(l => l.classList.contains('tally__line--right'))).toEqual([false, true, false]);

    await click(items()[2]);
    await answers([], null, 'q_3');
    expect(el.querySelector('.tally')).toBeNull();
    expect(el.textContent).toContain('No answers yet.');
  });

  it('takes the chosen question from q, and the first one for a q it does not have', async () => {
    await open('?view=questions&q=q_2');
    expect(items()[1].getAttribute('aria-current')).toBe('true');
    await answers([], null, 'q_2');

    await harness.navigateByUrl(`${PAGE}?view=questions&q=q_gone`);
    await settle();
    expect(items()[0].getAttribute('aria-current')).toBe('true');
    await answers([]);
  });

  it('loads 20 more with the cursor, keeps the button through a failed page and drops it at the end', async () => {
    const error = spyOn(TestBed.inject(ToastService), 'error');
    await open();
    await answers([row('a')], 'c2');

    await click(button('Load more'));
    read().flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(error).toHaveBeenCalledWith('Could not load that page. Please try again.');
    expect(names()).toEqual(['Name a']);

    await click(button('Load more'));
    const more = read();
    expect(more.request.params.get('cursor')).toBe('c2');
    expect(more.request.params.get('limit')).toBe('20');
    more.flush({ items: [row('b')], nextCursor: null });
    await settle();
    expect(names()).toEqual(['Name a', 'Name b']);
    expect(button('Load more')).toBeUndefined();
  });

  it('never counts an answer whose answeredAt is 0 as needing a mark', async () => {
    await open();
    await answers([row('a', { answeredAt: 0 })]);
    await click(button('Right', cards()[0]));
    markCall('a').flush(answer('a', { answeredAt: 0, mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 11 }));
    await settle();
    expect(button('Right', cards()[0]).getAttribute('aria-pressed')).toBe('true');
    expect(shown(items()[0])).toContain('3 to mark');
  });

  it('sends no second request for Load more pressed again while one is running', async () => {
    await open();
    await answers([row('a')], 'c2');
    const questions = harness.fixture.debugElement.query(By.directive(SubmissionsQuestionsComponent))
      .componentInstance as SubmissionsQuestionsComponent;
    questions.loadMore();
    questions.loadMore();
    await answers([row('b')]);
    expect(names()).toEqual(['Name a', 'Name b']);
  });

  it('shows one question at a time under the breakpoint, with arrows and no list', async () => {
    frame().style.width = '390px';
    await open();
    await answers([row('a')]);
    expect(window.innerWidth).toBeLessThan(768);
    expect(el.querySelector('.list')).toBeNull();
    expect(text(el.querySelector('.stepper__count'))).toBe('Question 1 of 3');
    expect(button('Previous question').disabled).toBeTrue();

    await click(button('Next question'));
    await answers([], null, 'q_2');
    expect(text(el.querySelector('.stepper__count'))).toBe('Question 2 of 3');
    expect(TestBed.inject(Router).url).toBe(`${PAGE}?view=questions&q=q_2`);

    await click(button('Next question'));
    await answers([], null, 'q_3');
    expect(button('Next question').disabled).toBeTrue();
    await click(button('Previous question'));
    await answers([], null, 'q_2');
  });

  it('changes the answer and the numbers in place after a mark and a comment, reading nothing again', async () => {
    await open();
    await answers([row('a')]);

    await click(button('Right', cards()[0]));
    markCall('a').flush(answer('a', { mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 11 }));
    await settle();
    expect(shown(items()[0])).toContain('2 to mark 1 comment');
    expect(button('Right', cards()[0]).getAttribute('aria-pressed')).toBe('true');

    await click(button('Add comment', cards()[0]));
    const box = cards()[0].querySelector('textarea')!;
    box.value = 'Good';
    box.dispatchEvent(new Event('input'));
    await settle();
    await click(button('Save', cards()[0]));
    http.expectOne(`${API}/answers/ans_a/comment`).flush({
      answers: [answer('a', { mark: 'RIGHT', markSource: 'TEACHER', teacherComment: 'Good', updatedAt: 12 })],
    });
    await settle();
    expect(shown(items()[0])).toContain('2 to mark 2 comments');
    expect(text(cards()[0])).toContain('Good');
  });

  it('counts a mark answered after its question was left, once', async () => {
    await open();
    await answers([row('a')]);
    await click(button('Right', cards()[0]));
    const mark = markCall('a');
    await click(items()[1]);
    await answers([], null, 'q_2');
    mark.flush(answer('a', { mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 11 }));
    await settle();
    expect(shown(items()[0])).toContain('2 to mark');

    await click(items()[0]);
    await answers([row('a', { mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 11 })]);
    expect(shown(items()[0])).toContain('2 to mark');
  });

  it('takes the newer copy the marks service holds on a first read and on a further page, counted once', async () => {
    const marks = TestBed.inject(AnswerMarksService);
    for (const id of ['a', 'b']) {
      marks.press(answer(id), 'RIGHT');
      markCall(id).flush(answer(id, { mark: 'RIGHT', markSource: 'TEACHER', updatedAt: 11 }));
    }
    await open();
    await answers([row('a')], 'c2');
    expect(shown(items()[0])).toContain('2 to mark');
    expect(button('Right', cards()[0]).getAttribute('aria-pressed')).toBe('true');

    await click(button('Load more'));
    await answers([row('b')]);
    expect(shown(items()[0])).toContain('1 to mark');

    await click(items()[1]);
    await answers([], null, 'q_2');
    await click(items()[0]);
    await answers([row('a')], 'c2');
    expect(shown(items()[0])).toContain('1 to mark');
  });

  it('reads the answers again from the first page on stale, keeping the newer copy of one', async () => {
    await open();
    await answers([row('a')], 'c2');
    await click(button('Load more'));
    await answers([row('b', { mark: 'RIGHT', updatedAt: 20 })]);

    await click(button('Right', cards()[0]));
    markCall('a').flush({ errors: [{ reason: 'This answer changed. Here is the latest.' }] }, { status: 409, statusText: 'x' });
    await settle();
    const again = read();
    expect(again.request.params.has('cursor')).toBeFalse();
    again.flush({ items: [row('a', { answer: 'Rewritten', answeredAt: 30, updatedAt: 30 }), row('b')], nextCursor: 'c2' });
    await settle();
    expect(text(cards()[0])).toContain('Rewritten');
    expect(button('Right', cards()[1]).getAttribute('aria-pressed')).toBe('true');
    expect(shown(items()[0])).toContain('3 to mark');
  });

  it('reads again once for a broken photo, and says so when the re-read fails', async () => {
    const error = spyOn(TestBed.inject(ToastService), 'error');
    await open();
    const photo = { id: 'att_1', url: 'data:image/gif;base64,broken' } as never;
    await answers([{ ...row('a'), attachments: [photo] }]);
    const fail = async () => {
      cards()[0].querySelector('img')!.dispatchEvent(new Event('error'));
      await settle();
    };

    await fail();
    read().flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(error).toHaveBeenCalledWith('The latest answer could not be loaded.');
    expect(names()).toEqual(['Name a']);

    await fail();
    http.expectNone(r => r.url === answersUrl('q_1'));
  });

  it('drops an answer and a further page for a question already left', async () => {
    await open();
    const first = read();
    await click(items()[1]);
    expect(first.cancelled).toBeTrue();
    await answers([row('z', { questionId: 'q_2' })], 'c2', 'q_2');

    await click(button('Load more'));
    const more = read('q_2');
    await click(items()[0]);
    expect(more.cancelled).toBeTrue();
    await answers([row('a')]);
    expect(names()).toEqual(['Name a']);
  });

  it('shows the server sentence with Retry for the questions and for the answers', async () => {
    await harness.navigateByUrl(`${PAGE}?view=questions`);
    el = harness.routeNativeElement!;
    await settle();
    lessonsRead();
    http.expectOne(QUESTIONS).flush({ errors: [{ reason: 'Only teachers can review.' }] }, { status: 403, statusText: 'x' });
    await settle();
    expect(text(el.querySelector('[role="alert"]'))).toBe('Only teachers can review.');

    await click(button('Retry'));
    http.expectOne(QUESTIONS).flush(lesson());
    await settle();
    read().flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(text(el.querySelector('[role="alert"]'))).toBe('Failed to load the answers. Please try again.');
    await click(button('Retry'));
    await answers([row('a')]);
    expect(names()).toEqual(['Name a']);
  });

  it('says so when the lesson has no questions', async () => {
    await open('?view=questions', { exercises: [] });
    expect(text(el.querySelector('lib-empty-state'))).toContain('This lesson has no questions.');
  });

  it('works when the lessons read fails, with no error of By student', async () => {
    await harness.navigateByUrl(`${PAGE}?view=questions`);
    el = harness.routeNativeElement!;
    await settle();
    http.expectNone(r => r.url === STUDENTS);
    http.expectOne(LESSONS).flush(null, { status: 500, statusText: 'x' });
    http.expectOne(QUESTIONS).flush(lesson());
    await settle();
    await answers([row('a')]);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(names()).toEqual(['Name a']);
  });

  it('drops q and reads both student lists on the switch back to By student', async () => {
    await open('?view=questions&q=q_2');
    await answers([], null, 'q_2');
    http.expectNone(r => r.url === STUDENTS);
    const tab = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(b => text(b) === 'By student')!;
    await click(tab);
    expect(TestBed.inject(Router).url).toBe(PAGE);
    expect(el.querySelector('app-submissions-questions')).toBeNull();
    lessonsRead();
    const lists = http.match(r => r.url === STUDENTS);
    expect(lists.map(r => r.request.params.get('list'))).toEqual(['toReview', 'reviewed']);
    lists.forEach(r => r.flush({ items: [], nextCursor: null }));
  });

  describe('in a long lesson', () => {
    const page = () => document.querySelector<HTMLElement>('.page-scroll')!;
    const many = (from = 'a') => Array.from({ length: 9 }, (_, i) => row(from + i, { answer: 'Line\n'.repeat(6) }));
    const box = (node: Element) => node.getBoundingClientRect();
    /** Inside the part of the scrolling area a person sees. */
    const onScreen = (node: Element, area: Element = page()) =>
      box(node).top >= box(area).top - 1 && box(node).bottom <= box(area).bottom + 1;
    const list = () => el.querySelector<HTMLElement>('.list')!;
    const sheet = () => el.querySelector<HTMLElement>('.side-sheet');
    const bar = () => el.querySelector<HTMLElement>('.stepper')!;
    const count = () => text(el.querySelector('.stepper__count'));
    const picker = () => el.querySelector<HTMLButtonElement>('.stepper__pick button')!;

    beforeEach(() => frame().style.height = '700px');

    async function scrollTo(top: number): Promise<void> {
      page().scrollTop = top;
      await settle();
      expect(page().scrollTop).toBe(top);
    }

    it('keeps the list on screen beside the answers, with a scroll of its own and short headings', async () => {
      await open('?view=questions', longLesson());
      await answers(many());
      expect(onScreen(list())).withContext('before a scroll').toBeTrue();
      const short = box(list()).height;
      await scrollTo(900);
      await new Promise(done => setTimeout(done, 100));
      expect(onScreen(list())).withContext('after a scroll').toBeTrue();
      expect(box(list()).height).toBeGreaterThan(short);
      expect(list().scrollHeight).toBeGreaterThan(list().clientHeight);
      const title = el.querySelector('.list__title')!;
      expect(box(title).height).toBeLessThanOrEqual(2 * parseFloat(getComputedStyle(title).lineHeight) + 1);
    });

    it('shows the answers from the top when a question is picked far down', async () => {
      await open('?view=questions', longLesson());
      await answers(many());
      await scrollTo(900);
      await click(items()[29]);
      const top = box(el.querySelector('.chosen .card')!).top;
      await answers(many('b'), null, 'q_30');
      const card = el.querySelector('.chosen .card')!;
      expect(box(card).top).withContext('no jump when the answers arrive').toBeCloseTo(top, 0);
      expect(onScreen(card)).toBeTrue();
      expect(box(card).top - box(page()).top).toBeLessThan(40);
      expect(onScreen(items()[29], list())).toBeTrue();
    });

    it('leaves the page where it is on a mark and on Load more', async () => {
      await open('?view=questions', longLesson());
      await answers(many(), 'next');
      await scrollTo(900);
      await click(button('Right', cards()[4]));
      markCall('a4').flush(answer('a4', { mark: 'RIGHT', updatedAt: 20 }));
      await settle();
      expect(page().scrollTop).toBe(900);
      await click(button('Load more'));
      await answers(many('b'));
      expect(cards().length).toBe(18);
      expect(page().scrollTop).toBe(900);
    });

    it('opens on the last question with its row in view and the page at its top', async () => {
      await open('?view=questions&q=q_30', longLesson());
      await answers(many(), null, 'q_30');
      expect(onScreen(items()[29], list())).toBeTrue();
      expect(onScreen(items()[29])).toBeTrue();
      expect(page().scrollTop).toBe(0);
    });

    describe('on a phone', () => {
      beforeEach(() => frame().style.width = '390px');

      it('picks any question in two presses from the bar, which stays on screen', async () => {
        await open('?view=questions', longLesson());
        await answers(many());
        await scrollTo(900);
        expect(onScreen(bar())).toBeTrue();
        expect(sheet()).toBeNull();

        await click(picker());
        expect(items().length).toBe(30);
        await click(items()[29]);
        expect(sheet()).toBeNull();
        expect(count()).toBe('Question 30 of 30');
        expect(TestBed.inject(Router).url).toBe(`${PAGE}?view=questions&q=q_30`);
        await answers(many('b'), null, 'q_30');
        expect(onScreen(bar())).toBeTrue();
        expect(box(el.querySelector('.chosen .card')!).top).toBeGreaterThanOrEqual(box(bar()).bottom);

        await click(picker());
        expect(onScreen(items()[29], el.querySelector('.side-sheet__body')!)).toBeTrue();
      });

      it('closes on the current question and on each way out, changing and reading nothing', async () => {
        await open('?view=questions&q=q_2', longLesson());
        await answers(many(), null, 'q_2');
        const ways = [
          () => items()[1].click(),
          () => button('Close panel').click(),
          () => el.querySelector<HTMLElement>('.side-sheet-backdrop')!.click(),
          () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
        ];
        for (const leave of ways) {
          await click(picker());
          expect(sheet()).not.toBeNull();
          leave();
          await settle();
          expect(sheet()).toBeNull();
          expect(count()).toBe('Question 2 of 30');
          expect(cards().length).toBe(9);
        }
      });

      it('closes the sheet when the window widens, and it stays closed on the way back', async () => {
        await open('?view=questions', longLesson());
        await answers(many());
        await click(picker());
        const resized = async (width: string) => {
          frame().style.width = width;
          await new Promise(done => setTimeout(done, 100));
          await settle();
        };
        await resized('1024px');
        expect(sheet()).toBeNull();
        expect(el.querySelector('.list--beside')).not.toBeNull();
        await resized('390px');
        expect(sheet()).toBeNull();
      });
    });
  });
});
