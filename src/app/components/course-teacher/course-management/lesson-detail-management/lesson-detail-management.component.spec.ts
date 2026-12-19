import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExerciseResponse, ExerciseType, LessonResponse } from '../../../../shared/models';
import { LessonDetailManagementComponent } from './lesson-detail-management.component';

describe('LessonDetailManagementComponent delete dialog', () => {
  const photos = 'Any photos students uploaded will be deleted for good.';

  function dialogText(count: number | 'unknown', type = ExerciseType.TEXT_ANSWER): string {
    TestBed.configureTestingModule({
      imports: [LessonDetailManagementComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
      ],
    });
    const fixture = TestBed.createComponent(LessonDetailManagementComponent);
    const component = fixture.componentInstance;
    component.loading.set(false);
    component.lesson.set({ id: 'les_1', title: 'L' } as LessonResponse);
    component.confirmDeleteExercise({ id: 'ex_1', title: 'Ex', type, questionCount: 1 } as ExerciseResponse);
    const req = TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('/exercises/ex_1'));
    if (count === 'unknown') req.flush(null, { status: 500, statusText: 'Server Error' });
    else req.flush({ id: 'ex_1', submissionCount: count, questionCount: 1 });
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.delete-facts')?.textContent?.replace(/\s+/g, ' ') ?? '';
  }

  it('names the questions of an ordinary exercise but not of an Open answer one', () => {
    expect(dialogText(2)).toContain('Its 1 question will be deleted with it.');
    TestBed.resetTestingModule();
    const open = dialogText(2, ExerciseType.OPEN_ANSWER);
    expect(open).not.toContain('question');
    expect(open).toContain('2 student submissions in this exercise');
    expect(open).toContain(photos);
  });

  it('says photos go too when there are submissions', () => {
    expect(dialogText(4)).toContain(`will disappear too.${photos}`);
  });

  it('says photos go too when the count is unknown', () => {
    expect(dialogText('unknown')).toContain(photos);
  });

  it('leaves the sentence out when there are no submissions', () => {
    const text = dialogText(0);
    expect(text).toContain('There are no student submissions in this exercise.');
    expect(text).not.toContain(photos);
  });
});
