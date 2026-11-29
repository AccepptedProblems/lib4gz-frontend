import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EnrollmentManagementComponent } from './enrollment-management.component';
import { environment } from '../../../../../environments/environment';

const ENROLLMENTS = `${environment.apiUrl}/v1/courses/crs_1/enrollments`;

describe('EnrollmentManagementComponent first load', () => {
  it('says so with a Retry when the load fails, instead of the empty message, and loads again on Retry', async () => {
    await TestBed.configureTestingModule({
      imports: [EnrollmentManagementComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'crs_1' })) } },
      ],
    }).compileComponents();
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(EnrollmentManagementComponent);
    const el: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();

    httpMock.expectOne(ENROLLMENTS)
      .flush({ errors: [{ reason: 'The server is busy.' }] }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('The server is busy.');
    expect(el.querySelectorAll('[role="alert"]').length).toBe(1);
    expect(el.textContent).not.toContain('No students enrolled yet');

    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Retry')!.click();
    httpMock.expectOne(ENROLLMENTS).flush([]);
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('No students enrolled yet');
    httpMock.verify();
  });
});
