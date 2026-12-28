import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { UserDashboardComponent } from './user-dashboard.component';
import { CourseService } from '../../../services/course.service';
import { MeService } from '../../../services/me.service';
import { Visibility } from '../../../shared/models';

describe('UserDashboardComponent', () => {
  let fixture: ComponentFixture<UserDashboardComponent>;
  let el: HTMLElement;
  let courseService: jasmine.SpyObj<CourseService>;

  beforeEach(async () => {
    courseService = jasmine.createSpyObj<CourseService>('CourseService', ['getByCode', 'create']);
    const meService = jasmine.createSpyObj<MeService>('MeService', ['getCourses']);
    meService.getCourses.and.returnValue(of({ enrolled: [], created: [] }));

    await TestBed.configureTestingModule({
      imports: [UserDashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CourseService, useValue: courseService },
        { provide: MeService, useValue: meService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserDashboardComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  function codeBox(): HTMLInputElement {
    return el.querySelector<HTMLInputElement>('input.search-input')!;
  }

  /** A paste followed at once by Enter: the input event fires, the debounce has not. */
  function pasteAndEnter(code: string): void {
    const box = codeBox();
    box.value = code;
    box.dispatchEvent(new Event('input'));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  function errorText(): string {
    return el.querySelector('.search-error-msg')?.textContent?.trim() ?? '';
  }

  describe('the join-code box', () => {
    it('looks up the pasted code when Enter comes before the debounce', fakeAsync(() => {
      courseService.getByCode.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

      pasteAndEnter('123456');

      expect(courseService.getByCode).toHaveBeenCalledOnceWith('123456');
      tick(300);
      expect(courseService.getByCode).toHaveBeenCalledTimes(1);
    }));

    it('a 404 says no course has this code, and the late debounce leaves it shown', fakeAsync(() => {
      courseService.getByCode.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

      pasteAndEnter('123456 ');
      tick(300);
      fixture.detectChanges();

      expect(courseService.getByCode).toHaveBeenCalledOnceWith('123456');
      expect(errorText()).toBe('No course has this code. Check the digits and try again.');
    }));

    it('a failed lookup says to check the connection', fakeAsync(() => {
      courseService.getByCode.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

      pasteAndEnter('123456');
      tick(300);
      fixture.detectChanges();

      expect(errorText()).toBe('Could not look up the course. Check your connection and try again.');
    }));
  });

  describe('a code that finds a course the caller may not enter', () => {
    for (const status of ['REJECTED', 'INACTIVE']) {
      it(`opens the course, not the Apply sheet, for a ${status} person`, fakeAsync(() => {
        const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
        courseService.getByCode.and.returnValue(of({
          id: 'crs_1', code: '123456', title: 'T', myEnrollment: { id: 'enr_1', role: 'LEARNER', status },
        } as any));

        pasteAndEnter('123456');
        tick(300);
        fixture.detectChanges();

        expect(navigate).toHaveBeenCalledOnceWith(['/course', 'crs_1']);
        expect(fixture.componentInstance.showCoursePreview()).toBeFalse();
      }));
    }

    it('still opens the Apply sheet for a person with no enrollment', fakeAsync(() => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      courseService.getByCode.and.returnValue(of({ id: 'crs_1', code: '123456', title: 'T' } as any));

      pasteAndEnter('123456');
      tick(300);

      expect(navigate).not.toHaveBeenCalled();
      expect(fixture.componentInstance.showCoursePreview()).toBeTrue();
    }));
  });

  describe('the visibility choice', () => {
    function openCreate(): HTMLSelectElement {
      fixture.componentInstance.openCreateDialog();
      fixture.detectChanges();
      return el.querySelector<HTMLSelectElement>('#visibility-select')!;
    }

    function hintText(): string {
      return el.querySelector('#visibility-hint')?.textContent?.trim() ?? '';
    }

    it('shows people words and sends the enum values', () => {
      const select = openCreate();
      const options = Array.from(select.options);
      expect(options.map(o => o.textContent!.trim())).toEqual(['Public', 'Private', 'Unlisted']);
      expect(options.map(o => o.value)).toEqual(['PUBLIC', 'PRIVATE', 'UNLISTED']);
    });

    it('the hint follows the chosen value', () => {
      const select = openCreate();
      expect(hintText()).toBe('Anyone with the join code can ask to join.');

      select.value = 'PRIVATE';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(fixture.componentInstance.createForm.controls.visibility.value).toBe(Visibility.PRIVATE);
      expect(hintText()).toBe('Only people already enrolled can open it.');
    });
  });
});
