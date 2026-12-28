import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SubmissionsLessonsComponent } from './submissions-lessons.component';
import { ReviewLessonsResponse } from '../../../shared/models';
import { environment } from '../../../../environments/environment';

const URL = `${environment.apiUrl}/v1/courses/crs_1/review/lessons`;

function lesson(id: string, title: string, handedIn: number, toReview: number): ReviewLessonsResponse['lessons'][number] {
  return { lessonId: id, lessonTitle: title, moduleTitle: 'Unit 1', handedIn, toReview, notHandedIn: 0 };
}

describe('SubmissionsLessonsComponent', () => {
  let fixture: ComponentFixture<SubmissionsLessonsComponent>;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SubmissionsLessonsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'crs_1' })) } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SubmissionsLessonsComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function read(): TestRequest {
    return httpMock.expectOne(r => r.method === 'GET' && r.url === URL);
  }

  function load(lessons: ReviewLessonsResponse['lessons']): void {
    read().flush({ toReview: lessons.reduce((n, l) => n + l.toReview, 0), lessons });
    fixture.detectChanges();
  }

  function fail(status: number, reason: string): void {
    read().flush({ errors: [{ reason }] }, { status, statusText: 'x' });
    fixture.detectChanges();
  }

  const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

  it('shows one row per lesson, in the server order, with its tag, counts and link', () => {
    load([lesson('les_1', 'Fractions', 12, 3), lesson('les_2', 'Decimals', 7, 0)]);
    const rows = Array.from(el.querySelectorAll('.lesson-row'));
    expect(rows.length).toBe(2);
    expect(text(rows[0])).toContain('Unit 1');
    expect(text(rows[0])).toContain('Fractions');
    expect(text(rows[0])).toContain('12 handed in');
    expect(text(rows[0].querySelector('lib-badge'))).toBe('3 to review');
    expect(rows[0].querySelector('.badge')!.classList).toContain('primary');
    expect(text(rows[1].querySelector('lib-badge'))).toBe('All reviewed');
    expect(rows[1].querySelector('.badge')!.classList).toContain('success');
    expect(rows[0].getAttribute('href')).toBe('/course/crs_1/manage/submissions/lesson/les_1');
  });

  it('says so when nothing has been handed in', () => {
    load([]);
    expect(text(el)).toContain('No hand-ins yet.');
    expect(el.querySelector('.lesson-list')).toBeNull();
  });

  it('shows the server sentence with Retry after a failed first load, and Retry reads again', () => {
    fail(403, 'Only teachers can review.');
    expect(text(el.querySelector('[role="alert"]'))).toBe('Only teachers can review.');
    el.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    load([lesson('les_1', 'Fractions', 1, 0)]);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('.lesson-row').length).toBe(1);
  });

  it('keeps its own sentence on a 500', () => {
    fail(500, 'stack trace');
    expect(text(el.querySelector('[role="alert"]'))).toBe('Failed to load the submissions. Please try again.');
  });
});
