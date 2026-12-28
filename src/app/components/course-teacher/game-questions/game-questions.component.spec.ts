import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { GameQuestionsComponent } from './game-questions.component';
import { environment } from '../../../../environments/environment';
import { GameQuestionCounts, ModuleResponse, RaceQuestionResponse } from '../../../shared/models';

const COURSE = 'crs_1';
const BANK_URL = `${environment.apiUrl}/v1/courses/${COURSE}/game-questions`;
const COUNTS_URL = `${BANK_URL}/counts`;
const MODULES_URL = `${environment.apiUrl}/v1/courses/${COURSE}/modules`;

const PASTE = `1. Capital of France?
a) Berlin
*b) Paris
c) Rome

2. Largest planet?
a) Mars
*b) Jupiter`;

function module(id: string, title: string): ModuleResponse {
  return { id, courseId: COURSE, title, orderIndex: 0, createdAt: 0, updatedAt: 0 };
}

function question(id: string, moduleId: string, content: string, options = ['x', 'y']): RaceQuestionResponse {
  return { id, courseId: COURSE, moduleId, content, options, correctIndex: 0, orderIndex: 0, createdAt: 0, updatedAt: 0 };
}

describe('GameQuestionsComponent', () => {
  let fixture: ComponentFixture<GameQuestionsComponent>;
  let component: GameQuestionsComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

  /** Opens the page; `query` is the address's query string. */
  function open(query: Record<string, string> = {}): void {
    TestBed.configureTestingModule({
      imports: [GameQuestionsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ id: COURSE })), snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GameQuestionsComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  afterEach(() => {
    // A write re-reads the counts; the specs that do not look at that let it go unanswered.
    httpMock.match(r => r.url === COUNTS_URL).forEach(r => { if (!r.cancelled) r.flush({ total: 0, modules: [] }); });
    httpMock.verify();
  });

  /** The bank the fake server holds: the pages and the counts are cut from it. */
  let bank: RaceQuestionResponse[] = [];

  function countsOf(questions: RaceQuestionResponse[]): GameQuestionCounts {
    const per = new Map<string, number>();
    questions.forEach(q => per.set(q.moduleId, (per.get(q.moduleId) ?? 0) + 1));
    return { total: questions.length, modules: Array.from(per, ([moduleId, count]) => ({ moduleId, count })) };
  }

  function pageReq(): TestRequest {
    return httpMock.expectOne(r => r.method === 'GET' && r.url === BANK_URL);
  }

  /** Answers the page request of the picked module with the whole of its questions in `bank`. */
  function answerPage(req: TestRequest = pageReq()): void {
    req.flush({ items: bank.filter(q => q.moduleId === req.request.params.get('moduleId')), nextCursor: null });
    fixture.detectChanges();
  }

  /** Answers the loads ngOnInit issued: the modules, the counts, and the first page of the picked module. */
  function load(questions: RaceQuestionResponse[] = [], modules = [module('mod_a', 'Module A'), module('mod_b', 'Module B')]): void {
    bank = questions;
    httpMock.expectOne(MODULES_URL).flush(modules);
    httpMock.expectOne(COUNTS_URL).flush(countsOf(questions));
    if (modules.length > 0) answerPage();
    fixture.detectChanges();
  }

  function buttonNamed(label: string, root: ParentNode = document): HTMLButtonElement {
    return Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
  }

  function paste(text: string): void {
    component.bulkText.set(text);
    fixture.detectChanges();
    buttonNamed('Add', el).click();
    fixture.detectChanges();
  }

  function pick(moduleId: string, answer = true): void {
    const select = el.querySelector<HTMLSelectElement>('#module-picker')!;
    select.value = moduleId;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    if (answer) answerPage();
  }

  function status(): string {
    return el.querySelector('.game-questions__status')!.textContent!.trim();
  }

  function contents(): string[] {
    return Array.from(el.querySelectorAll('.question-list__content')).map(c => c.textContent!.trim());
  }

  /** Opens the drawer on row `index` of the list. */
  function openRow(index: number): void {
    el.querySelectorAll<HTMLButtonElement>('button.question-list__open')[index].click();
    fixture.detectChanges();
  }

  function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function pickDraftModule(moduleId: string): void {
    const select = document.querySelector<HTMLSelectElement>('#draft-module')!;
    select.value = moduleId;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function fail(req: TestRequest, status: number, reason: string): void {
    req.flush({ errors: [{ reason }] }, { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  describe('the picker', () => {
    it('lists every module with its count, empty ones too, and scopes the list to the picked one', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two'), question('q3', 'mod_b', 'Three')]);
      expect(Array.from(el.querySelectorAll('#module-picker option')).map(o => o.textContent!.trim()))
        .toEqual(['Module A · 2', 'Module B · 1']);
      expect(contents()).toEqual(['One', 'Two']);

      pick('mod_b');
      expect(contents()).toEqual(['Three']);
    });

    it('shows a module with no questions in the picker as zero', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      expect(Array.from(el.querySelectorAll('#module-picker option')).map(o => o.textContent!.trim()))
        .toEqual(['Module A · 1', 'Module B · 0']);
      pick('mod_b');
      expect(contents()).toEqual([]);
      expect(el.textContent).toContain('No game questions in Module B yet');
    });

    it('starts on the module of ?module=, otherwise on the first', () => {
      open({ module: 'mod_b' });
      load([question('q1', 'mod_a', 'One'), question('q3', 'mod_b', 'Three')]);
      expect(component.moduleId()).toBe('mod_b');
      expect(contents()).toEqual(['Three']);
      expect(el.querySelector<HTMLSelectElement>('#module-picker')!.value).toBe('mod_b');
    });

    it('falls back to the first module when ?module= names none of the course', () => {
      open({ module: 'mod_gone' });
      load();
      expect(component.moduleId()).toBe('mod_a');
    });

    it('sends a paste to the picked module and labels the box for it', () => {
      open();
      load();
      pick('mod_b');
      expect(el.querySelector('lib-textarea')!.textContent).toContain('Module B');

      paste(PASTE);
      const post = httpMock.expectOne(r => r.method === 'POST' && r.url === BANK_URL);
      expect(post.request.body.moduleId).toBe('mod_b');
      post.flush([]);
    });
  });

  describe('pages', () => {
    const many = (n: number, moduleId = 'mod_a') => Array.from({ length: n }, (_, i) => question(`${moduleId}_${i}`, moduleId, `${moduleId} ${i}`));

    /** Opens the page with a first page of 20 and a cursor after it. */
    function openWithMore(): void {
      open();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 45, modules: [{ moduleId: 'mod_a', count: 45 }] });
      pageReq().flush({ items: many(20), nextCursor: 'cur_1' });
      fixture.detectChanges();
    }

    it('asks for the first 20 of the picked module, and of the ?module= landing', () => {
      open({ module: 'mod_b' });
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 0, modules: [] });
      const req = pageReq();
      expect(req.request.params.get('limit')).toBe('20');
      expect(req.request.params.get('moduleId')).toBe('mod_b');
      expect(req.request.params.has('cursor')).toBeFalse();
      req.flush({ items: [], nextCursor: null });
    });

    it('takes the labels from the counts read, a module missing from them as zero', () => {
      openWithMore();
      expect(Array.from(el.querySelectorAll('#module-picker option')).map(o => o.textContent!.trim()))
        .toEqual(['Module A · 45', 'Module B · 0']);
    });

    it('resets the list and asks again for the module on a change of module', () => {
      openWithMore();
      expect(contents().length).toBe(20);
      pick('mod_b', false);
      expect(contents()).withContext('the old rows go at once').toEqual([]);
      const req = pageReq();
      expect(req.request.params.get('moduleId')).toBe('mod_b');
      expect(req.request.params.has('cursor')).toBeFalse();
      req.flush({ items: [question('b1', 'mod_b', 'Bee')], nextCursor: null });
      fixture.detectChanges();
      expect(contents()).toEqual(['Bee']);
      expect(el.textContent).not.toContain('Load more');
    });

    it('sends the cursor on Load more and appends the next page', () => {
      openWithMore();
      buttonNamed('Load more', el).click();
      fixture.detectChanges();
      const req = pageReq();
      expect(req.request.params.get('cursor')).toBe('cur_1');
      expect(req.request.params.get('moduleId')).toBe('mod_a');
      expect(req.request.params.get('limit')).toBe('20');
      req.flush({ items: many(20).map(q => ({ ...q, id: `${q.id}_p2`, content: `${q.content} p2` })), nextCursor: null });
      fixture.detectChanges();
      expect(contents().length).toBe(40);
      expect(contents()[20]).toBe('mod_a 0 p2');
      expect(el.textContent).withContext('no cursor, no button').not.toContain('Load more');
    });

    it('hides Load more when the first page has no next cursor', () => {
      open();
      load(many(3));
      expect(contents().length).toBe(3);
      expect(el.textContent).not.toContain('Load more');
    });

    it('drops the answer of a module that is no longer picked', () => {
      open();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 0, modules: [] });
      const first = pageReq();
      fixture.detectChanges();
      pick('mod_b', false);
      const second = pageReq();
      second.flush({ items: [question('b1', 'mod_b', 'Bee')], nextCursor: null });
      first.flush({ items: [question('a1', 'mod_a', 'Ay')], nextCursor: 'old' });
      fixture.detectChanges();
      expect(component.moduleId()).toBe('mod_b');
      expect(contents()).toEqual(['Bee']);
      expect(component.nextCursor()).toBeNull();
    });

    it('drops a Load more answer that lands after a change of module', () => {
      openWithMore();
      buttonNamed('Load more', el).click();
      const more = pageReq();
      pick('mod_b', false);
      pageReq().flush({ items: [question('b1', 'mod_b', 'Bee')], nextCursor: null });
      more.flush({ items: many(20, 'late'), nextCursor: 'x' });
      fixture.detectChanges();
      expect(contents()).toEqual(['Bee']);
    });

    it('says a failed first page and asks again on Retry', () => {
      open();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 1, modules: [{ moduleId: 'mod_a', count: 1 }] });
      fail(pageReq(), 503, 'The server is busy.');
      expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('The server is busy.');
      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      pageReq().flush({ items: [question('q1', 'mod_a', 'One')], nextCursor: null });
      fixture.detectChanges();
      expect(contents()).toEqual(['One']);
    });

    it('keeps the loaded rows and says so when Load more fails', () => {
      openWithMore();
      buttonNamed('Load more', el).click();
      fail(pageReq(), 503, 'The server is busy.');
      expect(contents().length).toBe(20);
      expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('The server is busy.');
      expect(el.textContent).toContain('Load more');
    });

    it('shows an added question at once when every page is loaded', () => {
      open();
      load([question('q0', 'mod_a', 'Old')]);
      paste('1. New?\na) x\n*b) y');
      httpMock.expectOne(r => r.method === 'POST' && r.url === BANK_URL).flush([question('n1', 'mod_a', 'New?')]);
      fixture.detectChanges();
      expect(contents()).toEqual(['Old', 'New?']);
    });

    it('leaves an added question to its page while more pages remain, and counts it', () => {
      openWithMore();
      paste('1. New?\na) x\n*b) y');
      httpMock.expectOne(r => r.method === 'POST' && r.url === BANK_URL).flush([question('n1', 'mod_a', 'New?')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 46, modules: [{ moduleId: 'mod_a', count: 46 }] });
      fixture.detectChanges();
      expect(contents().length).toBe(20);
      expect(el.querySelector('#module-picker option')!.textContent!.trim()).toBe('Module A · 46');
    });

    it('keeps Load more when every loaded row is gone but a cursor is held, and loads the rest', () => {
      openWithMore();
      component.rows.set([]);
      fixture.detectChanges();
      expect(el.textContent).not.toContain('No game questions in');
      buttonNamed('Load more', el).click();
      const req = pageReq();
      expect(req.request.params.get('cursor')).toBe('cur_1');
      req.flush({ items: many(5, 'mod_a').map(q => ({ ...q, id: `${q.id}_p2` })), nextCursor: null });
      fixture.detectChanges();
      expect(contents().length).toBe(5);
    });

    it('says the module has no questions only when none is loaded and no cursor is held', () => {
      open();
      load([]);
      expect(el.textContent).toContain('No game questions in Module A yet.');
      expect(el.textContent).not.toContain('Load more');
    });

    it('sends no Add while a Load more is out', () => {
      openWithMore();
      buttonNamed('Load more', el).click();
      fixture.detectChanges();
      component.bulkText.set('1. New?\na) x\n*b) y');
      fixture.detectChanges();
      expect(buttonNamed('Add', el).disabled).toBeTrue();
      component.addQuestions();
      httpMock.expectNone(r => r.method === 'POST');
      pageReq().flush({ items: [], nextCursor: null });
    });

    it('sends no Load more while an Add is out', () => {
      openWithMore();
      paste('1. New?\na) x\n*b) y');
      const post = httpMock.expectOne(r => r.method === 'POST' && r.url === BANK_URL);
      expect(buttonNamed('Load more', el).disabled).toBeTrue();
      component.loadMore();
      httpMock.expectNone(r => r.method === 'GET' && r.url === BANK_URL);
      post.flush([question('n1', 'mod_a', 'New?')]);
    });

    it('reads the counts again after a delete, and the next page still follows the cursor', () => {
      openWithMore();
      el.querySelector<HTMLButtonElement>('button.question-list__delete')!.click();
      fixture.detectChanges();
      buttonNamed('Delete', document).click();
      httpMock.expectOne(r => r.method === 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
      httpMock.expectOne(COUNTS_URL).flush({ total: 44, modules: [{ moduleId: 'mod_a', count: 44 }] });
      fixture.detectChanges();
      expect(contents().length).toBe(19);
      expect(el.querySelector('#module-picker option')!.textContent!.trim()).toBe('Module A · 44');
      buttonNamed('Load more', el).click();
      expect(pageReq().request.params.get('cursor')).toBe('cur_1');
    });
  });

  describe('a change or a delete while a Load more is out', () => {
    const many = (n: number, from = 0) => Array.from({ length: n }, (_, i) => question(`mod_a_${from + i}`, 'mod_a', `mod_a ${from + i}`));
    const page2 = () => ({ items: many(5, 20), nextCursor: null });

    function openWithMoreOut(): TestRequest {
      open();
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A'), module('mod_b', 'Module B')]);
      httpMock.expectOne(COUNTS_URL).flush({ total: 25, modules: [{ moduleId: 'mod_a', count: 25 }] });
      pageReq().flush({ items: many(20), nextCursor: 'cur_1' });
      fixture.detectChanges();
      buttonNamed('Load more', el).click();
      fixture.detectChanges();
      return pageReq();
    }

    for (const order of ['write first', 'page first']) {
      it(`Done goes through, and the rows are right when the answers land ${order}`, () => {
        const more = openWithMoreOut();
        openRow(0);
        component.setDraftContent('Edited');
        fixture.detectChanges();
        buttonNamed('Done').click();
        const put = httpMock.expectOne(r => r.method === 'PUT' && r.url === `${BANK_URL}/mod_a_0`);
        const answerPut = (): void => { put.flush({ ...question('mod_a_0', 'mod_a', 'Edited') }); fixture.detectChanges(); };
        const answerMore = (): void => { more.flush(page2()); fixture.detectChanges(); };
        if (order === 'write first') { answerPut(); answerMore(); } else { answerMore(); answerPut(); }
        expect(contents().length).toBe(25);
        expect(contents()[0]).toBe('Edited');
        expect(contents()[24]).toBe('mod_a 24');
        expect(document.querySelector('.side-sheet')).toBeNull();
      });

      it(`Delete goes through, and the row stays gone when the answers land ${order}`, () => {
        const more = openWithMoreOut();
        el.querySelector<HTMLButtonElement>('button.question-list__delete')!.click();
        fixture.detectChanges();
        buttonNamed('Delete', document).click();
        const del = httpMock.expectOne(r => r.method === 'DELETE' && r.url === `${BANK_URL}/mod_a_0`);
        const answerDel = (): void => { del.flush(null, { status: 204, statusText: 'No Content' }); fixture.detectChanges(); };
        const answerMore = (): void => { more.flush(page2()); fixture.detectChanges(); };
        if (order === 'write first') { answerDel(); answerMore(); } else { answerMore(); answerDel(); }
        expect(contents().length).toBe(24);
        expect(contents()).not.toContain('mod_a 0');
        expect(contents()[0]).toBe('mod_a 1');
        expect(contents()[23]).toBe('mod_a 24');
      });
    }
  });

  describe('Add', () => {
    it('sends one call with the picked module and the good questions, then the reply joins the bank', () => {
      open();
      load([question('q0', 'mod_a', 'Old')]);

      paste(PASTE);
      const post = httpMock.expectOne(r => r.method === 'POST' && r.url === BANK_URL);
      expect(post.request.body).toEqual({
        moduleId: 'mod_a',
        questions: [
          { content: 'Capital of France?', options: ['Berlin', 'Paris', 'Rome'], correctIndex: 1 },
          { content: 'Largest planet?', options: ['Mars', 'Jupiter'], correctIndex: 1 },
        ],
      });
      expect(component.rows().length).withContext('nothing joins before the server answers').toBe(1);
      expect(component.bulkText()).withContext('the box waits too').toContain('Capital of France?');

      post.flush([
        { ...question('q1', 'mod_a', 'Capital of France?', ['Berlin', 'Paris', 'Rome']), correctIndex: 1 },
        { ...question('q2', 'mod_a', 'Largest planet?', ['Mars', 'Jupiter']), correctIndex: 1 },
      ]);
      fixture.detectChanges();

      expect(contents()).toEqual(['Old', 'Capital of France?', 'Largest planet?']);
      expect(component.bulkText()).toBe('');
      expect(status()).toBe('Added 2 questions to Module A.');
      expect(el.querySelector('.add-warning')).toBeNull();
      // The count follows the add: it is read again from the server.
      httpMock.expectOne(COUNTS_URL).flush({ total: 3, modules: [{ moduleId: 'mod_a', count: 3 }] });
      fixture.detectChanges();
      expect(el.querySelector('#module-picker option')!.textContent!.trim()).toBe('Module A · 3');
    });

    it('keeps the refused questions in the box, renumbered, under the lines that say why', () => {
      open();
      load();

      paste(`1. Good one?
a) yes
*b) no

2. Pick one
a) one
b) two

3. Another good one?
*a) yes
b) no

4. No marks here
a) one
b) two
c) three`);
      const post = httpMock.expectOne(BANK_URL);
      expect(post.request.body.questions.map((q: { content: string }) => q.content)).toEqual(['Good one?', 'Another good one?']);
      post.flush([question('q1', 'mod_a', 'Good one?'), question('q2', 'mod_a', 'Another good one?')]);
      fixture.detectChanges();

      expect(el.querySelector('.add-warning')?.textContent?.trim())
        .toBe('2 questions have no correct answer marked, so they were not added.');
      expect(component.bulkText()).toBe('1. Pick one\na) one\nb) two\n\n2. No marks here\na) one\nb) two\nc) three');
      expect(status()).toBe('Added 2 questions to Module A.');
    });

    it('says one question, singular', () => {
      open();
      load();
      paste('1. Only one?\na) a\n*b) b');
      httpMock.expectOne(BANK_URL).flush([question('q1', 'mod_a', 'Only one?')]);
      fixture.detectChanges();
      expect(status()).toBe('Added 1 question to Module A.');
    });

    it('shows an error line and leaves the box and the bank as they were when the call fails', () => {
      open();
      load();
      paste(PASTE);
      fail(httpMock.expectOne(BANK_URL), 400, 'A question has too many options.');

      expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('A question has too many options.');
      expect(component.bulkText()).toBe(PASTE);
      expect(component.rows()).toEqual([]);
      expect(status()).toBe('');
    });

    it('sends nothing when every question is refused, and keeps them in the box', () => {
      open();
      load();
      paste('1. Largest planet?\na) Mars\nb) Jupiter');

      expect(el.querySelector('.add-warning')?.textContent?.trim())
        .toBe('1 question has no correct answer marked, so it was not added.');
      expect(component.bulkText()).toBe('1. Largest planet?\na) Mars\nb) Jupiter');
    });

    it('cuts a fifth option to four with a warning', () => {
      open();
      load();
      paste('1. Pick one\na) one\n*b) two\nc) three\nd) four\ne) five');
      const post = httpMock.expectOne(BANK_URL);
      expect(post.request.body.questions).toEqual([{ content: 'Pick one', options: ['one', 'two', 'three', 'four'], correctIndex: 1 }]);
      post.flush([question('q1', 'mod_a', 'Pick one')]);
      fixture.detectChanges();
      expect(el.querySelector('.add-warning')?.textContent?.trim())
        .toBe('1 question had more than 4 options; only the first 4 are kept.');
    });

    it('refuses a blank option and a single option, each with its own line', () => {
      open();
      load();
      paste('1. Blank\n*a) yes\nb)\n\n2. Lonely\n*a) only');
      expect(Array.from(el.querySelectorAll('.add-warning')).map(w => w.textContent?.trim())).toEqual([
        '1 question has fewer than 2 options and was not added.',
        '1 question has an empty option and was not added.',
      ]);
      expect(component.rows()).toEqual([]);
      expect(status()).toBe('No question was added.');
    });

    it('tells the teacher what to do when the * sits past the fourth option, and keeps all six options and the mark in the box', () => {
      open();
      load();
      const text = '1. Pick one\na) one\nb) two\nc) three\nd) four\ne) five\n*f) six';
      paste(text);
      expect(Array.from(el.querySelectorAll('.add-warning')).map(w => w.textContent?.trim())).toEqual([
        '1 question marks an option after the fourth as correct. Move the correct answer into the first 4.',
      ]);
      expect(component.bulkText()).toBe(text);
      paste(component.bulkText());
      expect(component.bulkText()).toBe(text);
      expect(component.rows()).toEqual([]);
    });

    it('says nothing was added when the paste holds no numbered question', () => {
      open();
      load();
      paste('just some words');
      expect(status()).toContain('No question was added.');
    });

    it('lets the status be heard twice: the second of two equal statuses differs in the DOM', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      const saves: string[] = [];
      for (let i = 0; i < 2; i++) {
        openRow(0);
        buttonNamed('Done').click();
        httpMock.expectOne(r => r.method === 'PUT').flush(question('q1', 'mod_a', 'One'));
        fixture.detectChanges();
        saves.push(el.querySelector('.game-questions__status')!.textContent!);
      }
      expect(saves[0].trim()).toBe('Question saved.');
      expect(saves[1].trim()).toBe('Question saved.');
      expect(saves[1]).not.toBe(saves[0]);
    });

    it('keeps the warning lines in the live region', () => {
      open();
      load();
      paste('1. Largest planet?\na) Mars\nb) Jupiter');
      expect(el.querySelector('[aria-live="polite"] .add-warning')).not.toBeNull();
    });

    it('sends no second call on a second click of Add, and locks the box and the picker meanwhile', () => {
      open();
      load();
      paste(PASTE);
      buttonNamed('Add', el)?.click();
      component.addQuestions();
      const post = httpMock.expectOne(BANK_URL);
      expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeTrue();
      expect(el.querySelector<HTMLSelectElement>('#module-picker')!.disabled).toBeTrue();
      post.flush([question('q1', 'mod_a', 'Capital of France?'), question('q2', 'mod_a', 'Largest planet?')]);
      fixture.detectChanges();
      expect(el.querySelector<HTMLTextAreaElement>('textarea')!.disabled).toBeFalse();
    });

    it('refuses a too long question, a too long option and a repeated option on a paste, keeps them in the box and adds the others', () => {
      open();
      load();
      const long = 'x'.repeat(1001);
      const longOpt = 'y'.repeat(201);
      const text = `1. ${long}\na) a\n*b) b\n\n2. Fine?\na) a\n*b) b\n\n3. Long option\na) ${longOpt}\n*b) b\n\n4. Twice\na) same\n*b)  same `;
      paste(text);
      const post = httpMock.expectOne(BANK_URL);
      expect(post.request.body.questions.map((q: { content: string }) => q.content)).toEqual(['Fine?']);
      post.flush([question('q1', 'mod_a', 'Fine?')]);
      fixture.detectChanges();
      expect(Array.from(el.querySelectorAll('.add-warning')).map(w => w.textContent?.trim())).toEqual([
        '1 question is longer than 1,000 characters and was not added.',
        '1 question has an option longer than 200 characters and was not added.',
        '1 question has the same option twice and was not added.',
      ]);
      expect(component.bulkText()).toContain(`1. ${long}`);
      expect(component.bulkText()).toContain('2. Long option');
      expect(component.bulkText()).toContain('3. Twice');
      expect(component.bulkText()).not.toContain('Fine?');
    });

    it('puts the live block after the Add row and before the list', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      const live = el.querySelector('[aria-live="polite"]')!;
      const add = buttonNamed('Add', el);
      const list = el.querySelector('.question-list')!;
      expect(add.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(live.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(live.getBoundingClientRect().height).withContext('an empty live block takes no room').toBeLessThanOrEqual(8);
    });

    it('copies a prompt that asks for two to four options', () => {
      open();
      load();
      const writeText = jasmine.createSpy('writeText').and.resolveTo();
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Copy AI prompt'))!.click();
      delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      const prompt: string = writeText.calls.mostRecent().args[0];
      expect(prompt).toContain('two to four per question');
      expect(prompt).toContain('Put * in front of the one correct option');
      expect(prompt).not.toContain('two to six');
    });
  });

  describe('the list', () => {
    it('shows the question and its right answer, no table and no number, and names buttons by their text', () => {
      open();
      load([{ ...question('q1', 'mod_a', 'Capital of France?', ['Berlin', 'Paris']), correctIndex: 1 }]);

      expect(el.querySelector('table')).toBeNull();
      expect(el.querySelector('.question-list__answer')?.textContent?.trim()).toBe('Paris');
      const row = el.querySelector('button.question-list__open')!;
      expect(row.getAttribute('aria-label')).toBeNull();
      expect(row.textContent).toContain('Capital of France?');
      expect(el.querySelector('.question-list__delete')!.getAttribute('aria-label')).toBe('Delete: Capital of France?');
      expect(el.querySelector('select.row-module')).toBeNull();
    });

    it('names the delete button by the start of a long question', () => {
      open();
      load([question('q1', 'mod_a', 'x'.repeat(100))]);
      expect(el.querySelector('.question-list__delete')!.getAttribute('aria-label')).toBe(`Delete: ${'x'.repeat(40)}…`);
    });

    it('has no Save, no header Cancel and nothing unsaved', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      expect(el.textContent).not.toContain('Save');
      expect(buttonNamed('Cancel', el)).toBeUndefined();
      expect(el.textContent).not.toMatch(/race/i);
    });

    it('links to Course Material when the course has no module', () => {
      open();
      load([], []);
      const link = el.querySelector('a')!;
      expect(link.textContent).toContain('Course Material');
      expect(link.getAttribute('href')).toBe(`/course/${COURSE}/manage/material`);
    });

    it('says a load failed and loads again on Retry', () => {
      open();
      httpMock.expectOne(MODULES_URL).flush({ errors: [{ reason: 'The server is busy.' }] }, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('The server is busy.');

      buttonNamed('Retry', el).click();
      fixture.detectChanges();
      expect(el.querySelector('[role="status"]')).not.toBeNull();
      bank = [question('q1', 'mod_a', 'One')];
      httpMock.expectOne(MODULES_URL).flush([module('mod_a', 'Module A')]);
      httpMock.match(COUNTS_URL).find(r => !r.cancelled)!.flush(countsOf(bank));
      answerPage();
      expect(contents()).toEqual(['One']);
    });
  });

  describe('the drawer', () => {
    it('edits on a copy; Cancel leaves the row and the server alone', () => {
      open();
      load([{ ...question('q1', 'mod_a', 'One', ['x', 'y', 'z']), correctIndex: 2 }]);
      openRow(0);
      document.querySelectorAll<HTMLButtonElement>('button.options__remove')[2].click();
      fixture.detectChanges();
      expect(component.draft()?.options).toEqual(['x', 'y']);
      expect(component.draft()?.correctIndex).toBe(0);

      buttonNamed('Cancel').click();
      fixture.detectChanges();
      expect(component.rows()[0].options).toEqual(['x', 'y', 'z']);
      expect(document.querySelector('.side-sheet')).toBeNull();
    });

    it('Done sends one change with the module, then replaces the row and closes', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      openRow(0);
      const inputs = document.querySelectorAll<HTMLInputElement>('input.options__input');
      type(inputs[1], 'yes');
      const radios = document.querySelectorAll<HTMLInputElement>('input.options__radio');
      radios[1].checked = true;
      radios[1].dispatchEvent(new Event('change'));
      (document.querySelector('button.options__add') as HTMLButtonElement).click();
      fixture.detectChanges();

      buttonNamed('Done').click();
      fixture.detectChanges();
      expect(component.draftError()).toBe('Every option needs some text. Fill it in or remove it.');

      type(document.querySelectorAll<HTMLInputElement>('input.options__input')[2], 'maybe');
      buttonNamed('Done').click();
      const put = httpMock.expectOne(r => r.method === 'PUT' && r.url === `${BANK_URL}/q1`);
      expect(put.request.body).toEqual({ moduleId: 'mod_a', content: 'One', options: ['x', 'yes', 'maybe'], correctIndex: 1 });
      expect(document.querySelector('.side-sheet')).withContext('open until the server answers').not.toBeNull();

      put.flush({ ...question('q1', 'mod_a', 'One', ['x', 'yes', 'maybe']), correctIndex: 1 });
      fixture.detectChanges();
      expect(document.querySelector('.side-sheet')).toBeNull();
      expect(component.rows()[0]).toEqual({ id: 'q1', moduleId: 'mod_a', content: 'One', options: ['x', 'yes', 'maybe'], correctIndex: 1 });
      expect(el.querySelector('.question-list__answer')?.textContent?.trim()).toBe('yes');
      expect(status()).toBe('Question saved.');
    });

    it('a failed change keeps the drawer open with the error and the row as it was', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      openRow(0);
      type(document.querySelector<HTMLTextAreaElement>('.drawer lib-textarea textarea')!, 'Changed');
      buttonNamed('Done').click();
      fail(httpMock.expectOne(r => r.method === 'PUT'), 400, 'That module is not in this course.');

      expect(document.querySelector('.side-sheet')).not.toBeNull();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('That module is not in this course.');
      expect(component.rows()[0].content).toBe('One');

      // pressing Done again sends again
      buttonNamed('Done').click();
      httpMock.expectOne(r => r.method === 'PUT').flush(question('q1', 'mod_a', 'Changed'));
      fixture.detectChanges();
      expect(document.querySelector('.side-sheet')).toBeNull();
    });

    it('a change of module takes the row out of the list and says where it went', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      openRow(0);
      pickDraftModule('mod_b');
      buttonNamed('Done').click();
      const put = httpMock.expectOne(r => r.method === 'PUT');
      expect(put.request.body.moduleId).toBe('mod_b');
      put.flush(question('q1', 'mod_b', 'One'));
      fixture.detectChanges();

      expect(contents()).toEqual(['Two']);
      expect(status()).toBe('Moved to Module B.');
      bank = [question('q1', 'mod_b', 'One'), question('q2', 'mod_a', 'Two')];
      httpMock.expectOne(COUNTS_URL).flush(countsOf(bank));
      fixture.detectChanges();
      expect(el.querySelector('#module-picker option')!.textContent!.trim()).toBe('Module A · 1');
      pick('mod_b');
      expect(contents()).toEqual(['One']);
    });

    it('shows a question stored with six options in full and refuses Done until it has four', () => {
      open();
      load([question('q1', 'mod_a', 'Many', ['a', 'b', 'c', 'd', 'e', 'f'])]);
      openRow(0);
      expect(document.querySelectorAll('input.options__input').length).toBe(6);
      expect(document.querySelector('button.options__add')).toBeNull();

      buttonNamed('Done').click();
      fixture.detectChanges();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('A question has at most 4 options. Remove 2.');

      document.querySelectorAll<HTMLButtonElement>('button.options__remove')[5].click();
      document.querySelectorAll<HTMLButtonElement>('button.options__remove')[4].click();
      fixture.detectChanges();
      buttonNamed('Done').click();
      const put = httpMock.expectOne(r => r.method === 'PUT');
      expect(put.request.body.options).toEqual(['a', 'b', 'c', 'd']);
      put.flush(question('q1', 'mod_a', 'Many', ['a', 'b', 'c', 'd']));
    });

    it('does not close while its own change is out, then shows a failure in the open drawer', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      openRow(0);
      buttonNamed('Done').click();
      fixture.detectChanges();
      const put = httpMock.expectOne(r => r.method === 'PUT');

      buttonNamed('Done').click(); // a second press sends nothing more
      component.applyEditor();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      component.closeEditor();
      (document.querySelector('.side-sheet-backdrop') as HTMLElement | null)?.click();
      fixture.detectChanges();
      expect(document.querySelector('.side-sheet')).not.toBeNull();
      el.querySelectorAll<HTMLButtonElement>('button.question-list__open')[1].click();
      expect(component.editId()).toBe('q1');

      fail(put, 400, 'Not saved.');
      expect(document.querySelector('.side-sheet')).not.toBeNull();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('Not saved.');
    });

    it('Done sends nothing for a too long question, a too long option or a repeated option', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      openRow(0);
      const area = document.querySelector<HTMLTextAreaElement>('.drawer lib-textarea textarea')!;
      type(area, 'x'.repeat(1001));
      buttonNamed('Done').click();
      fixture.detectChanges();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('The question is longer than 1,000 characters. Shorten it.');

      type(area, 'One');
      const inputs = () => document.querySelectorAll<HTMLInputElement>('input.options__input');
      type(inputs()[0], 'y'.repeat(201));
      buttonNamed('Done').click();
      fixture.detectChanges();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('An option is longer than 200 characters. Shorten it.');

      type(inputs()[0], 'same');
      type(inputs()[1], ' same');
      buttonNamed('Done').click();
      fixture.detectChanges();
      expect(document.querySelector('.drawer [role="alert"]')?.textContent?.trim()).toBe('Two options are the same. Change or remove one.');
      httpMock.expectNone(r => r.method === 'PUT');
    });

    it('moves focus to the next row after a Done that moves the question out, and to the picker when none is left', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      openRow(0);
      pickDraftModule('mod_b');
      buttonNamed('Done').click();
      httpMock.expectOne(r => r.method === 'PUT').flush(question('q1', 'mod_b', 'One'));
      fixture.detectChanges();
      expect((document.activeElement as HTMLElement).getAttribute('data-id')).toBe('q2');

      openRow(0);
      pickDraftModule('mod_b');
      buttonNamed('Done').click();
      httpMock.expectOne(r => r.method === 'PUT').flush(question('q2', 'mod_b', 'Two'));
      fixture.detectChanges();
      expect(document.activeElement?.id).toBe('module-picker');
    });

    it('moves focus to the next row after a 404 on Done', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      openRow(0);
      buttonNamed('Done').click();
      fail(httpMock.expectOne(r => r.method === 'PUT'), 404, 'Not found');
      expect((document.activeElement as HTMLElement).getAttribute('data-id')).toBe('q2');
    });

    it('grows the question box to show a long question whole', async () => {
      open();
      load([question('q1', 'mod_a', 'word '.repeat(80).trim())]);
      openRow(0);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise(r => setTimeout(r, 50));
      const area = document.querySelector<HTMLTextAreaElement>('.drawer lib-textarea textarea')!;
      // lib-textarea sets the height to scrollHeight, which leaves out its 1px borders: the box ends up 2px short.
      expect(area.clientHeight + 2).toBeGreaterThanOrEqual(area.scrollHeight);
      expect(area.clientHeight).toBeGreaterThan(72);
    });

    it('a 404 on a change means the question is gone: the row leaves and the drawer closes', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      openRow(0);
      buttonNamed('Done').click();
      fail(httpMock.expectOne(r => r.method === 'PUT'), 404, 'Not found');
      expect(contents()).toEqual([]);
      expect(document.querySelector('.side-sheet')).toBeNull();
      expect(status()).toBe('That question was already deleted.');
    });
  });

  describe('delete', () => {
    function pressDelete(index = 0): void {
      el.querySelectorAll<HTMLButtonElement>('.question-list__delete')[index].click();
      fixture.detectChanges();
    }

    function confirm(): void {
      buttonNamed('Delete', document.querySelector('.dialog')!).click();
      fixture.detectChanges();
    }

    it('asks first, sends one call on confirm and removes the row on the 204', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      pressDelete(0);
      expect(document.querySelector('.dialog')?.textContent).toContain('Delete this question?');
      httpMock.expectNone(r => r.method === 'DELETE');
      expect(contents()).toEqual(['One', 'Two']);

      confirm();
      const del = httpMock.expectOne(r => r.method === 'DELETE' && r.url === `${BANK_URL}/q1`);
      expect(contents()).withContext('the row stays until the server answers').toEqual(['One', 'Two']);
      del.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();

      expect(contents()).toEqual(['Two']);
      expect(document.querySelector('.dialog')).toBeNull();
      expect(status()).toBe('Question deleted.');
    });

    it('sends nothing when the dialog is cancelled', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      pressDelete();
      buttonNamed('Cancel', document.querySelector('.dialog')!).click();
      fixture.detectChanges();
      expect(document.querySelector('.dialog')).toBeNull();
      expect(contents()).toEqual(['One']);
    });

    it('removes the row on a 404, the question being gone already', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      pressDelete();
      confirm();
      fail(httpMock.expectOne(r => r.method === 'DELETE'), 404, 'Not found');
      expect(contents()).toEqual([]);
      expect(status()).toBe('Question deleted.');
    });

    it('leaves the row and says so on any other failure', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      pressDelete();
      confirm();
      fail(httpMock.expectOne(r => r.method === 'DELETE'), 500, 'boom');
      expect(contents()).toEqual(['One']);
      expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not delete the question');
      expect(status()).toBe('');
    });

    function focused(): string | null {
      return (document.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? (document.activeElement as HTMLElement | null)?.id ?? null;
    }

    function deleteRow(index: number): void {
      pressDelete(index);
      confirm();
      httpMock.expectOne(r => r.method === 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
    }

    it('moves focus to the next row after a delete', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two'), question('q3', 'mod_a', 'Three')]);
      deleteRow(0);
      expect(focused()).toBe('q2');
    });

    it('moves focus to the previous row when the last one is deleted', () => {
      open();
      load([question('q1', 'mod_a', 'One'), question('q2', 'mod_a', 'Two')]);
      deleteRow(1);
      expect(focused()).toBe('q1');
    });

    it('moves focus to the module picker when the list is empty after a delete', () => {
      open();
      load([question('q1', 'mod_a', 'One')]);
      deleteRow(0);
      expect(focused()).toBe('module-picker');
    });
  });
});
