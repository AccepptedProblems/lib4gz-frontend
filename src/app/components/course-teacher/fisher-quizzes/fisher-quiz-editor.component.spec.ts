import { ComponentFixture, TestBed, fakeAsync, flush, flushMicrotasks, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { FisherQuizEditorComponent, LEAVE_WAIT_MS, SAVE_DELAY_MS } from './fisher-quiz-editor.component';
import { FisherQuestion, FisherQuestionDraft, FisherQuiz, ModuleResponse, RaceQuestionResponse } from '../../../shared/models';
import { environment } from '../../../../environments/environment';
import { ToastService } from '../../../shared/components';

const COURSE = 'crs_1';
const QUIZ = 'fqz_1';
const API = `${environment.apiUrl}/v1/courses/${COURSE}`;
const QUIZ_URL = `${API}/games/tangerine-fisher/quizzes/${QUIZ}`;
const QUESTIONS = `${QUIZ_URL}/questions`;
const ORDER = `${QUESTIONS}/order`;
const COPY = `${QUESTIONS}:copy`;
const BANK_URL = `${API}/game-questions`;
const COUNTS_URL = `${BANK_URL}/counts`;
const MODULES_URL = `${API}/modules`;
const TEACHER_ONLY = 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.';

function choice(id: string, text: string, over: Partial<FisherQuestion> = {}): FisherQuestion {
  return { id, kind: 'choice', text, options: ['a', 'b', 'c', 'd'], correctIndex: 1, accepted: [], seconds: 20, orderIndex: 0, ...over };
}

function fill(id: string, text: string, over: Partial<FisherQuestion> = {}): FisherQuestion {
  return { id, kind: 'fill', text, options: [], correctIndex: null, accepted: ['Paris', 'paris'], seconds: 30, orderIndex: 0, ...over };
}

/** What the server answers for a saved draft. */
function asSaved(id: string, d: FisherQuestionDraft): FisherQuestion {
  return { id, kind: d.kind, text: d.text, options: d.options, correctIndex: d.correctIndex, accepted: d.accepted, seconds: d.seconds ?? 20, orderIndex: 0 };
}

function quizOf(questions: FisherQuestion[], title = 'Sea life'): FisherQuiz {
  return { id: QUIZ, courseId: COURSE, title, questions, createdAt: 0, updatedAt: 0 };
}

function many(n: number): FisherQuestion[] {
  return Array.from({ length: n }, (_, i) => choice(`fqn_${i}`, `Question ${i}`));
}

function bankQuestion(id: string, moduleId: string, content: string, options = ['w', 'x', 'y', 'z']): RaceQuestionResponse {
  return { id, courseId: COURSE, moduleId, content, options, correctIndex: 0, orderIndex: 0, createdAt: 0, updatedAt: 0 };
}

function module(id: string, title: string): ModuleResponse {
  return { id, courseId: COURSE, title, orderIndex: 0, createdAt: 0, updatedAt: 0 } as ModuleResponse;
}

function mouse(target: EventTarget, type: string, x: number, y: number): void {
  // buttons and detail must be non-zero, or the CDK takes the press for a screen reader's.
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, buttons: 1, detail: 1 }));
}

describe('FisherQuizEditorComponent', () => {
  let fixture: ComponentFixture<FisherQuizEditorComponent>;
  let component: FisherQuizEditorComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FisherQuizEditorComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: COURSE, quizId: QUIZ })) } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FisherQuizEditorComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function load(questions: FisherQuestion[] = [], title = 'Sea life'): void {
    httpMock.expectOne(QUIZ_URL).flush(quizOf(questions, title));
    fixture.detectChanges();
  }

  function fail(req: TestRequest, status: number, reason?: string): void {
    req.flush(reason ? { errors: [{ reason }] } : 'boom', { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  function ok(req: TestRequest, body: object | null, status = 200): void {
    req.flush(body, { status, statusText: 'OK' });
    fixture.detectChanges();
  }

  /** A page request of the bank, with its params. */
  function bankPage(cursor?: string, moduleId?: string): TestRequest {
    return httpMock.expectOne(r => r.url === BANK_URL && r.method === 'GET'
      && r.params.get('limit') === '20' && r.params.get('cursor') === (cursor ?? null) && (!moduleId || r.params.get('moduleId') === moduleId));
  }

  /** Answers the picker's opening: the modules, the counts worked out from `bank`, and the first page of the first module that has questions. */
  function answerBank(bank: RaceQuestionResponse[], modules = [module('mod_a', 'Module A'), module('mod_b', 'Module B')]): void {
    httpMock.expectOne(MODULES_URL).flush(modules);
    const counts = modules.map(m => ({ moduleId: m.id, count: bank.filter(q => q.moduleId === m.id).length })).filter(c => c.count > 0);
    httpMock.expectOne(COUNTS_URL).flush({ total: bank.length, modules: counts });
    const first = counts[0]?.moduleId ?? modules[0]?.id;
    if (first) bankPage(undefined, first).flush({ items: bank.filter(q => q.moduleId === first), nextCursor: null });
    fixture.detectChanges();
  }

  /** Answers an add or an update with what it sent. */
  function echo(req: TestRequest, id: string): void {
    ok(req, asSaved(id, req.request.body as FisherQuestionDraft), req.request.method === 'POST' ? 201 : 200);
  }

  /** The one call travelling; fails when none or more than one is out. */
  function next(): TestRequest {
    return httpMock.expectOne(() => true);
  }

  function nothingOut(): void {
    httpMock.expectNone(() => true);
  }

  function buttonNamed(label: string, root: ParentNode = document): HTMLButtonElement {
    return Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function cards(): HTMLElement[] {
    return Array.from(el.querySelectorAll<HTMLElement>('.card'));
  }

  function cardTexts(): string[] {
    return cards().map(c => c.querySelector('.card__text')!.textContent!.trim());
  }

  function pick(index: number): void {
    cards()[index].querySelector<HTMLButtonElement>('.card__pick')!.click();
    fixture.detectChanges();
  }

  function saveState(): string {
    return el.querySelector('.bar__state')!.textContent!.replace('cloud_done', '').replace('cloud_upload', '').replace('error_outline', '').trim();
  }

  function addFromMenu(label: 'Choice' | 'Fill in the blank' | 'From game questions'): void {
    el.querySelector<HTMLButtonElement>('.add__toggle')!.click();
    fixture.detectChanges();
    Array.from(el.querySelectorAll<HTMLButtonElement>('.add__item')).find(b => b.textContent!.includes(label))!.click();
    fixture.detectChanges();
  }

  /** Types a complete choice question into the chosen one. */
  function typeChoice(text: string, options = ['w', 'x', 'y', 'z'], right = 0): void {
    type('#q-text', text);
    options.forEach((o, i) => type(`[aria-label="Answer ${i + 1}"]`, o));
    el.querySelector<HTMLInputElement>(`[aria-label="Answer ${right + 1} is right"]`)!.click();
    fixture.detectChanges();
  }

  function openDelete(): void {
    el.querySelector<HTMLButtonElement>('.delete button')!.click();
    fixture.detectChanges();
  }

  function confirmDelete(): void {
    buttonNamed('Delete', document.querySelector('.dialog')!).click();
    fixture.detectChanges();
  }

  describe('the screen', () => {
    it('shows one card per question with its number, kind and text, and the first question chosen in the centre', () => {
      load([choice('fqn_1', 'Pick one'), fill('fqn_2', 'The capital is ___')]);
      expect(cards().map(c => c.querySelector('.card__top')!.textContent!.trim())).toEqual(['1 Choice', '2 Fill in the blank']);
      expect(cardTexts()).toEqual(['Pick one', 'The capital is ___']);
      expect(cards()[0].querySelector('.card__pick')!.getAttribute('aria-current')).toBe('true');
      expect(el.querySelector<HTMLTextAreaElement>('#q-text')!.value).toBe('Pick one');
      expect(Array.from(el.querySelectorAll<HTMLInputElement>('.answer__input')).map(i => i.value)).toEqual(['a', 'b', 'c', 'd']);
      expect(el.querySelector<HTMLInputElement>('[aria-label="Answer 2 is right"]')!.checked).toBeTrue();
      expect(el.querySelector<HTMLInputElement>('#quiz-title')!.value).toBe('Sea life');
      expect(el.querySelector('.bar__count')!.textContent!.trim()).toBe('2 of 50');
      expect(saveState()).toBe('Saved');
    });

    it('shows a fill question with its hint and accepted answers when chosen', () => {
      load([choice('fqn_1', 'Pick one'), fill('fqn_2', 'The capital is ___')]);
      pick(1);
      expect(el.textContent).toContain('Mark the blank with ___');
      expect(Array.from(el.querySelectorAll<HTMLInputElement>('.accepted__input')).map(i => i.value)).toEqual(['Paris', 'paris']);
      expect(el.querySelector('.answers__grid')).toBeNull();
    });

    it('links back to the quiz list, and Done goes there', () => {
      load();
      expect(el.querySelector(`a[href="/course/${COURSE}/manage/fisher-quizzes"]`)).not.toBeNull();
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      buttonNamed('Done', el).click();
      expect(navigate).toHaveBeenCalledWith(['/course', COURSE, 'manage', 'fisher-quizzes']);
    });

    it('shows the server sentence for a missing quiz with the link back, and its own on a 500 after Retry', () => {
      fail(httpMock.expectOne(QUIZ_URL), 404, 'That quiz is not in this course.');
      expect(el.querySelector('[role="alert"]')!.textContent!.trim()).toBe('That quiz is not in this course.');
      expect(el.querySelector(`a[href="/course/${COURSE}/manage/fisher-quizzes"]`)).not.toBeNull();
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      fail(httpMock.expectOne(QUIZ_URL), 500);
      expect(el.querySelector('[role="alert"]')!.textContent!.trim()).toBe('Could not load the quiz. Check the connection and retry.');
    });

    it('shows an inviting empty state whose three buttons add a choice, a fill, or open the picker', () => {
      load([]);
      expect(cards().length).toBe(0);
      expect(el.querySelector('.empty')!.textContent).toContain('Add the first question');
      expect(el.querySelector('.empty textarea')).not.toBeNull();
      buttonNamed('Add a choice question', el).click();
      fixture.detectChanges();
      expect(cards().length).toBe(1);
      expect(el.querySelector('.answers__grid')).not.toBeNull();
      expect(cardTexts()).toEqual(['No text yet']);
      component.chosenKey.set(null);
      component.entries.set([]);
      fixture.detectChanges();
      buttonNamed('Add a fill in the blank', el).click();
      fixture.detectChanges();
      expect(el.querySelector('.accepted')).not.toBeNull();
      component.entries.set([]);
      component.chosenKey.set(null);
      fixture.detectChanges();
      buttonNamed('Copy from game questions', el).click();
      fixture.detectChanges();
      expect(component.pickerOpen()).toBeTrue();
      httpMock.expectOne(MODULES_URL).flush([]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 0, modules: [] });
      nothingOut();
    });
  });

  describe('saving by itself', () => {
    it('sends a change 800 ms after the last keystroke, not before, with the whole question', fakeAsync(() => {
      load([choice('fqn_1', 'Pick one'), choice('fqn_2', 'Two')]);
      type('#q-text', 'Pick on');
      tick(500);
      type('#q-text', 'Pick one!');
      tick(SAVE_DELAY_MS - 1);
      nothingOut();
      expect(saveState()).toBe('Saving…');
      tick(1);
      const req = next();
      expect(req.request.method).toBe('PUT');
      expect(req.request.url).toBe(`${QUESTIONS}/fqn_1`);
      expect(req.request.body).toEqual({ kind: 'choice', text: 'Pick one!', options: ['a', 'b', 'c', 'd'], correctIndex: 1, accepted: [], seconds: 20 });
      echo(req, 'fqn_1');
      expect(saveState()).toBe('Saved');
    }));

    it('sends nothing for a change that comes back to what the server holds', fakeAsync(() => {
      load([choice('fqn_1', 'Pick one')]);
      type('#q-text', 'Pick');
      type('#q-text', 'Pick one  ');
      tick(SAVE_DELAY_MS);
      nothingOut();
      expect(saveState()).toBe('Saved');
    }));

    it('sends the question left at once when another is chosen', fakeAsync(() => {
      load([choice('fqn_1', 'Pick one'), choice('fqn_2', 'Two')]);
      type('[aria-label="Answer 3"]', 'see');
      pick(1);
      const req = next();
      expect(req.request.url).toBe(`${QUESTIONS}/fqn_1`);
      expect(req.request.body.options).toEqual(['a', 'b', 'see', 'd']);
      echo(req, 'fqn_1');
      tick(SAVE_DELAY_MS);
      nothingOut();
    }));

    it('sends one call at a time, in the order asked, and typing stays open meanwhile', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two'), choice('fqn_3', 'Three')]);
      type('#q-text', 'One!');
      pick(1); // sends 1
      type('#q-text', 'Two!');
      pick(2); // 2 waits behind 1
      type('#q-text', 'Three!');
      const title = el.querySelector<HTMLInputElement>('#quiz-title')!;
      title.value = 'Rivers';
      title.dispatchEvent(new Event('change'));
      tick(SAVE_DELAY_MS); // 3 waits too
      expect(el.querySelector<HTMLTextAreaElement>('#q-text')!.disabled).toBeFalse();
      const sent: string[] = [];
      for (let i = 0; i < 4; i++) {
        const req = next();
        sent.push(`${req.request.method} ${req.request.url.replace(QUIZ_URL, '')}`);
        if (req.request.url === QUIZ_URL) ok(req, quizOf([], 'Rivers'));
        else echo(req, req.request.url.split('/').pop()!);
      }
      expect(sent).toEqual(['PUT /questions/fqn_1', 'PUT /questions/fqn_2', 'PUT ', 'PUT /questions/fqn_3']);
      nothingOut();
      expect(saveState()).toBe('Saved');
    }));

    it('a change made while the question travels is sent after it lands, with the latest text, never the old over the new', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'A');
      tick(SAVE_DELAY_MS);
      const first = next();
      expect(first.request.body.text).toBe('A');
      type('#q-text', 'AB');
      tick(SAVE_DELAY_MS);
      type('#q-text', 'ABC');
      pick(1);
      tick(SAVE_DELAY_MS);
      nothingOut(); // the second waits for the first
      echo(first, 'fqn_1');
      const second = next();
      expect(second.request.body.text).toBe('ABC');
      echo(second, 'fqn_1');
      nothingOut();
      expect(saveState()).toBe('Saved');
    }));

    it('a refused save marks the question Not saved with the server sentence and Retry; nothing retries by itself', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      tick(SAVE_DELAY_MS);
      fail(next(), 400, 'This question has the same option twice.');
      expect(cards()[0].querySelector('.card__mark')!.textContent).toContain('Not saved');
      expect(cards()[0].querySelector('.card__note')!.textContent).toBe('This question has the same option twice.');
      expect(el.querySelector('.failed')!.textContent).toContain('This question has the same option twice.');
      expect(saveState()).toBe('1 not saved');
      tick(60_000);
      pick(1);
      component.canLeave();
      flushMicrotasks();
      nothingOut();
      component.answerLeave(false);
      pick(0);
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      const again = next();
      expect(again.request.body.text).toBe('One!');
      echo(again, 'fqn_1');
      expect(el.querySelector('.failed')).toBeNull();
      expect(saveState()).toBe('Saved');
    }));

    it('a failed save on a 500 shows its own sentence; other questions still save', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      pick(1);
      fail(next(), 500);
      expect(cards()[0].querySelector('.card__note')!.textContent).toBe('Could not save this question. Check the connection and retry.');
      type('#q-text', 'Two!');
      tick(SAVE_DELAY_MS);
      const two = next();
      expect(two.request.url).toBe(`${QUESTIONS}/fqn_2`);
      echo(two, 'fqn_2');
      expect(saveState()).toBe('1 not saved');
    }));

    it('a new change to a failed question is a new save, sent after the delay', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      tick(SAVE_DELAY_MS);
      fail(next(), 403, TEACHER_ONLY);
      type('#q-text', 'One!!');
      expect(el.querySelector('.failed')).toBeNull();
      tick(SAVE_DELAY_MS);
      echo(next(), 'fqn_1');
    }));

    it('a 404 on an update keeps the question as not saved; Retry adds it again', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      tick(SAVE_DELAY_MS);
      fail(next(), 404, 'That question is not in this quiz.');
      expect(cards()[0].querySelector('.card__note')!.textContent).toBe('That question is not in this quiz.');
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      const add = next();
      expect(add.request.method).toBe('POST');
      expect(add.request.url).toBe(QUESTIONS);
      echo(add, 'fqn_9');
      // The server put it last; the page has it first.
      const order = next();
      expect(order.request.url).toBe(ORDER);
      expect(order.request.body).toEqual({ ids: ['fqn_9', 'fqn_2'] });
      ok(order, quizOf([choice('fqn_9', 'One!'), choice('fqn_2', 'Two')]));
    }));

    it('an unfinished question is never sent: its card says Not saved with its first fault', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('Choice');
      expect(document.activeElement).toBe(el.querySelector('#q-text'));
      type('#q-text', 'Half a question');
      type('[aria-label="Answer 1"]', 'yes');
      tick(SAVE_DELAY_MS);
      pick(0);
      tick(SAVE_DELAY_MS);
      nothingOut();
      expect(cards()[1].querySelector('.card__mark')!.textContent).toContain('Not saved');
      expect(cards()[1].querySelector('.card__note')!.textContent).toBe('This question has an empty option.');
      expect(saveState()).toBe('1 not saved');
      pick(1);
      expect(el.querySelector('.fault')!.textContent).toBe('This question has an empty option.');
    }));

    it('shows no fault on a fresh question until it is left or paused on', fakeAsync(() => {
      load([]);
      addFromMenu('Choice');
      expect(el.querySelector('.fault')).toBeNull();
      type('#q-text', 'Hello');
      expect(el.querySelector('.fault')).toBeNull();
      tick(SAVE_DELAY_MS);
      fixture.detectChanges();
      expect(el.querySelector('.fault')!.textContent).toBe('This question has an empty option.');
      nothingOut();
    }));

    it('adds a finished question with one POST; edits while it travels become an update on the returned id', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('Choice');
      typeChoice('Capital of France?', ['Berlin', 'Paris', 'Rome', 'Madrid'], 1);
      tick(SAVE_DELAY_MS);
      const add = next();
      expect(add.request.method).toBe('POST');
      expect(add.request.body).toEqual({
        kind: 'choice', text: 'Capital of France?', options: ['Berlin', 'Paris', 'Rome', 'Madrid'], correctIndex: 1, accepted: [], seconds: 20,
      });
      type('[aria-label="Answer 4"]', 'Lyon');
      tick(SAVE_DELAY_MS);
      echo(add, 'fqn_7');
      const update = next();
      expect(update.request.method).toBe('PUT');
      expect(update.request.url).toBe(`${QUESTIONS}/fqn_7`);
      expect(update.request.body.options).toEqual(['Berlin', 'Paris', 'Rome', 'Lyon']);
      echo(update, 'fqn_7');
      nothingOut(); // added last, and it is last: no reorder
      expect(cardTexts()).toEqual(['One', 'Capital of France?']);
    }));

    it('adds a fill question with its accepted answers, add and remove included', fakeAsync(() => {
      load([]);
      buttonNamed('Add a fill in the blank', el).click();
      fixture.detectChanges();
      type('#q-text', 'The capital of France is ___');
      type('[aria-label="Accepted answer 1"]', ' Paris ');
      buttonNamed('addAdd an accepted answer', el).click();
      fixture.detectChanges();
      buttonNamed('addAdd an accepted answer', el).click();
      fixture.detectChanges();
      type('[aria-label="Accepted answer 2"]', 'paris');
      type('[aria-label="Accepted answer 3"]', 'oops');
      el.querySelector<HTMLButtonElement>('[aria-label="Remove accepted answer 3"]')!.click();
      fixture.detectChanges();
      tick(SAVE_DELAY_MS);
      const add = next();
      expect(add.request.body).toEqual({ kind: 'fill', text: 'The capital of France is ___', options: [], correctIndex: null, accepted: ['Paris', 'paris'], seconds: 20 });
      echo(add, 'fqn_1');
    }));

    it('adds a choice question of two answers: remove and Add answer are edits like typing, and a removed mark stops the save', fakeAsync(() => {
      load([]);
      addFromMenu('Choice');
      typeChoice('Pick two', ['a1', 'a2', 'a3', 'a4'], 1);
      const remove = (n: number): void => {
        el.querySelector<HTMLButtonElement>(`[aria-label="Remove answer ${n}"]`)!.click();
        fixture.detectChanges();
      };
      remove(4);
      remove(3);
      tick(SAVE_DELAY_MS);
      const add = next();
      expect(add.request.method).toBe('POST');
      expect(add.request.body).toEqual({ kind: 'choice', text: 'Pick two', options: ['a1', 'a2'], correctIndex: 1, accepted: [], seconds: 20 });
      echo(add, 'fqn_1');

      expect(el.querySelector('[aria-label^="Remove answer"]')).toBeNull();
      buttonNamed('addAdd answer', el).click();
      fixture.detectChanges();
      type('[aria-label="Answer 3"]', 'a3');
      tick(SAVE_DELAY_MS);
      const put = next();
      expect(put.request.method).toBe('PUT');
      expect(put.request.body.options).toEqual(['a1', 'a2', 'a3']);
      expect(put.request.body.correctIndex).toBe(1);
      echo(put, 'fqn_1');

      remove(2); // the marked one
      tick(SAVE_DELAY_MS);
      fixture.detectChanges();
      nothingOut();
      expect(cards()[0].querySelector('.card__note')!.textContent).toBe('This question needs one of its options marked as right.');
      expect(saveState()).toBe('1 not saved');

      el.querySelector<HTMLInputElement>('[aria-label="Answer 1 is right"]')!.click();
      fixture.detectChanges();
      tick(SAVE_DELAY_MS);
      const again = next();
      expect(again.request.method).toBe('PUT');
      expect(again.request.body.options).toEqual(['a1', 'a3']);
      expect(again.request.body.correctIndex).toBe(0);
      echo(again, 'fqn_1');
    }));

    it('a question made unfinished while its save waited is not sent when its turn comes', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      pick(1);
      const first = next();
      type('#q-text', 'Two!');
      tick(SAVE_DELAY_MS); // Two's save waits behind One's
      type('#q-text', '');
      echo(first, 'fqn_1');
      tick(SAVE_DELAY_MS);
      fixture.detectChanges();
      nothingOut();
      expect(saveState()).toBe('1 not saved');
    }));

    it('Retry all shows when more than one thing failed, and sends each again in page order', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      pick(1);
      fail(next(), 500);
      type('#q-text', 'Two!');
      expect(el.querySelector('.bar__retry-all')).toBeNull(); // one failure has its own Retry
      pick(0);
      fail(next(), 500);
      expect(saveState()).toBe('2 not saved');
      el.querySelector<HTMLButtonElement>('.bar__retry-all button')!.click();
      fixture.detectChanges();
      const a = next();
      expect(a.request.url).toBe(`${QUESTIONS}/fqn_1`);
      echo(a, 'fqn_1');
      const b = next();
      expect(b.request.url).toBe(`${QUESTIONS}/fqn_2`);
      echo(b, 'fqn_2');
      nothingOut();
      expect(el.querySelector('.bar__retry-all')).toBeNull();
      expect(saveState()).toBe('Saved');
    }));
  });

  describe('kind and time', () => {
    it('switching kind keeps the text, and switching back brings the answers back; only the kind shown is sent', fakeAsync(() => {
      load([choice('fqn_1', 'Pick one')]);
      el.querySelectorAll<HTMLInputElement>('input[name="question-kind"]')[1].click();
      fixture.detectChanges();
      expect(el.querySelector<HTMLTextAreaElement>('#q-text')!.value).toBe('Pick one');
      type('[aria-label="Accepted answer 1"]', 'one');
      tick(SAVE_DELAY_MS);
      const toFill = next();
      expect(toFill.request.body).toEqual({ kind: 'fill', text: 'Pick one', options: [], correctIndex: null, accepted: ['one'], seconds: 20 });
      echo(toFill, 'fqn_1');
      el.querySelectorAll<HTMLInputElement>('input[name="question-kind"]')[0].click();
      fixture.detectChanges();
      expect(Array.from(el.querySelectorAll<HTMLInputElement>('.answer__input')).map(i => i.value)).toEqual(['a', 'b', 'c', 'd']);
      expect(el.querySelector<HTMLInputElement>('[aria-label="Answer 2 is right"]')!.checked).toBeTrue();
      tick(SAVE_DELAY_MS);
      const back = next();
      expect(back.request.body).toEqual({ kind: 'choice', text: 'Pick one', options: ['a', 'b', 'c', 'd'], correctIndex: 1, accepted: [], seconds: 20 });
      echo(back, 'fqn_1');
    }));

    it('a quick pick sets the time; the box takes 5 to 120 and refuses the rest beside it, unsent', fakeAsync(() => {
      load([choice('fqn_1', 'Pick one')]);
      buttonNamed('60 s', el).click();
      fixture.detectChanges();
      expect(buttonNamed('60 s', el).getAttribute('aria-pressed')).toBe('true');
      tick(SAVE_DELAY_MS);
      const req = next();
      expect(req.request.body.seconds).toBe(60);
      echo(req, 'fqn_1');
      for (const bad of ['4', '121', '']) {
        type('#q-seconds', bad);
        tick(SAVE_DELAY_MS);
        fixture.detectChanges();
        nothingOut();
        expect(el.querySelector('#fault-seconds')!.textContent).withContext(bad).toBe('This question needs a time from 5 to 120 seconds.');
      }
      type('#q-seconds', '5');
      tick(SAVE_DELAY_MS);
      const five = next();
      expect(five.request.body.seconds).toBe(5);
      echo(five, 'fqn_1');
    }));
  });

  describe('order', () => {
    const three = (): FisherQuestion[] => [choice('fqn_1', 'One'), choice('fqn_2', 'Two'), choice('fqn_3', 'Three')];

    it('a drag by the handle moves the card at once and sends every saved id once', fakeAsync(() => {
      load(three());
      window.scrollTo(0, 0);
      const from = cards()[0].querySelector('.card__handle')!;
      const start = from.getBoundingClientRect();
      const end = cards()[2].getBoundingClientRect();
      // The list is a column on a wide screen and a strip on a narrow one: go to the middle of the third card, a little past it.
      const x = start.left + start.width / 2;
      const y = start.top + start.height / 2;
      const across = Math.abs(end.left - start.left) > Math.abs(end.top - start.top);
      const toX = across ? end.left + end.width / 2 + 2 : x;
      const toY = across ? y : end.top + end.height / 2 + 2;
      mouse(from, 'mousedown', x, y);
      for (let step = 1; step <= 10; step++) {
        mouse(document, 'mousemove', x + ((toX - x) * step) / 10, y + ((toY - y) * step) / 10);
        fixture.detectChanges();
      }
      mouse(document, 'mouseup', toX, toY);
      flush();
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['Two', 'Three', 'One']);
      const req = next();
      expect(req.request.method).toBe('PUT');
      expect(req.request.url).toBe(ORDER);
      expect(req.request.body).toEqual({ ids: ['fqn_2', 'fqn_3', 'fqn_1'] });
      ok(req, quizOf([choice('fqn_2', 'Two'), choice('fqn_3', 'Three'), choice('fqn_1', 'One')]));
      nothingOut();
    }));

    it('the arrow keys on a handle move the card one place and keep focus on it', fakeAsync(() => {
      load(three());
      const handle = cards()[0].querySelector<HTMLElement>('.card__handle')!;
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      flush();
      expect(cardTexts()).toEqual(['Two', 'One', 'Three']);
      const req = next();
      expect(req.request.body).toEqual({ ids: ['fqn_2', 'fqn_1', 'fqn_3'] });
      ok(req, quizOf([]));
    }));

    it('a refused reorder puts the old order back and says why', fakeAsync(() => {
      load(three());
      component.move(2, 0);
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['Three', 'One', 'Two']);
      fail(next(), 400, 'The new order must name every question of this quiz once. Reload the quiz and try again.');
      expect(cardTexts()).toEqual(['One', 'Two', 'Three']);
      expect(el.querySelector('.page-error')!.textContent).toContain('Reload the quiz and try again.');
      component.move(2, 0);
      fail(next(), 500);
      expect(el.querySelector('.page-error')!.textContent).toContain('Could not save the new order. The old order is back.');
    }));

    it('moves made while a reorder travels are sent after it, once, with the latest order', fakeAsync(() => {
      load(three());
      component.move(0, 1);
      const first = next();
      component.move(2, 0);
      component.move(1, 2);
      nothingOut();
      ok(first, quizOf([choice('fqn_2', 'Two'), choice('fqn_1', 'One'), choice('fqn_3', 'Three')]));
      const second = next();
      expect(second.request.body).toEqual({ ids: component.entries().map(e => e.id) });
      ok(second, quizOf([]));
      nothingOut();
    }));

    it('with an unsaved question, sends the saved ids alone in the page order; the unsaved one keeps its place', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      addFromMenu('Choice'); // [One, Two, new]
      component.move(2, 1); // [One, new, Two]: the saved order did not change
      fixture.detectChanges();
      nothingOut();
      component.move(2, 0); // [Two, One, new]
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['Two', 'One', 'No text yet']);
      const req = next();
      expect(req.request.body).toEqual({ ids: ['fqn_2', 'fqn_1'] });
      ok(req, quizOf([choice('fqn_2', 'Two'), choice('fqn_1', 'One')]));
      component.move(2, 1); // [Two, new, One]
      typeChoice('Middle');
      pick(0);
      echo(next(), 'fqn_3'); // the server puts it last
      const after = next();
      expect(after.request.url).toBe(ORDER);
      expect(after.request.body).toEqual({ ids: ['fqn_2', 'fqn_3', 'fqn_1'] });
      ok(after, quizOf([]));
      expect(cardTexts()).toEqual(['Two', 'Middle', 'One']);
    }));

    it('copies from the bank join the server order: a drag after them names the copies too', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('From game questions');
      answerBank([bankQuestion('rq_1', 'mod_a', 'Bank one')], [module('mod_a', 'Module A')]);
      document.querySelector<HTMLInputElement>('.picker__row input')!.click();
      fixture.detectChanges();
      buttonNamed('Copy 1 question').click();
      fixture.detectChanges();
      ok(next(), [choice('fqn_c', 'Bank one')], 201);
      nothingOut();
      component.move(1, 0);
      fixture.detectChanges();
      const order = next();
      expect(order.request.body).toEqual({ ids: ['fqn_c', 'fqn_1'] });
      ok(order, quizOf([]));
    }));
  });

  describe('duplicate and delete', () => {
    it('Duplicate puts the copy right under the original, chooses it, adds it, then reorders', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      buttonNamed('Duplicate', el).click();
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['One', 'One', 'Two']);
      expect(cards()[1].querySelector('.card__pick')!.getAttribute('aria-current')).toBe('true');
      const add = next();
      expect(add.request.method).toBe('POST');
      expect(add.request.body).toEqual({ kind: 'choice', text: 'One', options: ['a', 'b', 'c', 'd'], correctIndex: 1, accepted: [], seconds: 20 });
      echo(add, 'fqn_3');
      const order = next();
      expect(order.request.body).toEqual({ ids: ['fqn_1', 'fqn_3', 'fqn_2'] });
      ok(order, quizOf([]));
      nothingOut();
      expect(saveState()).toBe('Saved');
    }));

    it('Duplicate of a question changed but not yet sent sends the original first', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      buttonNamed('Duplicate', el).click();
      fixture.detectChanges();
      const original = next();
      expect(original.request.url).toBe(`${QUESTIONS}/fqn_1`);
      echo(original, 'fqn_1');
      const copy = next();
      expect(copy.request.method).toBe('POST');
      expect(copy.request.body.text).toBe('One!');
      echo(copy, 'fqn_2');
      nothingOut();
    }));

    it('Delete asks first, sends one DELETE, then drops the card and chooses the next one', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      openDelete();
      nothingOut();
      expect(document.querySelector('.dialog')!.textContent).toContain('One');
      confirmDelete();
      const req = next();
      expect(req.request.method).toBe('DELETE');
      expect(req.request.url).toBe(`${QUESTIONS}/fqn_1`);
      ok(req, null, 204);
      flush();
      expect(cardTexts()).toEqual(['Two']);
      expect(document.querySelector('.dialog')).toBeNull();
      expect(document.activeElement?.getAttribute('data-key')).toBe('fqn_2');
      expect(el.querySelector<HTMLTextAreaElement>('#q-text')!.value).toBe('Two');
    }));

    it('Cancel keeps the question; a 500 keeps it with the sentence; a 404 drops it', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      openDelete();
      buttonNamed('Cancel', document.querySelector('.dialog')!).click();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')).toBeNull();
      openDelete();
      confirmDelete();
      fail(next(), 500);
      expect(cardTexts()).toEqual(['One', 'Two']);
      expect(el.querySelector('.page-error')!.textContent).toContain('Could not delete the question. It is still in the list.');
      openDelete();
      confirmDelete();
      fail(next(), 404, 'That question is not in this quiz.');
      flush();
      expect(cardTexts()).toEqual(['Two']);
    }));

    it('a question never saved is deleted with no call; the last one gone shows the empty state', fakeAsync(() => {
      load([]);
      addFromMenu('Choice');
      type('#q-text', 'Half');
      openDelete();
      confirmDelete();
      flush();
      nothingOut();
      expect(cards().length).toBe(0);
      expect(el.querySelector('.empty')).not.toBeNull();
      expect(document.activeElement).toBe(el.querySelector('.empty textarea'));
    }));

    it('a delete racing its add ends with the question deleted on the server too', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('Choice');
      typeChoice('Racing');
      pick(0);
      const add = next(); // the add travels
      pick(1);
      openDelete();
      confirmDelete(); // no id yet: gone from the page at once
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['One']);
      echo(add, 'fqn_5');
      const del = next();
      expect(del.request.method).toBe('DELETE');
      expect(del.request.url).toBe(`${QUESTIONS}/fqn_5`);
      ok(del, null, 204);
      nothingOut();
    }));

    it('a delete before its add left sends nothing at all', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      pick(0);
      tick(SAVE_DELAY_MS);
      const busy = next(); // the update of One travels
      addFromMenu('Choice'); // sends One's update again? no: already travelling with the same text
      typeChoice('Waiting');
      pick(0); // the add waits behind the update
      pick(1);
      openDelete();
      confirmDelete();
      echo(busy, 'fqn_1');
      nothingOut();
      flush();
    }));

    it('the dialog closes at once; the card says Deleting… until its DELETE lands, and nothing waits on it', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      openDelete();
      confirmDelete();
      expect(document.querySelector('.dialog')).toBeNull();
      const del = next();
      expect(cards()[0].querySelector('.card__wait')!.textContent).toBe('Deleting…');
      expect(saveState()).toBe('Saving…');
      // Another question can be chosen, and its delete dialog opened and closed, meanwhile.
      pick(1);
      openDelete();
      expect(document.querySelector('.dialog')!.textContent).toContain('Two');
      buttonNamed('Cancel', document.querySelector('.dialog')!).click();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')).toBeNull();
      ok(del, null, 204);
      flush();
      expect(cardTexts()).toEqual(['Two']);
      nothingOut();
    }));

    it('in a full quiz, the DELETE of a question added after the page dropped it goes ahead of an add already waiting', fakeAsync(() => {
      load(many(49));
      addFromMenu('Choice');
      typeChoice('Racing');
      pick(0);
      const add = next(); // the 50th travels
      pick(49);
      openDelete();
      confirmDelete(); // no id yet: gone from the page at once
      expect(cards().length).toBe(49);
      addFromMenu('Choice');
      typeChoice('Second');
      pick(0); // the new 50th waits behind the first add
      echo(add, 'fqn_x');
      const del = next();
      expect(`${del.request.method} ${del.request.url}`).toBe(`DELETE ${QUESTIONS}/fqn_x`);
      ok(del, null, 204);
      const second = next();
      expect(second.request.method).toBe('POST');
      expect(second.request.body.text).toBe('Second');
      echo(second, 'fqn_y');
      nothingOut();
      flush();
    }));

    it('once a dropped question\'s DELETE lands, a later reorder never names it', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      addFromMenu('Choice');
      typeChoice('Racing');
      pick(0);
      const add = next();
      pick(2);
      openDelete();
      confirmDelete();
      echo(add, 'fqn_o');
      ok(next(), null, 204);
      nothingOut();
      component.move(1, 0);
      fixture.detectChanges();
      const order = next();
      expect(order.request.body).toEqual({ ids: ['fqn_2', 'fqn_1'] });
      ok(order, quizOf([]));
      flush();
    }));

    it('when that DELETE fails it says so, and a later reorder still names every id the server has', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      addFromMenu('Choice');
      typeChoice('Racing');
      pick(0);
      const add = next();
      pick(2);
      openDelete();
      confirmDelete();
      echo(add, 'fqn_o');
      fail(next(), 500);
      expect(el.querySelector('.page-error')!.textContent).toBe('A deleted question is still in the quiz on the server. Reload the page to see it.');
      nothingOut();
      component.move(1, 0);
      fixture.detectChanges();
      const order = next();
      expect(order.request.body).toEqual({ ids: ['fqn_2', 'fqn_1', 'fqn_o'] });
      ok(order, quizOf([]));
      // A reorder that lands, or another delete, does not take it away; only Dismiss does.
      expect(el.querySelector('.page-error')!.textContent).toBe('A deleted question is still in the quiz on the server. Reload the page to see it.');
      buttonNamed('Dismiss', el).click();
      fixture.detectChanges();
      expect(el.querySelector('.page-error')).toBeNull();
      flush();
    }));
  });

  describe('the title', () => {
    function rename(value: string): void {
      const input = el.querySelector<HTMLInputElement>('#quiz-title')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    it('renames with one PUT of the trimmed title, and sends nothing when unchanged', () => {
      load();
      rename(' Sea life ');
      nothingOut();
      rename('  Rivers ');
      const req = httpMock.expectOne(QUIZ_URL);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ title: 'Rivers' });
      ok(req, quizOf([], 'Rivers'));
      expect(el.querySelector<HTMLInputElement>('#quiz-title')!.value).toBe('Rivers');
      expect(component.title()).toBe('Rivers');
    });

    it('refuses a blank title and 101 characters before sending; takes 100', () => {
      load();
      rename('   ');
      nothingOut();
      expect(el.querySelector('#title-error')!.textContent).toBe('A quiz needs a title.');
      rename('x'.repeat(101));
      nothingOut();
      expect(el.querySelector('#title-error')!.textContent).toBe('A quiz title is at most 100 characters.');
      rename('x'.repeat(100));
      ok(httpMock.expectOne(QUIZ_URL), quizOf([], 'x'.repeat(100)));
      expect(el.querySelector('#title-error')).toBeNull();
    });

    it('shows the sentence of a refusal, and its own on a 500; the field keeps what was typed', () => {
      load();
      rename('Rivers');
      fail(httpMock.expectOne(QUIZ_URL), 403, TEACHER_ONLY);
      expect(el.querySelector('#title-error')!.textContent).toBe(TEACHER_ONLY);
      rename('Rivers');
      fail(httpMock.expectOne(QUIZ_URL), 500);
      expect(el.querySelector('#title-error')!.textContent).toBe('Could not rename the quiz. Check the connection and retry.');
      expect(el.querySelector<HTMLInputElement>('#quiz-title')!.value).toBe('Rivers');
      expect(component.title()).toBe('Sea life');
    });

    function typeTitle(value: string): HTMLInputElement {
      const input = el.querySelector<HTMLInputElement>('#quiz-title')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      return input;
    }

    function commit(input: HTMLInputElement): void {
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    it('is sent 800 ms after the last keystroke with no change event, and shows as saving meanwhile', fakeAsync(() => {
      load();
      typeTitle('Riv');
      tick(400);
      typeTitle('Rivers');
      expect(saveState()).toBe('Saving…');
      tick(SAVE_DELAY_MS - 1);
      nothingOut();
      tick(1);
      const req = next();
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ title: 'Rivers' });
      ok(req, quizOf([], 'Rivers'));
      expect(saveState()).toBe('Saved');
    }));

    it('a blank title shows its fault after the pause, counts as not saved, and is never sent', fakeAsync(() => {
      load();
      typeTitle('  ');
      expect(el.querySelector('#title-error')).toBeNull();
      tick(SAVE_DELAY_MS);
      fixture.detectChanges();
      nothingOut();
      expect(el.querySelector('#title-error')!.textContent).toBe('A quiz needs a title.');
      expect(saveState()).toBe('1 not saved');
    }));

    it('a refused rename shows its sentence and a Retry, counts as not saved, never retries by itself, and leaving asks', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      commit(typeTitle('Rivers'));
      fail(next(), 403, TEACHER_ONLY);
      expect(el.querySelector('#title-error')!.textContent).toBe(TEACHER_ONLY);
      expect(saveState()).toBe('1 not saved');
      tick(60_000);
      nothingOut();
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      nothingOut();
      expect(answer).toBeUndefined();
      expect(document.querySelector('.dialog')!.textContent).toContain('The quiz title is not saved.');
      component.answerLeave(false);
      flushMicrotasks();
      fixture.detectChanges();
      expect(answer).toBeFalse();
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      const again = next();
      expect(again.request.body).toEqual({ title: 'Rivers' });
      ok(again, quizOf([], 'Rivers'));
      expect(el.querySelector('#title-error')).toBeNull();
      expect(saveState()).toBe('Saved');
      flush();
    }));

    it('a rename that fails while leaving waits keeps the page, with no question; Done again asks', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      typeTitle('Rivers');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fail(next(), 500);
      flushMicrotasks();
      expect(answer).toBeFalse();
      expect(component.leaveAsk()).toBeFalse();
      expect(el.querySelector('#title-error')!.textContent).toBe('Could not rename the quiz. Check the connection and retry.');
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      nothingOut();
      expect(document.querySelector('.dialog')!.textContent).toContain('The quiz title is not saved.');
      component.answerLeave(true);
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('typed and left before the pause: leaving sends it at once and goes when it lands', fakeAsync(() => {
      load();
      typeTitle('Rivers');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      const req = next();
      expect(req.request.body).toEqual({ title: 'Rivers' });
      expect(answer).toBeUndefined();
      ok(req, quizOf([], 'Rivers'));
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('renamed again twice while one travels: the newest title is sent after it lands, once', fakeAsync(() => {
      load([], 'A');
      commit(typeTitle('B'));
      const first = next();
      expect(first.request.body).toEqual({ title: 'B' });
      commit(typeTitle('C')); // waits
      commit(typeTitle('A')); // the newest, back to the first title
      ok(first, quizOf([], 'B'));
      const second = next();
      expect(second.request.body).toEqual({ title: 'A' });
      ok(second, quizOf([], 'A'));
      nothingOut();
      expect(saveState()).toBe('Saved');
      flush();
    }));
  });

  describe('the limit of 50', () => {
    it('counts unsaved questions: at 50 the Add button and Duplicate are off and the picker has no place', fakeAsync(() => {
      load(many(49));
      addFromMenu('Choice');
      expect(el.querySelector('.bar__count')!.textContent!.trim()).toBe('50 of 50');
      expect(el.querySelector<HTMLButtonElement>('.add__toggle')!.disabled).toBeTrue();
      expect(el.textContent).toContain('The quiz is full.');
      expect(el.querySelector('lib-button button')).toBeTruthy();
      const dup = buttonNamed('Duplicate', el);
      expect(dup.disabled).toBeTrue();
      component.duplicate();
      component.add('choice');
      fixture.detectChanges();
      expect(cards().length).toBe(50);
      component.add('bank');
      fixture.detectChanges();
      answerBank([bankQuestion('rq_1', 'mod_a', 'One')], [module('mod_a', 'A')]);
      expect(document.querySelector('.picker__left')!.textContent).toContain('0 places left');
      expect(document.querySelector<HTMLInputElement>('.picker__row input')!.disabled).toBeTrue();
      nothingOut();
    }));

    it('shows the count and, when full, says so beside the grey Add and Fast Create, at every width', () => {
      load(many(50));
      const shown = (selector: string): boolean => {
        const node = el.querySelector<HTMLElement>(selector);
        return !!node && getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width > 0;
      };
      expect(shown('.bar__count')).toBeTrue();
      expect(el.querySelector('.bar__count')!.textContent!.trim()).toBe('50 of 50');
      expect(shown('.add__full')).toBeTrue();
      expect(el.querySelector('.add__full')!.textContent!.trim()).toBe('The quiz is full.');
      expect(el.querySelector<HTMLButtonElement>('.add__toggle')!.disabled).toBeTrue();
      expect(el.querySelector<HTMLButtonElement>('.add__fast')!.disabled).toBeTrue();
      expect(el.querySelector('.add__fast')!.getAttribute('aria-describedby')).toBe('add-full');
    });
  });

  describe('on a phone', () => {
    it('every touch target is at least 44 by 44 under 768 px', fakeAsync(() => {
      if (!matchMedia('(max-width: 768px)').matches) {
        pending('the test page is wider than 768 px');
        return;
      }
      load([choice('fqn_1', 'One', { options: ['a', 'b', 'c'], correctIndex: 0 }), fill('fqn_2', 'A ___')]);
      type('#q-text', 'One!');
      tick(SAVE_DELAY_MS);
      fail(next(), 500); // shows Retry
      el.querySelector<HTMLButtonElement>('.add__toggle')!.click();
      fixture.detectChanges();
      const small = (selectors: string[]): string[] => selectors.flatMap(sel => {
        const nodes = Array.from(el.querySelectorAll<HTMLElement>(sel));
        if (nodes.length === 0) return [`${sel}: none on the page`];
        return nodes.map(n => n.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44)
          .map(r => `${sel}: ${Math.round(r.width)} by ${Math.round(r.height)}`);
      });
      expect(small(['.bar__back', '#quiz-title', '.card__handle', '.card__pick', '.add__toggle', '.add__fast', '.add__item', '.answer__mark',
        '.answer__input', '.answer .answer__remove', '.answers__add', '.kind', '.pick', '#q-seconds', '.delete button', '.failed__retry button', 'lib-button button'])).toEqual([]);
      pick(1);
      expect(small(['.accepted__input', '.accepted__add', '.accepted__remove'])).toEqual([]);
    }));
  });

  describe('leaving', () => {
    it('sends what can be sent, waits for it, and leaves without asking when all is saved', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      const req = next(); // sent at once, not after the delay
      expect(answer).toBeUndefined();
      echo(req, 'fqn_1');
      flushMicrotasks();
      expect(answer).toBeTrue();
      expect(component.leaveAsk()).toBeFalse();
      flush();
    }));

    it('asks once when a question is unfinished; Stay keeps the page, Leave lets it go', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('Choice');
      type('#q-text', 'Half');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      nothingOut();
      expect(document.querySelector('.dialog')!.textContent).toContain('1 question is not saved.');
      buttonNamed('Stay', document.querySelector('.dialog')!).click();
      flushMicrotasks();
      fixture.detectChanges();
      expect(answer).toBeFalse();
      expect(document.querySelector('.dialog')).toBeNull();
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      buttonNamed('Leave', document.querySelector('.dialog')!).click();
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('a save that fails while leaving waits keeps the page, with no question; Done again asks', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fail(next(), 500);
      flushMicrotasks();
      expect(answer).toBeFalse();
      expect(component.leaveAsk()).toBeFalse();
      expect(saveState()).toBe('1 not saved');
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      nothingOut();
      expect(component.leaveAsk()).toBeTrue();
      component.answerLeave(true);
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('a delete that fails while leaving waits keeps the page with its sentence; Done again leaves', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      openDelete();
      confirmDelete();
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      const del = next();
      expect(del.request.method).toBe('DELETE');
      fail(del, 500);
      flushMicrotasks();
      fixture.detectChanges();
      expect(answer).toBeFalse();
      expect(component.leaveAsk()).toBeFalse();
      expect(el.querySelector('.page-error')!.textContent).toBe('Could not delete the question. It is still in the list.');
      expect(cardTexts()).toEqual(['One', 'Two']);
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      nothingOut();
      expect(answer).toBeTrue();
      flush();
    }));

    it('a save that fails for a question whose confirmed DELETE waits does not keep the page', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openDelete();
      confirmDelete(); // One's DELETE waits behind its own save
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fail(save, 500);
      const del = next();
      expect(`${del.request.method} ${del.request.url}`).toBe(`DELETE ${QUESTIONS}/fqn_1`);
      ok(del, null, 204);
      flushMicrotasks();
      expect(cardTexts()).toEqual(['Two']);
      expect(component.leaveAsk()).toBeFalse();
      expect(answer).toBeTrue();
      flush();
    }));

    it('a reorder that fails while leaving waits keeps the page too', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      component.move(1, 0);
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fail(next(), 500);
      flushMicrotasks();
      expect(answer).toBeFalse();
      expect(el.querySelector('.page-error')!.textContent).toBe('Could not save the new order. The old order is back.');
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('on closing the tab, sends what it can and asks the browser to warn while anything is not saved', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      // Karma's own window.onbeforeunload reports any unload as a reload: set it aside while a real event is sent.
      const karma = window.onbeforeunload;
      window.onbeforeunload = null;
      const unload = (): Event => {
        const e = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(e);
        return e;
      };
      try {
      expect(unload().defaultPrevented).toBeFalse();
      type('#q-text', 'One!');
      expect(unload().defaultPrevented).toBeTrue();
      echo(next(), 'fqn_1'); // sent at once
      expect(unload().defaultPrevented).toBeFalse();
      } finally {
        window.onbeforeunload = karma;
      }
      flush();
    }));

    it('a call that never answers: leaving waits 8 seconds, then asks, saying saving has not finished', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      const stuck = next();
      tick(LEAVE_WAIT_MS - 1);
      fixture.detectChanges();
      expect(component.leaveAsk()).toBeFalse();
      tick(1);
      flushMicrotasks();
      fixture.detectChanges();
      expect(component.leaveAsk()).toBeTrue();
      expect(document.querySelector('.dialog')!.textContent).toContain('Saving has not finished');
      buttonNamed('Leave', document.querySelector('.dialog')!).click();
      flushMicrotasks();
      expect(answer).toBeTrue();
      echo(stuck, 'fqn_1');
      flush();
    }));

    it('Done pressed again while leaving waits: the first wait still ends at 8 s, and one dialog answers both', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      let first: boolean | undefined;
      let second: boolean | undefined;
      component.canLeave().then(a => (first = a));
      flushMicrotasks();
      const stuck = next();
      tick(LEAVE_WAIT_MS / 2);
      component.canLeave().then(a => (second = a));
      tick(LEAVE_WAIT_MS / 2);
      flushMicrotasks();
      fixture.detectChanges();
      expect(component.leaveAsk()).toBeTrue();
      tick(LEAVE_WAIT_MS / 2);
      flushMicrotasks();
      fixture.detectChanges();
      expect(first).toBeFalse(); // its question was taken over by the second
      expect(document.querySelectorAll('.dialog').length).toBe(1);
      component.answerLeave(true);
      flushMicrotasks();
      expect(second).toBeTrue();
      echo(stuck, 'fqn_1');
      flush();
    }));

    it('on closing the tab, warns while a call is out even when every question is saved', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      component.move(1, 0);
      const order = next();
      const karma = window.onbeforeunload;
      window.onbeforeunload = null;
      const unload = (): boolean => {
        const e = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      };
      try {
        expect(unload()).toBeTrue();
        ok(order, quizOf([choice('fqn_2', 'Two'), choice('fqn_1', 'One')]));
        expect(unload()).toBeFalse();
      } finally {
        window.onbeforeunload = karma;
      }
      flush();
    }));

    it('once the page is gone nothing more is sent: no save waiting in the queue, no save on a timer', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two')]);
      type('#q-text', 'One!');
      pick(1);
      const first = next();
      type('#q-text', 'Two!');
      pick(0); // Two's save waits
      type('#q-text', 'One!!'); // One's timer runs
      fixture.destroy();
      first.flush(asSaved('fqn_1', first.request.body));
      tick(SAVE_DELAY_MS * 2);
      nothingOut();
    }));

    it('a delete confirmed before the page is gone is still sent after it, ahead of nothing else; its answer touches nothing', fakeAsync(() => {
      load([choice('fqn_1', 'One'), choice('fqn_2', 'Two'), choice('fqn_3', 'Three')]);
      type('#q-text', 'One!');
      pick(1);
      const save = next(); // One travels
      type('#q-text', 'Two!');
      pick(2); // Two's save waits
      openDelete();
      confirmDelete(); // Three's DELETE waits behind it
      fixture.destroy();
      save.flush(asSaved('fqn_1', save.request.body));
      const del = next();
      expect(`${del.request.method} ${del.request.url}`).toBe(`DELETE ${QUESTIONS}/fqn_3`);
      del.flush(null, { status: 204, statusText: 'No Content' });
      tick(SAVE_DELAY_MS * 2);
      nothingOut(); // Two's save was dropped, and no reorder follows
      expect(component.entries().map(e => e.id)).toEqual(['fqn_1', 'fqn_2', 'fqn_3']);
      expect(component.entries()[0].saved).not.toContain('One!');
    }));

    it('a question deleted while its add travels, then left after the 8 s ask: its DELETE is still sent once the page is gone', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      addFromMenu('Choice');
      typeChoice('Racing');
      tick(SAVE_DELAY_MS);
      const add = next();
      openDelete();
      confirmDelete(); // never saved: it goes from the page at once, with no call
      expect(cards().length).toBe(1);
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      tick(LEAVE_WAIT_MS);
      flushMicrotasks();
      expect(component.leaveAsk()).toBeTrue();
      component.answerLeave(true);
      flushMicrotasks();
      expect(answer).toBeTrue();
      fixture.destroy();
      add.flush(asSaved('fqn_o', add.request.body), { status: 201, statusText: 'Created' });
      const del = next();
      expect(`${del.request.method} ${del.request.url}`).toBe(`DELETE ${QUESTIONS}/fqn_o`);
      del.flush(null, { status: 204, statusText: 'No Content' });
      nothingOut(); // no reorder
    }));

    it('a page gone while leaving waits leaves no timer behind, and its late answer asks nothing', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      type('#q-text', 'One!');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      const late = next();
      fixture.destroy();
      expect(flush()).toBe(0); // no 8 s wait left to run
      late.flush(asSaved('fqn_1', late.request.body));
      flushMicrotasks();
      expect(answer).toBeTrue();
      expect(component.leaveAsk()).toBeFalse();
      expect(component.stuck()).toBeFalse();
    }));
  });

  describe('the picker over the game questions', () => {
    function openPicker(bank: RaceQuestionResponse[], modules = [module('mod_a', 'Module A'), module('mod_b', 'Module B')]): void {
      addFromMenu('From game questions');
      answerBank(bank, modules);
    }

    function rows(): HTMLElement[] {
      return Array.from(document.querySelectorAll<HTMLElement>('.picker__row'));
    }

    function box(i: number): HTMLInputElement {
      return rows()[i].querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    }

    function tickBox(i: number): void {
      box(i).click();
      fixture.detectChanges();
    }

    it('greys only a bank question with more than four options, with its reason tied to the box', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      answerBank([
        bankQuestion('rq_1', 'mod_a', 'Good one'),
        bankQuestion('rq_2', 'mod_a', 'Three only', ['x', 'y', 'z']),
        bankQuestion('rq_3', 'mod_a', 'Six', ['1', '2', '3', '4', '5', '6']),
        bankQuestion('rq_4', 'mod_a', 'Two', ['x', 'y']),
      ]);
      expect(rows().map(r => r.classList.contains('picker__row--grey'))).toEqual([false, false, true, false]);
      expect(document.getElementById(box(2).getAttribute('aria-describedby')!)!.textContent).toBe('Has 6 options. A quiz question takes 2 to 4.');
      expect(rows()[2].querySelector('.picker__why')!.textContent).toBe('Has 6 options. A quiz question takes 2 to 4.');
      tickBox(2);
      expect(component.picked()).toEqual([]);
      tickBox(1);
      expect(component.picked()).toEqual(['rq_2']);
    });

    it('copies in the order ticked through the queue, behind a save in flight; the copies land last', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      type('#q-text', 'Existing!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First'), bankQuestion('rq_2', 'mod_a', 'Second')]);
      tickBox(0);
      expect(document.querySelector('.picker__left')!.textContent).toContain('49 places left in this quiz. 1 picked.');
      buttonNamed('Copy 1 question')!.click();
      fixture.detectChanges();
      nothingOut(); // waits behind the save
      echo(save, 'fqn_1');
      const copy = next();
      expect(copy.request.method).toBe('POST');
      expect(copy.request.url).toBe(COPY);
      expect(copy.request.body).toEqual({ bankQuestionIds: ['rq_1'] });
      ok(copy, [choice('fqn_2', 'First')], 201);
      expect(cardTexts()).toEqual(['Existing!', 'First']);
      expect(document.querySelector('.side-sheet')).toBeNull();
      nothingOut();
      expect(saveState()).toBe('Saved');
    }));

    it('counts unsaved questions in the places left, and ticks stop there', () => {
      load(many(47));
      component.add('choice');
      fixture.detectChanges();
      openPicker([bankQuestion('rq_1', 'mod_a', 'One'), bankQuestion('rq_2', 'mod_a', 'Two'), bankQuestion('rq_3', 'mod_a', 'Three')]);
      expect(document.querySelector('.picker__left')!.textContent).toContain('2 places left in this quiz. 0 picked.');
      tickBox(0);
      tickBox(1);
      expect(box(2).disabled).toBeTrue();
      tickBox(2);
      expect(component.picked()).toEqual(['rq_1', 'rq_2']);
    });

    it('shows the server sentence of a refused copy, its own on a 500, and reads the bank again on a 404', () => {
      load([choice('fqn_1', 'Existing')]);
      openPicker([bankQuestion('rq_1', 'mod_a', 'One'), bankQuestion('rq_2', 'mod_a', 'Two')]);
      tickBox(0);
      const copy = (): void => { buttonNamed('Copy 1 question')!.click(); fixture.detectChanges(); };
      copy();
      fail(httpMock.expectOne(COPY), 403, TEACHER_ONLY);
      expect(document.querySelector('.sheet__error')!.textContent).toBe(TEACHER_ONLY);
      copy();
      fail(httpMock.expectOne(COPY), 500);
      expect(document.querySelector('.sheet__error')!.textContent).toBe('Could not copy the questions. Check the connection and retry.');
      expect(cardTexts()).toEqual(['Existing']);
      copy();
      fail(httpMock.expectOne(COPY), 404, 'A picked question is not in this course\'s game questions.');
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 1, modules: [{ moduleId: 'mod_a', count: 1 }] });
      bankPage(undefined, 'mod_a').flush({ items: [bankQuestion('rq_2', 'mod_a', 'Two')], nextCursor: null });
      fixture.detectChanges();
      expect(rows().length).toBe(1);
      expect(component.picked()).toEqual([]);
      expect(document.querySelector('.sheet__error')!.textContent).toContain('A picked question is not in this course');
      expect(document.querySelector('.sheet__error')!.textContent).toContain('Your ticks were cleared');
    });

    it('shows each module with its count, and asks for the first 20 of the module chosen', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B'), module('mod_c', 'Module C')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 5, modules: [{ moduleId: 'mod_b', count: 5 }] });
      const first = bankPage(undefined, 'mod_b');
      expect(first.request.params.get('moduleId')).toBe('mod_b');
      first.flush({ items: [bankQuestion('rq_1', 'mod_b', 'One')], nextCursor: null });
      fixture.detectChanges();
      const options = Array.from(document.querySelectorAll<HTMLOptionElement>('#bank-module option')).map(o => o.textContent!.trim());
      expect(options).toEqual(['Module A · 0', 'Module B · 5', 'Module C · 0']);
      expect(document.querySelector<HTMLSelectElement>('#bank-module')!.value).toBe('mod_b');
      expect(rows().length).toBe(1);
    });

    it('Load more sends the cursor and appends; it is gone when no next cursor is left', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 3, modules: [{ moduleId: 'mod_a', count: 3 }] });
      bankPage(undefined, 'mod_a').flush({ items: [bankQuestion('rq_1', 'mod_a', 'One'), bankQuestion('rq_2', 'mod_a', 'Two')], nextCursor: 'c1' });
      fixture.detectChanges();
      expect(buttonNamed('Load more')).toBeTruthy();
      buttonNamed('Load more').click();
      fixture.detectChanges();
      bankPage('c1', 'mod_a').flush({ items: [bankQuestion('rq_3', 'mod_a', 'Three')], nextCursor: null });
      fixture.detectChanges();
      expect(rows().map(r => r.textContent!.trim())).toEqual(['One', 'Two', 'Three']);
      expect(buttonNamed('Load more')).toBeUndefined();
    });

    it('keeps ticks across Load more and across modules, shows the total, and the copy sends them all', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 3, modules: [{ moduleId: 'mod_a', count: 2 }, { moduleId: 'mod_b', count: 1 }] });
      bankPage(undefined, 'mod_a').flush({ items: [bankQuestion('rq_1', 'mod_a', 'One')], nextCursor: 'c1' });
      fixture.detectChanges();
      tickBox(0);
      buttonNamed('Load more').click();
      bankPage('c1', 'mod_a').flush({ items: [bankQuestion('rq_2', 'mod_a', 'Two')], nextCursor: null });
      fixture.detectChanges();
      expect(box(0).checked).toBeTrue();
      tickBox(1);
      const select = document.querySelector<HTMLSelectElement>('#bank-module')!;
      select.value = 'mod_b';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      bankPage(undefined, 'mod_b').flush({ items: [bankQuestion('rq_3', 'mod_b', 'Three')], nextCursor: null });
      fixture.detectChanges();
      expect(box(0).checked).toBeFalse();
      tickBox(0);
      expect(document.querySelector('.picker__left')!.textContent).toContain('3 picked');
      select.value = 'mod_a';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      bankPage(undefined, 'mod_a').flush({ items: [bankQuestion('rq_1', 'mod_a', 'One')], nextCursor: 'c1' });
      fixture.detectChanges();
      expect(box(0).checked).toBeTrue();
      expect(document.querySelector('.picker__left')!.textContent).toContain('3 picked');
      buttonNamed('Copy 3 questions').click();
      fixture.detectChanges();
      const copy = httpMock.expectOne(COPY);
      expect(copy.request.body).toEqual({ bankQuestionIds: ['rq_1', 'rq_2', 'rq_3'] });
      copy.flush([], { status: 201, statusText: 'Created' });
    });

    it('the total ticked, out of sight or not, counts against the places left', () => {
      load(many(48));
      component.add('bank');
      fixture.detectChanges();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 3, modules: [{ moduleId: 'mod_a', count: 2 }, { moduleId: 'mod_b', count: 1 }] });
      bankPage(undefined, 'mod_a').flush({ items: [bankQuestion('rq_1', 'mod_a', 'One'), bankQuestion('rq_2', 'mod_a', 'Two')], nextCursor: null });
      fixture.detectChanges();
      tickBox(0);
      tickBox(1);
      const select = document.querySelector<HTMLSelectElement>('#bank-module')!;
      select.value = 'mod_b';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      bankPage(undefined, 'mod_b').flush({ items: [bankQuestion('rq_3', 'mod_b', 'Three')], nextCursor: null });
      fixture.detectChanges();
      expect(box(0).disabled).toBeTrue();
    });

    it('drops the answer of a module left before it landed', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 2, modules: [{ moduleId: 'mod_a', count: 1 }, { moduleId: 'mod_b', count: 1 }] });
      const slow = bankPage(undefined, 'mod_a');
      fixture.detectChanges();
      component.pickBankModule('mod_b');
      fixture.detectChanges();
      const quick = bankPage(undefined, 'mod_b');
      quick.flush({ items: [bankQuestion('rq_3', 'mod_b', 'Three')], nextCursor: null });
      fixture.detectChanges();
      slow.flush({ items: [bankQuestion('rq_1', 'mod_a', 'One')], nextCursor: 'late' });
      fixture.detectChanges();
      expect(rows().map(r => r.textContent!.trim())).toEqual(['Three']);
      expect(buttonNamed('Load more')).toBeUndefined();
    });

    it('shows a failed load of the bank with Retry', () => {
      load([]);
      component.add('bank');
      fixture.detectChanges();
      fail(httpMock.expectOne(MODULES_URL), 403, TEACHER_ONLY);
      httpMock.match(COUNTS_URL);
      expect(document.querySelector('.sheet__error')!.textContent).toContain('Only a teacher');
      buttonNamed('Retry')!.click();
      fixture.detectChanges();
      fail(httpMock.expectOne(MODULES_URL), 500);
      httpMock.match(COUNTS_URL);
      expect(document.querySelector('.sheet__error')!.textContent).toBe('Could not load the game questions. Check the connection and retry.');
    });

    it('a copy that fails once its sheet is closed shows on the page with how many were not copied, and holds leaving until dismissed', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      type('#q-text', 'Existing!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First'), bankQuestion('rq_2', 'mod_a', 'Second')]);
      tickBox(0);
      tickBox(1);
      buttonNamed('Copy 2 questions').click();
      fixture.detectChanges();
      buttonNamed('Cancel', document.querySelector('.side-sheet')!).click();
      fixture.detectChanges();
      echo(save, 'fqn_1');
      fail(next(), 404, 'A picked question is not in this course\'s game questions.');
      nothingOut(); // the bank is not read again for a closed sheet
      expect(document.querySelector('.side-sheet')).toBeNull();
      expect(el.querySelector('.page-error')!.textContent)
        .toBe('A picked question is not in this course\'s game questions. 2 questions were not copied.');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')!.textContent).toContain('2 game questions were not copied.');
      component.answerLeave(false);
      flushMicrotasks();
      expect(answer).toBeFalse();
      buttonNamed('Dismiss', el).click();
      fixture.detectChanges();
      expect(el.querySelector('.page-error')).toBeNull();
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('a copy that fails while leaving waits keeps the page; Done again asks, naming what was not copied', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      openPicker([bankQuestion('rq_1', 'mod_a', 'First')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      component.closePicker();
      fixture.detectChanges();
      const copy = next();
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fail(copy, 500);
      flushMicrotasks();
      expect(answer).toBeFalse();
      expect(component.leaveAsk()).toBeFalse();
      expect(el.querySelector('.page-error')!.textContent).toBe('Could not copy the questions. Check the connection and retry. 1 question was not copied.');
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')!.textContent).toContain('1 game question was not copied.');
      component.answerLeave(true);
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('closing the tab warns on a failed copy and on text left in Fast Create, and not once both are gone', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      const warns = (): boolean => {
        const e = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
        component.onBeforeUnload(e);
        return e.defaultPrevented;
      };
      expect(warns()).toBeFalse();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      component.closePicker();
      fixture.detectChanges();
      fail(next(), 500);
      expect(warns()).toBeTrue();
      buttonNamed('Dismiss', el).click();
      fixture.detectChanges();
      expect(warns()).toBeFalse();
      component.setPaste('Notes for later');
      expect(warns()).toBeTrue();
      component.clearPaste();
      expect(warns()).toBeFalse();
    }));

    it('copying again takes the last failure away', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      type('#q-text', 'Existing!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      component.closePicker();
      fixture.detectChanges();
      echo(save, 'fqn_1');
      fail(next(), 500);
      expect(el.querySelector('.page-error')!.textContent).toBe('Could not copy the questions. Check the connection and retry. 1 question was not copied.');
      openPicker([bankQuestion('rq_1', 'mod_a', 'First')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      fixture.detectChanges();
      expect(el.querySelector('.page-error')).toBeNull();
      ok(next(), [choice('fqn_2', 'First')], 201);
      expect(cardTexts()).toEqual(['Existing!', 'First']);
      expect(component.notCopied()).toBe(0);
    }));

    it('a copy that lands does not close a sheet opened again since', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      type('#q-text', 'Existing!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First'), bankQuestion('rq_2', 'mod_a', 'Second')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      component.closePicker();
      fixture.detectChanges();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First'), bankQuestion('rq_2', 'mod_a', 'Second')]);
      echo(save, 'fqn_1');
      ok(next(), [choice('fqn_2', 'First')], 201);
      expect(document.querySelector('.side-sheet')).not.toBeNull();
      expect(component.pickerOpen()).toBeTrue();
      expect(cardTexts()).toEqual(['Existing!', 'First']);
    }));

    it('closes while its copy waits; the copy still lands and its questions show', fakeAsync(() => {
      load([choice('fqn_1', 'Existing')]);
      type('#q-text', 'Existing!');
      tick(SAVE_DELAY_MS);
      const save = next();
      openPicker([bankQuestion('rq_1', 'mod_a', 'First')]);
      tickBox(0);
      buttonNamed('Copy 1 question').click();
      fixture.detectChanges();
      buttonNamed('Cancel', document.querySelector('.side-sheet')!).click();
      fixture.detectChanges();
      expect(document.querySelector('.side-sheet')).toBeNull();
      echo(save, 'fqn_1');
      ok(next(), [choice('fqn_2', 'First')], 201);
      expect(cardTexts()).toEqual(['Existing!', 'First']);
      nothingOut();
    }));
  });

  describe('Fast Create', () => {
    const PASTE = [
      '1. Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid',
      '2. No mark?\na) w\nb) x\nc) y\nd) z',
      '3. The capital of Vietnam is ___.\n= Hà Nội | Ha Noi',
      '4. Six options\n*a) 1\nb) 2\nc) 3\nd) 4\ne) 5\nf) 6',
    ].join('\n\n');

    function paste(text: string, root: ParentNode = document): void {
      const box = root.querySelector<HTMLTextAreaElement>('app-fisher-fast-create textarea')!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function addButton(root: ParentNode = document): HTMLButtonElement {
      return Array.from(root.querySelectorAll<HTMLButtonElement>('app-fisher-fast-create button')).find(b => b.textContent!.trim().startsWith('Add'))!;
    }

    function openFast(): void {
      el.querySelector<HTMLButtonElement>('.add__fast')!.click();
      fixture.detectChanges();
    }

    it('opens from the button beside Add; the Add says how many it will add', () => {
      load([choice('fqn_1', 'One')]);
      openFast();
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.textContent).toContain('Fast Create');
      expect(addButton(sheet).disabled).toBeTrue();
      paste(PASTE, sheet);
      expect(addButton(sheet).textContent!.trim()).toBe('Add 3 questions');
    });

    it('adds both kinds at the end in paste order, chooses the first, and sends them one at a time in that order', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      openFast();
      paste(PASTE);
      addButton().click();
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['One', 'Capital of France?', 'The capital of Vietnam is ___.', 'Six options']);
      expect(cards()[1].querySelector('.card__pick')!.getAttribute('aria-current')).toBe('true');
      expect(saveState()).toBe('Saving… 3 to go');
      const first = next();
      expect(first.request.method).toBe('POST');
      expect(first.request.body).toEqual({ kind: 'choice', text: 'Capital of France?', options: ['Berlin', 'Paris', 'Rome', 'Madrid'], correctIndex: 1, accepted: [], seconds: 20 });
      echo(first, 'fqn_2');
      const second = next();
      expect(second.request.body).toEqual({ kind: 'fill', text: 'The capital of Vietnam is ___.', options: [], correctIndex: null, accepted: ['Hà Nội', 'Ha Noi'], seconds: 20 });
      echo(second, 'fqn_3');
      const third = next();
      expect(third.request.body.options).toEqual(['1', '2', '3', '4']);
      echo(third, 'fqn_4');
      nothingOut(); // all landed last, where the page has them
      expect(saveState()).toBe('Saved');
      // The refused one stays in the box, renumbered, with its reason; the cut is said too.
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('1. No mark?\na) w\nb) x\nc) y\nd) z');
      expect(Array.from(sheet.querySelectorAll('.fast__warning')).map(w => w.textContent!.trim())).toEqual([
        'Question 1 in the box: It has no right answer marked with *.',
        '1 question had more than 4 options; only the first 4 are kept.',
      ]);
      expect(sheet.querySelector('.fast__status')!.textContent!.trim()).toBe('Added 3 questions.');
    }));

    it('closes the sheet when everything was added', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      openFast();
      paste('1. A ___.\n= a');
      addButton().click();
      fixture.detectChanges();
      expect(document.querySelector('.side-sheet')).toBeNull();
      echo(next(), 'fqn_2');
    }));

    it('a failed add in the middle stays Not saved with Retry; the rest go on', fakeAsync(() => {
      load([]);
      paste('1. One ___\n= a\n\n2. Two ___\n= b\n\n3. Three ___\n= c', el);
      addButton(el).click();
      fixture.detectChanges();
      echo(next(), 'fqn_1');
      fail(next(), 400, 'A quiz holds at most 50 questions. This one has 50, so 0 more fit.');
      echo(next(), 'fqn_3');
      nothingOut();
      expect(cards()[1].querySelector('.card__note')!.textContent).toBe('A quiz holds at most 50 questions. This one has 50, so 0 more fit.');
      expect(saveState()).toBe('1 not saved');
      pick(1);
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      const again = next();
      expect(again.request.body.text).toBe('Two ___');
      echo(again, 'fqn_2');
      // It landed last on the server but sits second on the page.
      const order = next();
      expect(order.request.body).toEqual({ ids: ['fqn_1', 'fqn_2', 'fqn_3'] });
      ok(order, quizOf([]));
    }));

    it('adds only what fits under 50, the rest stay in the box with the places left', fakeAsync(() => {
      load(many(48));
      openFast();
      paste('1. One ___\n= a\n\n2. Two ___\n= b\n\n3. Three ___\n= c');
      expect(addButton().textContent!.trim()).toBe('Add 2 questions');
      addButton().click();
      fixture.detectChanges();
      expect(cards().length).toBe(50);
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('1. Three ___\n= c');
      expect(sheet.querySelector('.fast__warning')!.textContent!.trim())
        .toBe('A quiz holds 50 questions and this one had 2 places left, so 1 question stays in the box.');
      echo(next(), 'fqn_a');
      echo(next(), 'fqn_b');
      nothingOut();
    }));

    it('in an empty quiz the paste box sits in the centre; a paste with nothing to add keeps it there with the warnings', fakeAsync(() => {
      load([]);
      const box = el.querySelector('.empty app-fisher-fast-create')!;
      paste('1. Name a planet.\n= Mars', box);
      addButton(box).click();
      fixture.detectChanges();
      nothingOut();
      expect(cards().length).toBe(0);
      expect(document.querySelector('.side-sheet')).toBeNull();
      expect(el.querySelector('.empty .fast__warning')!.textContent).toContain('It has no ___ for the blank');
      expect(el.querySelector('.empty .fast__status')!.textContent!.trim()).toBe('No question was added.');
      paste('1. A ___ planet.\n= Mars\n\n2. Name a planet.\n= Mars', box);
      addButton(box).click();
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['A ___ planet.']);
      // The rest moves into the sheet so its warning stays in sight.
      expect(document.querySelector('.side-sheet textarea')!.textContent).toBe('');
      expect(document.querySelector<HTMLTextAreaElement>('.side-sheet textarea')!.value).toBe('1. Name a planet.\n= Mars');
      echo(next(), 'fqn_1');
    }));

    it('keeps a paste with no numbered line exactly in the box, and says how to number', fakeAsync(() => {
      load([]);
      const box = el.querySelector('.empty app-fisher-fast-create')!;
      const text = 'Thủ đô của Việt Nam là ___.\n= Hà Nội';
      paste(text, box);
      addButton(box).click();
      fixture.detectChanges();
      nothingOut();
      expect(box.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe(text);
      expect(box.querySelector('.fast__status')!.textContent!.trim()).toBe('No question was added. Number each question: 1. then its text. '
        + 'A choice question has two to four options a) to d) with * on the right one; a fill in the blank has ___ and a line starting with =.');
    }));

    it('keeps the text before the first number in the box after an Add, says so, and asks on leaving while the box holds it', fakeAsync(() => {
      load([]);
      const preamble = 'Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid';
      paste(`${preamble}\n\n2. The sea is ___.\n= salty`, el.querySelector('.empty')!);
      addButton(el).click();
      fixture.detectChanges();
      expect(cardTexts()).toEqual(['The sea is ___.']);
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe(preamble);
      expect(sheet.textContent).toContain('The text before the first number was not read; it stays at the top of the box.');
      echo(next(), 'fqn_1');
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')!.textContent).toContain('Fast Create still holds text that was not added.');
      component.answerLeave(true);
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('Clear shows only while the box holds text, in the centre and in the sheet; it empties the box and its warnings', fakeAsync(() => {
      load([]);
      const centre = el.querySelector('.empty app-fisher-fast-create')!;
      expect(centre.querySelector('.fast__clear')).toBeNull();
      paste('Sure! Here you go:\n```\n1. The sea is ___.\n= salty\n```', centre);
      expect(centre.querySelector('.fast__clear')).not.toBeNull();
      addButton(centre).click();
      fixture.detectChanges();
      echo(next(), 'fqn_1');
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Sure! Here you go:\n```\n```');
      expect(sheet.querySelectorAll('.fast__warning').length).toBe(2);
      buttonNamed('Clear', sheet).click();
      fixture.detectChanges();
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('');
      expect(sheet.querySelectorAll('.fast__warning').length).toBe(0);
      expect(sheet.querySelector('.fast__status')).toBeNull();
      expect(sheet.querySelector('.fast__clear')).toBeNull();
      expect(document.activeElement).toBe(sheet.querySelector('textarea'));
      let answer: boolean | undefined;
      component.canLeave().then(a => (answer = a));
      flushMicrotasks();
      expect(answer).toBeTrue();
      flush();
    }));

    it('keeps a paste exactly, its own numbers and lines included, when nothing in it is added', fakeAsync(() => {
      load([choice('fqn_1', 'One')]);
      openFast();
      const text = 'Here they are:\n5. Name a planet.\n= Mars';
      paste(text);
      addButton().click();
      fixture.detectChanges();
      nothingOut();
      const sheet = document.querySelector('.side-sheet')!;
      expect(sheet.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe(text);
      expect(sheet.querySelector('.fast__status')!.textContent!.trim()).toBe('No question was added.');
      expect(sheet.querySelector('.fast__warning')!.textContent).toContain('It has no ___ for the blank');
    }));

    it('in an empty quiz the list\'s Fast Create goes to the paste box in the centre and opens no sheet, then or later', fakeAsync(() => {
      load([]);
      openFast();
      expect(document.querySelector('.side-sheet')).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('.empty textarea'));
      buttonNamed('Add a choice question', el).click();
      fixture.detectChanges();
      flush();
      expect(cards().length).toBe(1);
      expect(document.querySelector('.side-sheet')).toBeNull();
    }));

    it('copies the quiz prompt to the clipboard and says so', fakeAsync(() => {
      load([]);
      const writeText = jasmine.createSpy('writeText').and.resolveTo();
      const toast = TestBed.inject(ToastService);
      const success = spyOn(toast, 'success');
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Copy AI prompt'))!.click();
      delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      flushMicrotasks();
      const prompt: string = writeText.calls.mostRecent().args[0];
      expect(prompt).toContain('two to four options, a) to d)');
      expect(prompt).toContain('= Hà Nội | Ha Noi');
      expect(success).toHaveBeenCalledWith('Prompt copied. Paste it into your AI chat.');
    }));
  });
});
