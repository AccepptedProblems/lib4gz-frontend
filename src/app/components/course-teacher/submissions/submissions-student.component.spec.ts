import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SubmissionsStudentComponent } from './submissions-student.component';
import { AnswerMarksService } from '../../course/review-answer/answer-marks.service';
import { ReviewAnswerComponent } from '../../course/review-answer/review-answer.component';
import { StudentAnswerResponse, StudentReviewResponse } from '../../../shared/models';
import { ToastService } from '../../../shared/components';
import { environment } from '../../../../environments/environment';

const BASE = `${environment.apiUrl}/v1/lessons/les_1`;
const PAGE = '/course/crs_1/manage/submissions/lesson/les_1';

function answer(id: string, questionId: string, change: Partial<StudentAnswerResponse> = {}): StudentAnswerResponse {
  return {
    id, questionId, questionContent: '', answer: 'Answer ' + id, teacherComment: null, mark: null, markSource: null,
    answeredAt: 100, createdAt: 0, updatedAt: 1, ...change,
  };
}

const RIGHT = { mark: 'RIGHT', markSource: 'TEACHER' } as const;

function student(userId: string, waiting: StudentAnswerResponse = answer('ans_2', 'q_text'), change: Partial<StudentReviewResponse> = {}): StudentReviewResponse {
  const question = (id: string, content: string, meta = {}) => ({ id, content, orderIndex: 0, meta });
  const submission = (status: string, answers: StudentAnswerResponse[]) => ({ status, answers, attachments: [] });
  return {
    user: { id: userId, name: 'Name ' + userId, email: 'a@x.test', avatarUrl: null },
    toReview: 4, previousUserId: null, nextUserId: 'usr_b', review: null,
    exercises: [
      {
        id: 'ex_text', title: 'Write', type: 'TEXT_ANSWER', orderIndex: 1,
        questions: [question('q_text', 'Where is it set?')], submission: submission('SUBMITTED', [waiting]),
      },
      {
        id: 'ex_mc', title: 'Choose', type: 'MULTIPLE_CHOICE', orderIndex: 0,
        questions: [question('q_mc', 'Who is it?', { options: [{ text: 'Anna', isCorrect: true }, { text: 'Bo', isCorrect: false }] })],
        submission: submission('APPROVED', [answer('ans_1', 'q_mc', { ...RIGHT, markSource: 'KEY' })]),
      },
      {
        id: 'ex_draft', title: 'Later', type: 'TEXT_ANSWER', orderIndex: 2,
        questions: [question('q_draft', 'Why?')], submission: submission('DRAFT', [answer('ans_3', 'q_draft')]),
      },
    ],
    ...change,
  } as unknown as StudentReviewResponse;
}

const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('SubmissionsStudentComponent', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let toast: ToastService;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'course/:id/manage/submissions/lesson/:lessonId/student/:userId', component: SubmissionsStudentComponent }],
          withRouterConfig({ paramsInheritanceStrategy: 'always' }),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(userId = 'usr_a'): Promise<void> {
    await harness.navigateByUrl(`${PAGE}/student/${userId}`);
    harness.detectChanges();
    el = harness.routeNativeElement!;
  }
  const read = (userId = 'usr_a'): TestRequest => http.expectOne(r => r.method === 'GET' && r.url === `${BASE}/review/students/${userId}`);
  function flush(request: TestRequest, body: StudentReviewResponse): void {
    request.flush(body);
    harness.detectChanges();
  }
  async function loaded(body = student('usr_a')): Promise<void> {
    await open();
    flush(read(), body);
  }
  const cards = () => harness.routeDebugElement!.queryAll(By.directive(ReviewAnswerComponent))
    .map(d => d.componentInstance as ReviewAnswerComponent);
  const card = (answerId: string) => cards().find(c => c.answer()?.id === answerId)!;
  const button = (label: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(b => text(b) === label)!;
  const left = () => text(el.querySelector('.student-review__who span'));
  const box = () => el.querySelector<HTMLTextAreaElement>('.review-box textarea')!;
  function type(value: string): void {
    box().value = value;
    box().dispatchEvent(new Event('input'));
    harness.detectChanges();
  }
  function emit(work: () => void): void {
    work();
    harness.detectChanges();
  }

  it('shows the student, the exercises in order, the right answer and the cards', async () => {
    await loaded();
    expect(text(el.querySelector('h2'))).toBe('Name usr_a');
    expect(left()).toBe('4 left to review');
    expect(el.querySelector('.student-review__back')!.getAttribute('href')).toBe(PAGE);
    expect(Array.from(el.querySelectorAll('h3')).map(text)).toEqual(['Choose', 'Write', 'Later']);
    expect(Array.from(el.querySelectorAll('.question__key')).map(text)).toEqual(['Right answer: Anna']);
    // the draft has no card, and says it is not handed in
    expect(cards().map(c => c.answer()!.id)).toEqual(['ans_1', 'ans_2']);
    expect(cards().every(c => c.canMark() && c.studentName() === 'Name usr_a')).toBeTrue();
    expect(text(el.querySelectorAll('.exercise')[2])).toContain('Not handed in');
    expect(el.textContent).not.toContain('Answer ans_3');
  });

  it('draws the name inside the box, over numbered questions, and an open answer\'s text once', async () => {
    const question = (id: string, content: string, orderIndex: number) => ({ id, content, orderIndex, meta: {} });
    const exercise = (id: string, title: string, type: string, orderIndex: number, questions: unknown[]) =>
      ({ id, title, type, orderIndex, questions, submission: { status: 'SUBMITTED', answers: [], attachments: [] } });
    await loaded(student('usr_a', undefined, {
      exercises: [
        exercise('ex_quiz', 'Choose', 'MULTIPLE_CHOICE', 0, [question('q_1', 'Who?', 0), question('q_2', 'Where?', 1)]),
        exercise('ex_open', 'Tell a story', 'OPEN_ANSWER', 1, [question('q_3', 'Tell a story', 0)]),
      ] as unknown as StudentReviewResponse['exercises'],
    }));
    const [quiz, essay] = Array.from(el.querySelectorAll('.exercise'));
    for (const box of [quiz, essay]) expect(box.classList.contains('student-review__card')).toBeTrue();
    expect(text(quiz.querySelector('h3'))).toBe('Choose');
    expect(Array.from(quiz.querySelectorAll('.question__text')).map(text)).toEqual(['1. Who?', '2. Where?']);
    expect(text(essay.querySelector('h3'))).toBe('Tell a story');
    expect(essay.querySelector('.question__text')).toBeNull();
    expect(text(essay).split('Tell a story').length - 1).toBe(1);
  });

  it('moves between students with Previous and Next, disabled at the ends', async () => {
    await loaded();
    expect(button('Previous').disabled).toBeTrue();
    button('Next').click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el.textContent).not.toContain('Name usr_a');
    flush(read('usr_b'), student('usr_b', undefined, { previousUserId: 'usr_a', nextUserId: null }));
    expect(text(el.querySelector('h2'))).toBe('Name usr_b');
    expect(button('Next').disabled).toBeTrue();
    expect(button('Previous').disabled).toBeFalse();
  });

  it('drops the read of a student already left', async () => {
    await open();
    const first = read();
    await open('usr_b');
    expect(first.cancelled).toBeTrue();
    flush(read('usr_b'), student('usr_b'));
    expect(text(el.querySelector('h2'))).toBe('Name usr_b');
  });

  it('changes a marked answer in place and counts left to review, reading nothing', async () => {
    await loaded();
    emit(() => card('ans_2').answerChange.emit(answer('ans_2', 'q_text', { ...RIGHT, updatedAt: 2 })));
    expect(card('ans_2').answer()!.mark).toBe('RIGHT');
    expect(left()).toBe('3 left to review');
    // cleared again, the student waits again
    emit(() => card('ans_2').answerChange.emit(answer('ans_2', 'q_text', { updatedAt: 3 })));
    expect(left()).toBe('4 left to review');
  });

  it('keeps the count while another answer still waits, or for work from before marking', async () => {
    const body = student('usr_a', answer('ans_2', 'q_text', { answeredAt: 0 }));
    await loaded(body);
    emit(() => card('ans_2').answerChange.emit(answer('ans_2', 'q_text', { ...RIGHT, answeredAt: 0 })));
    expect(left()).toBe('4 left to review');
  });

  it('takes an answer marked as reviewed with its lesson over the copy a comment left', async () => {
    const before = answer('ans_2', 'q_text', { updatedAt: 1 });
    TestBed.inject(AnswerMarksService).comment(before, 'Good').subscribe();
    http.expectOne(r => r.url.endsWith('/answers/ans_2/comment'))
      .flush({ answers: [{ ...before, teacherComment: 'Good', updatedAt: 2 }] });
    await loaded(student('usr_a', answer('ans_2', 'q_text', { teacherComment: 'Good', answeredAt: -100, updatedAt: 3 })));
    expect(card('ans_2').answer()!.answeredAt).toBe(-100);
    expect(left()).toBe('4 left to review');
  });

  it('reads the student again on stale, keeping the screen and an unsaved review', async () => {
    await loaded();
    type('Half written');
    emit(() => card('ans_2').stale.emit());
    expect(cards().length).toBe(2);
    flush(read(), student('usr_a', answer('ans_2', 'q_text', { answer: 'New words', answeredAt: 200 })));
    expect(el.textContent).toContain('New words');
    expect(box().value).toBe('Half written');
  });

  it('does not let a re-read put an older answer back', async () => {
    await loaded();
    emit(() => card('ans_1').stale.emit());
    const reading = read();
    emit(() => card('ans_2').answerChange.emit(answer('ans_2', 'q_text', { ...RIGHT, updatedAt: 9 })));
    flush(reading, student('usr_a'));
    expect(card('ans_2').answer()!.mark).toBe('RIGHT');
    expect(left()).toBe('3 left to review');
  });

  it('says so when a re-read fails, and keeps what is shown', async () => {
    const error = spyOn(toast, 'error');
    await loaded();
    emit(() => card('ans_2').stale.emit());
    read().flush({ errors: [{ reason: 'x' }] }, { status: 500, statusText: 'x' });
    harness.detectChanges();
    expect(error).toHaveBeenCalledWith('The latest answer could not be loaded.');
    expect(cards().length).toBe(2);
  });

  it('reads once for broken photos', async () => {
    await loaded();
    emit(() => card('ans_2').photoError.emit());
    emit(() => card('ans_2').photoError.emit());
    flush(read(), student('usr_a'));
    emit(() => card('ans_2').photoError.emit());
    http.expectNone(r => r.url.includes('/review/students/'));
  });

  it('saves the review, says who wrote it, and removes it with an empty box', async () => {
    const success = spyOn(toast, 'success');
    await loaded();
    expect(button('Save').disabled).toBeTrue();
    expect(el.textContent).not.toContain('Written by');

    type('Well done.\nRead again.');
    button('Save').click();
    const put = http.expectOne(`${BASE}/reviews/usr_a`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ content: 'Well done.\nRead again.' });
    put.flush({
      lessonId: 'les_1', userId: 'usr_a', content: 'Well done.\nRead again.',
      writtenBy: { id: 'usr_t', name: 'Mai', email: 'm@x.test', avatarUrl: null }, updatedAt: Date.UTC(2026, 11, 5, 12),
    });
    harness.detectChanges();
    expect(success).toHaveBeenCalledWith('Review saved');
    expect(text(el.querySelector('.review-box__by'))).toContain('Written by Mai, Dec 5, 2026');
    expect(button('Save').disabled).toBeTrue();

    type('');
    button('Save').click();
    http.expectOne(`${BASE}/reviews/usr_a`).flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(success).toHaveBeenCalledWith('Review removed');
    expect(el.textContent).not.toContain('Written by');
  });

  it('refuses more than 5,000 characters', async () => {
    await loaded();
    type('a'.repeat(5000));
    expect(button('Save').disabled).toBeFalse();
    type('a'.repeat(5001));
    expect(button('Save').disabled).toBeTrue();
    expect(el.textContent).toContain('A review can hold at most 5,000 characters.');
  });

  it('keeps the typed review and shows the sentence when a save is refused', async () => {
    const error = spyOn(toast, 'error');
    await loaded();
    type('Text');
    button('Save').click();
    http.expectOne(`${BASE}/reviews/usr_a`)
      .flush({ errors: [{ reason: 'This person is not a student of this course.' }] }, { status: 400, statusText: 'x' });
    harness.detectChanges();
    expect(error).toHaveBeenCalledWith('This person is not a student of this course.');
    expect(box().value).toBe('Text');
    expect(button('Save').disabled).toBeFalse();
  });

  it('does not put a review on the student moved to while it was saving', async () => {
    await loaded();
    type('For a');
    button('Save').click();
    const put = http.expectOne(`${BASE}/reviews/usr_a`);
    await open('usr_b');
    flush(read('usr_b'), student('usr_b'));
    put.flush({ content: 'For a', writtenBy: { name: 'Mai' }, updatedAt: 0 });
    harness.detectChanges();
    expect(box().value).toBe('');
    expect(el.textContent).not.toContain('Written by');
  });

  describe('a review save crossing a read of the same student', () => {
    const reviewOf = (content: string, updatedAt = 1) =>
      ({ lessonId: 'les_1', userId: 'usr_a', content, writtenBy: { id: 'usr_t', name: 'Mai' }, updatedAt }) as StudentReviewResponse['review'];
    const by = () => el.querySelector('.review-box__by');

    /** Sends [content] for A, goes to B and back. Both the save and the new read of A are still out. */
    async function saveAndReturn(content: string, before: StudentReviewResponse): Promise<{ put: TestRequest; reading: TestRequest }> {
      await loaded(before);
      type(content);
      button('Save').click();
      const put = http.expectOne(`${BASE}/reviews/usr_a`);
      await open('usr_b');
      flush(read('usr_b'), student('usr_b'));
      await open();
      return { put, reading: read() };
    }

    for (const saveFirst of [true, false]) {
      const order = saveFirst ? 'the save answers first' : 'the read answers first';
      function land(reading: TestRequest, body: StudentReviewResponse, answerSave: () => void): void {
        if (saveFirst) answerSave();
        flush(reading, body);
        if (!saveFirst) {
          expect(box().disabled).toBeTrue();
          answerSave();
        }
        harness.detectChanges();
      }

      it(`shows the review just written when ${order}`, async () => {
        const { put, reading } = await saveAndReturn('Well done', student('usr_a'));
        land(reading, student('usr_a'), () => put.flush(reviewOf('Well done')));
        expect(box().value).toBe('Well done');
        expect(box().disabled).toBeFalse();
        expect(text(by())).toContain('Written by Mai');
        expect(button('Save').disabled).toBeTrue();
        type('Well done!');
        expect(button('Save').disabled).toBeFalse();
      });

      it(`shows no review after a removal when ${order}`, async () => {
        const before = student('usr_a', undefined, { review: reviewOf('Old') });
        const { put, reading } = await saveAndReturn('', before);
        land(reading, before, () => put.flush(null, { status: 204, statusText: 'x' }));
        expect(box().value).toBe('');
        expect(by()).toBeNull();
        expect(button('Save').disabled).toBeTrue();
      });

      it(`keeps the text of a refused save, ready to send again, when ${order}`, async () => {
        const before = student('usr_a', undefined, { review: reviewOf('Old') });
        const { put, reading } = await saveAndReturn('New', before);
        land(reading, before, () => put.flush(null, { status: 500, statusText: 'x' }));
        expect(box().value).toBe('New');
        expect(box().disabled).toBeFalse();
        expect(by()).not.toBeNull();
        expect(button('Save').disabled).toBeFalse();
      });
    }

    it('takes the review a later read brings', async () => {
      await loaded();
      type('Mine');
      button('Save').click();
      const put = http.expectOne(`${BASE}/reviews/usr_a`);
      await open('usr_b');
      flush(read('usr_b'), student('usr_b'));
      put.flush(reviewOf('Mine'));
      await open();
      flush(read(), student('usr_a', undefined, { review: reviewOf('Another teacher wrote this', 2) }));
      expect(box().value).toBe('Another teacher wrote this');
      expect(button('Save').disabled).toBeTrue();
    });

    it('unlocks the box on the way back after a save was refused meanwhile', async () => {
      await loaded();
      type('Mine');
      button('Save').click();
      const put = http.expectOne(`${BASE}/reviews/usr_a`);
      await open('usr_b');
      flush(read('usr_b'), student('usr_b'));
      put.flush(null, { status: 500, statusText: 'x' });
      await open();
      flush(read(), student('usr_a'));
      expect(box().disabled).toBeFalse();
      expect(box().value).toBe('');
    });

    it('does not carry a save answered during a read over to the next student', async () => {
      const { put, reading } = await saveAndReturn('Well done', student('usr_a'));
      put.flush(reviewOf('Well done'));
      await open('usr_b');
      expect(reading.cancelled).toBeTrue();
      flush(read('usr_b'), student('usr_b'));
      expect(box().value).toBe('');
      expect(by()).toBeNull();
    });

    it('keeps what is typed for the next student', async () => {
      await loaded();
      type('For a');
      button('Save').click();
      const put = http.expectOne(`${BASE}/reviews/usr_a`);
      await open('usr_b');
      flush(read('usr_b'), student('usr_b'));
      expect(box().disabled).toBeFalse();
      type('For b');
      put.flush(reviewOf('For a'));
      harness.detectChanges();
      expect(box().value).toBe('For b');
      expect(by()).toBeNull();
      expect(button('Save').disabled).toBeFalse();
    });
  });

  describe('a mark crossing a read of the same student', () => {
    const MARKED = answer('ans_2', 'q_text', { ...RIGHT, updatedAt: 2 });

    /** Presses Right on A's last waiting answer, goes to B and back. The mark and the new read are still out. */
    async function markAndReturn(): Promise<{ put: TestRequest; reading: TestRequest }> {
      await loaded();
      emit(() => card('ans_2').press('RIGHT'));
      const put = http.expectOne(r => r.url.endsWith('/v1/answers/ans_2/mark'));
      await open('usr_b');
      flush(read('usr_b'), student('usr_b', answer('ans_9', 'q_text')));
      await open();
      return { put, reading: read() };
    }

    for (const markFirst of [true, false]) {
      const order = markFirst ? 'the mark answers first' : 'the read answers first';
      function land(reading: TestRequest, body: StudentReviewResponse, answerMark: () => void): void {
        if (markFirst) answerMark();
        flush(reading, body);
        if (!markFirst) answerMark();
        harness.detectChanges();
      }

      it(`counts the student out once when ${order}`, async () => {
        const { put, reading } = await markAndReturn();
        land(reading, student('usr_a'), () => put.flush(MARKED));
        expect(left()).toBe('3 left to review');
        expect(card('ans_2').answer()!.mark).toBe('RIGHT');
        emit(() => card('ans_2').answerChange.emit({ ...MARKED, teacherComment: 'Good', updatedAt: 3 }));
        expect(left()).toBe('3 left to review');
      });

      it(`takes the read's own count when it already holds the mark and ${order}`, async () => {
        const { put, reading } = await markAndReturn();
        land(reading, student('usr_a', MARKED, { toReview: 3 }), () => put.flush(MARKED));
        expect(left()).toBe('3 left to review');
      });

      it(`leaves the count when the mark is refused and ${order}`, async () => {
        const { put, reading } = await markAndReturn();
        land(reading, student('usr_a'), () => put.flush(null, { status: 500, statusText: 'x' }));
        expect(left()).toBe('4 left to review');
      });

      it(`never goes below zero when ${order}`, async () => {
        const { put, reading } = await markAndReturn();
        land(reading, student('usr_a', undefined, { toReview: 0 }), () => put.flush(MARKED));
        expect(left()).toBe('0 left to review');
      });
    }
  });

  it('shows the server sentence with Retry and the way back on a 404', async () => {
    await open();
    read().flush({ errors: [{ reason: 'This student has handed in nothing in this lesson.' }] }, { status: 404, statusText: 'x' });
    harness.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toBe('This student has handed in nothing in this lesson.');
    expect(el.querySelector('.student-review__back')).not.toBeNull();
    button('Retry').click();
    flush(read(), student('usr_a'));
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });
});
