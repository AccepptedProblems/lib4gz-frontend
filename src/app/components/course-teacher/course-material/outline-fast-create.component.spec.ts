import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { CourseMaterialComponent } from './course-material.component';
import { SyllabusModule } from '../../../shared/models';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { outlinePrompt } from '../../../shared/utils/fast-create-prompts';
import { environment } from '../../../../environments/environment';

const API = `${environment.apiUrl}/v1`;

function module(id: string, title: string, ...lessons: string[]): SyllabusModule {
  return {
    id, courseId: 'crs_1', title, orderIndex: 0, lessonCount: lessons.length, createdAt: 0, updatedAt: 0,
    lessons: lessons.map((t, i) => ({ id: `${id}_${i}`, moduleId: id, title: t, orderIndex: i, hasSummary: false, createdAt: 0, updatedAt: 0 })),
  };
}

/** The panel inside its tab, as a teacher meets it. */
describe('Course Material header and Fast Create', () => {
  let fixture: ComponentFixture<CourseMaterialComponent>;
  let httpMock: HttpTestingController;
  let toast: ToastService;
  let el: HTMLElement;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    localStorage.removeItem('user_id');
    params = new BehaviorSubject(convertToParamMap({ id: 'crs_1' }));
    await TestBed.configureTestingModule({
      imports: [CourseMaterialComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    fixture = TestBed.createComponent(CourseMaterialComponent);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    fixture.destroy();
    el.remove();
  });

  const load = (modules: SyllabusModule[], course = 'crs_1') => {
    httpMock.expectOne(`${API}/courses/${course}/syllabus`).flush({ course: {}, modules });
    fixture.detectChanges();
  };
  const buttons = (text: string) => Array.from(el.querySelectorAll('button')).filter(b => b.textContent?.includes(text));
  const press = (text: string) => {
    buttons(text)[0].click();
    fixture.detectChanges();
  };
  const box = () => el.querySelector<HTMLTextAreaElement>('.outline textarea')!;
  const paste = (text: string) => {
    box().value = text;
    box().dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const addButton = () => el.querySelector<HTMLButtonElement>('.outline__add button')!;
  const text = (selector: string) => el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const titles = () => Array.from(el.querySelectorAll('.module-title')).map(t => t.textContent!.trim());

  describe('header', () => {
    it('shows the title, Fast Create and one Add Module, for an empty course too', () => {
      expect(el.querySelector('.material-header')).toBeNull();
      load([]);
      expect(text('.material-header h2')).toBe('Course Material');
      expect(buttons('Fast Create').length).toBe(1);
      expect(buttons('+ Add Module').length).toBe(1);
      expect(el.textContent).toContain('No modules yet');
    });

    it('is not there when loading failed', () => {
      httpMock.expectOne(`${API}/courses/crs_1/syllabus`).flush(null, { status: 500, statusText: 'x' });
      fixture.detectChanges();
      expect(el.querySelector('.material-header')).toBeNull();
    });

    it('opens the title box above the list with the cursor in it, and Esc gives the focus back', () => {
      load([module('mod_a', 'A')]);
      press('+ Add Module');
      const input = el.querySelector<HTMLInputElement>('.module-add-form input')!;
      expect(document.activeElement).toBe(input);
      expect(input.compareDocumentPosition(el.querySelector('.module-list')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      input.value = 'Half a title';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      press('+ Add Module');
      expect(el.querySelector<HTMLInputElement>('.module-add-form input')!.value).toBe('Half a title');

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(el.querySelector('.module-add-form')).toBeNull();
      expect(document.activeElement).toBe(buttons('+ Add Module')[0]);
    });

    it('puts the new module at the end and scrolls to it', () => {
      load([module('mod_a', 'A')]);
      press('+ Add Module');
      const scrolled: Element[] = [];
      spyOn(Element.prototype, 'scrollIntoView').and.callFake(function (this: Element) { scrolled.push(this); });
      const input = el.querySelector<HTMLInputElement>('.module-add-form input')!;
      input.value = 'B';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const { lessons, ...created } = module('mod_b', 'B');
      httpMock.expectOne(`${API}/courses/crs_1/modules`).flush(created);
      fixture.detectChanges();
      expect(titles()).toEqual(['Module 1: A', 'Module 2: B']);
      expect(scrolled.map(s => s.getAttribute('data-module'))).toEqual(['mod_b']);
      expect(document.activeElement).toBe(buttons('+ Add Module')[0]);
    });
  });

  it('leaves the focus where the teacher types when a module is saved late', () => {
    load([module('mod_a', 'A')]);
    press('+ Add Module');
    const input = el.querySelector<HTMLInputElement>('.module-add-form input')!;
    input.value = 'B';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    press('+ Add Lesson');
    const typing = el.querySelector<HTMLInputElement>('.lesson-add-form input')!;
    typing.focus();
    const { lessons, ...created } = module('mod_b', 'B');
    httpMock.expectOne(`${API}/courses/crs_1/modules`).flush(created);
    fixture.detectChanges();
    expect(titles().length).toBe(2);
    expect(document.activeElement).toBe(typing);
  });

  describe('Fast Create', () => {
    it('previews a paste in words: new, added to, already there, written twice and not read', () => {
      load([module('mod_a', 'Tenses', 'Present simple')]);
      press('Fast Create');
      expect(addButton().disabled).toBeTrue();
      paste('Here you go:\n1. tenses\n- Present simple\n- Past simple\n2. Verbs\n- Go\n- go');
      expect(text('.preview__module')).toBe('tenses Adds to Module 1 Present simple Already there, skipped Past simple');
      expect(text('.preview__module:last-child')).toBe('Verbs New module Gogo Written twice, skipped');
      expect(text('.outline__unread')).toContain('Here you go:');
      expect(text('.outline__add')).toBe('Add 1 module and 2 lessons');
      expect(text('.outline__summary')).toBe('Will add 1 module and 2 lessons.');
      expect(addButton().disabled).toBeFalse();
    });

    it('keeps Add off when nothing is new, nothing is read or a title is too long, and says why', () => {
      load([module('mod_a', 'Tenses', 'Present simple')]);
      press('Fast Create');
      paste('1. Tenses\n- Present simple');
      expect(text('.outline__summary')).toContain('Nothing new');
      expect(addButton().disabled).toBeTrue();
      paste('some words');
      expect(text('.outline__summary')).toContain('No module found');
      expect(addButton().disabled).toBeTrue();
      paste(`1. ${'x'.repeat(501)}`);
      expect(text('.outline__summary')).toContain('over 500 characters');
      expect(text('.preview__module')).toContain('Too long');
      expect(addButton().disabled).toBeTrue();
    });

    it('sends the outline once, loads the list again, opens what changed, keeps what was open and closes', () => {
      load([module('mod_a', 'A', 'one'), module('mod_b', 'B')]);
      const success = spyOn(toast, 'success');
      press('Fast Create');
      paste('1. B\n- two\n2. C\n- three');
      addButton().click();
      addButton().click();
      fixture.detectChanges();
      const req = httpMock.expectOne(`${API}/courses/crs_1/outline`);
      expect(req.request.body).toEqual({ modules: [{ title: 'B', lessons: ['two'] }, { title: 'C', lessons: ['three'] }] });

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(box()).withContext('Esc while saving').not.toBeNull();

      req.flush({ addedModules: 1, addedLessons: 2, changedModuleIds: ['mod_b', 'mod_c'] });
      fixture.detectChanges();
      expect(addButton().disabled).withContext('busy until the list is back').toBeTrue();
      const scrolled: Element[] = [];
      spyOn(Element.prototype, 'scrollIntoView').and.callFake(function (this: Element) { scrolled.push(this); });
      load([module('mod_a', 'A', 'one'), module('mod_b', 'B', 'two'), module('mod_c', 'C', 'three')]);
      expect(scrolled.map(s => s.getAttribute('data-module'))).toEqual(['mod_b']);
      expect(box()).toBeNull();
      expect(success).toHaveBeenCalledOnceWith('Added 1 module and 2 lessons');
      expect(fixture.componentInstance.modulesWithLessons().map(r => r.expanded)).toEqual([true, true, true]);
      expect(titles()).toEqual(['Module 1: A', 'Module 2: B', 'Module 3: C']);

      press('Fast Create');
      expect(box().value).toBe('');
    });

    it('keeps the text and says why when saving fails, then lets the teacher try again', () => {
      load([]);
      press('Fast Create');
      paste('1. A');
      addButton().click();
      httpMock.expectOne(`${API}/courses/crs_1/outline`)
        .flush({ errors: [{ reason: 'Only teachers can do this' }] }, { status: 403, statusText: 'x' });
      fixture.detectChanges();
      expect(text('[role="alert"]')).toBe('Only teachers can do this');
      expect(box().value).toBe('1. A');
      expect(addButton().disabled).toBeFalse();
    });

    it('says the outline was saved when only the list cannot be loaded again', () => {
      load([]);
      press('Fast Create');
      paste('1. A');
      addButton().click();
      httpMock.expectOne(`${API}/courses/crs_1/outline`).flush({ addedModules: 1, addedLessons: 0, changedModuleIds: ['mod_a'] });
      httpMock.expectOne(`${API}/courses/crs_1/syllabus`).flush(null, { status: 500, statusText: 'x' });
      fixture.detectChanges();
      expect(box()).toBeNull();
      expect(text('[role="alert"]')).toContain('The outline was saved');
      press('Retry');
      load([module('mod_a', 'A')]);
      expect(titles()).toEqual(['Module 1: A']);
    });

    it('keeps the text while the panel is closed, and drops it for another course', () => {
      load([]);
      press('Fast Create');
      paste('1. A');
      press('Cancel');
      expect(box()).toBeNull();
      press('Fast Create');
      expect(box().value).toBe('1. A');

      addButton().click();
      const req = httpMock.expectOne(`${API}/courses/crs_1/outline`);
      params.next(convertToParamMap({ id: 'crs_2' }));
      fixture.detectChanges();
      load([module('mod_z', 'Z')], 'crs_2');
      req.flush({ addedModules: 1, addedLessons: 0, changedModuleIds: ['mod_a'] });
      fixture.detectChanges();
      expect(titles()).toEqual(['Module 1: Z']);
      press('Fast Create');
      expect(box().value).toBe('');
    });

    it('says nothing and breaks nothing when the page is left while saving', () => {
      load([]);
      press('Fast Create');
      paste('1. A');
      addButton().click();
      const req = httpMock.expectOne(`${API}/courses/crs_1/outline`);
      const success = spyOn(toast, 'success');
      const warn = spyOn(console, 'warn'); // where Angular says an output of a destroyed component was used
      fixture.destroy();
      req.flush({ addedModules: 1, addedLessons: 0, changedModuleIds: ['mod_a'] });
      expect(success).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    it('copies the prompt, and says so when the browser refuses', async () => {
      load([]);
      press('Fast Create');
      const own = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      const writeText = jasmine.createSpy().and.returnValues(Promise.resolve(), Promise.reject());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      try {
        const success = spyOn(toast, 'success');
        const error = spyOn(toast, 'error');
        press('Copy AI prompt');
        await Promise.resolve();
        expect(writeText).toHaveBeenCalledWith(outlinePrompt());
        expect(success).toHaveBeenCalledTimes(1);
        press('Copy AI prompt');
        await new Promise(resolve => setTimeout(resolve));
        expect(error).toHaveBeenCalledTimes(1);
      } finally {
        if (own) Object.defineProperty(navigator, 'clipboard', own);
        else delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      }
    });
  });
});
