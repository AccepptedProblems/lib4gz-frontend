import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { FisherQuizzesComponent } from './fisher-quizzes.component';
import { FisherQuiz, FisherQuizSummary } from '../../../shared/models';
import { environment } from '../../../../environments/environment';

const COURSE = 'crs_1';
const URL = `${environment.apiUrl}/v1/courses/${COURSE}/games/tangerine-fisher/quizzes`;

function summary(id: string, title: string, questionCount = 0): FisherQuizSummary {
  return { id, title, questionCount, updatedAt: Date.UTC(2026, 11, 1, 12) };
}

describe('FisherQuizzesComponent', () => {
  let fixture: ComponentFixture<FisherQuizzesComponent>;
  let httpMock: HttpTestingController;
  let router: Router;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FisherQuizzesComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: COURSE })) } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(FisherQuizzesComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function load(quizzes: FisherQuizSummary[] = []): void {
    httpMock.expectOne(URL).flush(quizzes);
    fixture.detectChanges();
  }

  function fail(req: TestRequest, status: number, reason?: string): void {
    req.flush(reason ? { errors: [{ reason }] } : 'boom', { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  function buttonNamed(label: string, root: ParentNode = document): HTMLButtonElement {
    return Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
  }

  function typeTitle(value: string): void {
    const input = el.querySelector<HTMLInputElement>('#new-title')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function create(value: string): void {
    typeTitle(value);
    buttonNamed('Create', el).click();
    fixture.detectChanges();
  }

  function names(): string[] {
    return Array.from(el.querySelectorAll('.quiz-list__name')).map(n => n.textContent!.trim());
  }

  function askDelete(index: number): void {
    el.querySelectorAll<HTMLButtonElement>('.quiz-list__item .icon-btn')[index].click();
    fixture.detectChanges();
  }

  function confirmDelete(): void {
    buttonNamed('Delete')!.click();
    fixture.detectChanges();
  }

  it('lists the quizzes in the order the server sent, with questions and date, and links to each and to the game', () => {
    load([summary('fqz_2', 'Newer', 3), summary('fqz_1', 'Older', 1)]);
    expect(names()).toEqual(['Newer', 'Older']);
    const meta = Array.from(el.querySelectorAll('.quiz-list__meta')).map(m => m.textContent!.replace(/\s+/g, ' ').trim());
    expect(meta[0]).toContain('3 questions');
    expect(meta[0]).toContain('Dec 1, 2026');
    expect(meta[1]).toContain('1 question ');
    const hrefs = Array.from(el.querySelectorAll<HTMLAnchorElement>('.quiz-list__open')).map(a => a.getAttribute('href'));
    expect(hrefs[0]).toBe(`/course/${COURSE}/manage/fisher-quizzes/fqz_2`);
    expect(el.querySelector<HTMLAnchorElement>(`a[href="/course/${COURSE}/games/tangerine-fisher"]`)).not.toBeNull();
  });

  it('says what a quiz is for when there is none', () => {
    load([]);
    expect(el.textContent).toContain('A quiz is a set of questions for a live game of Tangerine Fisher.');
    expect(el.textContent).toContain('No quizzes yet.');
  });

  it('shows the server sentence for a refused first load, and a fallback on a 500, with Retry', () => {
    fail(httpMock.expectOne(URL), 403, 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Only a teacher of this course can see or change its Tangerine Fisher quizzes.');
    buttonNamed('Retry', el).click();
    fixture.detectChanges();
    fail(httpMock.expectOne(URL), 500);
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Failed to load the quizzes. Please try again.');
  });

  describe('create', () => {
    it('sends one POST with the trimmed title and opens the new quiz', () => {
      load([]);
      create('  Sea life  ');
      const req = httpMock.expectOne(URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ title: 'Sea life' });
      req.flush({ id: 'fqz_9' } as FisherQuiz, { status: 201, statusText: 'Created' });
      expect(router.navigate).toHaveBeenCalledOnceWith(['/course', COURSE, 'manage', 'fisher-quizzes', 'fqz_9']);
    });

    it('accepts a title of 100 characters and refuses 101 before sending', () => {
      load([]);
      create('x'.repeat(101));
      httpMock.expectNone(URL);
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('A quiz title is at most 100 characters.');
      create('x'.repeat(100));
      const req = httpMock.expectOne(URL);
      expect(req.request.body.title.length).toBe(100);
      req.flush({ id: 'fqz_9' }, { status: 201, statusText: 'Created' });
    });

    it('counts the title after trimming, and refuses a blank one before sending', () => {
      load([]);
      create(`  ${'x'.repeat(100)}  `);
      httpMock.expectOne(URL).flush({ id: 'fqz_9' }, { status: 201, statusText: 'Created' });
      create('   ');
      httpMock.expectNone(URL);
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('A quiz needs a title.');
    });

    it('shows the server sentence for a 400 and a 403, and its own sentence for a 500', () => {
      load([]);
      create('Sea');
      fail(httpMock.expectOne(URL), 400, 'A quiz needs a title.');
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('A quiz needs a title.');
      buttonNamed('Create', el).click();
      fail(httpMock.expectOne(URL), 403, 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.');
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Only a teacher');
      buttonNamed('Create', el).click();
      fail(httpMock.expectOne(URL), 500);
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Could not create the quiz. Please try again.');
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('asks first, sends one DELETE, then drops the row', () => {
      load([summary('fqz_1', 'One'), summary('fqz_2', 'Two')]);
      askDelete(0);
      httpMock.expectNone(`${URL}/fqz_1`);
      expect(document.querySelector('.dialog')!.textContent).toContain('One');
      confirmDelete();
      const req = httpMock.expectOne(`${URL}/fqz_1`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(names()).toEqual(['Two']);
    });

    it('keeps the row and shows the sentence when a room is open on the quiz (409)', () => {
      load([summary('fqz_1', 'One')]);
      askDelete(0);
      confirmDelete();
      fail(httpMock.expectOne(`${URL}/fqz_1`), 409, 'This quiz has a game that has not finished. Close the game first, then delete the quiz.');
      expect(names()).toEqual(['One']);
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Close the game first, then delete the quiz.');
    });

    it('drops the row on a 404 and keeps it on a 403 and a 500 with the right sentence', () => {
      load([summary('fqz_1', 'One'), summary('fqz_2', 'Two')]);
      askDelete(0);
      confirmDelete();
      fail(httpMock.expectOne(`${URL}/fqz_1`), 404, 'That quiz is not in this course.');
      expect(names()).toEqual(['Two']);

      askDelete(0);
      confirmDelete();
      fail(httpMock.expectOne(`${URL}/fqz_2`), 403, 'Only a teacher of this course can see or change its Tangerine Fisher quizzes.');
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Only a teacher');

      askDelete(0);
      confirmDelete();
      fail(httpMock.expectOne(`${URL}/fqz_2`), 500);
      expect(names()).toEqual(['Two']);
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Could not delete the quiz. It is still in the list.');
    });

    it('sends nothing when the dialog is cancelled', () => {
      load([summary('fqz_1', 'One')]);
      askDelete(0);
      buttonNamed('Cancel')!.click();
      fixture.detectChanges();
      httpMock.expectNone(`${URL}/fqz_1`);
      expect(document.querySelector('.dialog')).toBeNull();
    });
  });
});
