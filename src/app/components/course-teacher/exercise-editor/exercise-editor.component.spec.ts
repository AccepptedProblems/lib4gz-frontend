import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Route, Router, Routes, provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ExerciseEditorComponent } from './exercise-editor.component';
import { ExerciseType } from '../../../shared/models';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { routes } from '../../../app.routes';
import { routerOptions } from '../../../app.config';

const MC_PASTE = `Here you go:
1. Capital of France?
a) Berlin
*b) Paris
c) Rome

2. Largest planet?
a) Mars
b) Jupiter`;

describe('ExerciseEditorComponent Fast Create', () => {
  let fixture: ComponentFixture<ExerciseEditorComponent>;
  let component: ExerciseEditorComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;
  let writeText: jasmine.Spy;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExerciseEditorComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    writeText = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ExerciseEditorComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function openSheet(type: ExerciseType): void {
    component.exerciseType.set(type);
    component.openFastCreate();
    fixture.detectChanges();
  }

  function paste(text: string): void {
    component.onFastCreateInput(text);
    tick(250);
    fixture.detectChanges();
  }

  function textOf(selector: string): string {
    return el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  it('parses a multiple-choice paste with options, stars and an intro line', fakeAsync(() => {
    openSheet(ExerciseType.MULTIPLE_CHOICE);
    paste(MC_PASTE);

    expect(component.parsedQuestions().length).toBe(2);
    expect(textOf('.fast-create-hint')).toBe('1 question has no correct answer marked.');
    expect(el.textContent).toContain('Add 2 Questions');

    component.confirmFastCreate();
    const qs = component.questions();
    expect(qs.map(q => q.content)).toEqual(['Capital of France?', 'Largest planet?']);
    expect(qs[0].meta['options']).toEqual([
      { text: 'Berlin', isCorrect: false },
      { text: 'Paris', isCorrect: true },
      { text: 'Rome', isCorrect: false },
    ]);
    expect(qs[1].meta['options'].some((o: any) => o.isCorrect)).toBeFalse();
    expect(component.showFastCreate()).toBeFalse();
  }));

  it('keeps written-answer pastes as plain questions with no options', fakeAsync(() => {
    openSheet(ExerciseType.TEXT_ANSWER);
    paste('1. Explain gravity\n2. Define mass');

    expect(el.querySelector('.fast-create-hint')).toBeNull();
    component.confirmFastCreate();
    expect(component.questions().map(q => q.meta)).toEqual([{}, {}]);
  }));

  it('shows the format of the chosen exercise type in the placeholder', () => {
    openSheet(ExerciseType.TEXT_ANSWER);
    expect(component.fastCreatePlaceholderText()).not.toContain('a)');
    openSheet(ExerciseType.MULTIPLE_CHOICE);
    expect(component.fastCreatePlaceholderText()).toContain('*b) Paris');
  });

  it('copies the prompt for the current type and confirms with a toast', fakeAsync(() => {
    const toast = TestBed.inject(ToastService);
    spyOn(toast, 'success');
    openSheet(ExerciseType.MULTIPLE_CHOICE);

    expect(textOf('.ai-prompt__title')).toBe('Let an AI write the questions for you.');
    expect(textOf('.ai-prompt__text')).toBe(
      'Copy the prompt, paste it into ChatGPT, Claude or Gemini, and add your topic. '
      + 'The reply comes back in the layout this box accepts. Paste it below.'
    );
    const button = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Copy AI prompt'))!;
    expect(button).toBeDefined();
    button.click();
    tick();

    const prompt: string = writeText.calls.mostRecent().args[0];
    expect(prompt).toContain('Put * in front of the correct option');
    expect(prompt).toContain('Material and instructions from the teacher:');
    expect(toast.success).toHaveBeenCalled();
  }));

  it('lets a multiple-choice question save with no correct answer marked', fakeAsync(() => {
    openSheet(ExerciseType.MULTIPLE_CHOICE);
    paste('1. Largest planet?\na) Mars\nb) Jupiter');
    component.confirmFastCreate();
    component.onTitleInput('Planets');

    component.saveExercise();

    expect(component.questionOptionErrors().size).toBe(0);
    expect(component.questionErrors().size).toBe(0);
  }));

  it('clicking the marked default option again clears it', () => {
    component.exerciseType.set(ExerciseType.MULTIPLE_CHOICE);
    expect(component.defaultOptions().some(o => o.isCorrect)).toBeFalse();
    component.setDefaultCorrectOption(1);
    expect(component.defaultOptions()[1].isCorrect).toBeTrue();
    component.setDefaultCorrectOption(1);
    expect(component.defaultOptions().some(o => o.isCorrect)).toBeFalse();
  });
});

describe('ExerciseEditorComponent Open answer', () => {
  let fixture: ComponentFixture<ExerciseEditorComponent>;
  let component: ExerciseEditorComponent;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExerciseEditorComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ExerciseEditorComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    component.lessonId.set('l1');
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function typeBox(): HTMLSelectElement {
    return el.querySelector<HTMLSelectElement>('#exercise-type')!;
  }

  function openOption(): HTMLOptionElement {
    return Array.from(typeBox().options).find(o => o.value === ExerciseType.OPEN_ANSWER)!;
  }

  function photoBox(): HTMLInputElement | null {
    return el.querySelector<HTMLInputElement>('.checkbox-container input[type="checkbox"]');
  }

  it('offers Open answer, and with it chosen shows the checkbox and hides the question list and Fast Create', () => {
    expect(openOption().textContent?.trim()).toBe('Open answer');
    expect(photoBox()).toBeNull();
    expect(el.querySelector('.questions-section')).not.toBeNull();

    component.onTypeChange(ExerciseType.OPEN_ANSWER);
    fixture.detectChanges();

    expect(photoBox()).not.toBeNull();
    expect(el.textContent).toContain('Students can attach photos');
    expect(el.textContent).toContain('No question list. The title is the question.');
    expect(el.querySelector('.questions-section')).toBeNull();
    expect(el.querySelector('.default-answers-section')).toBeNull();
    expect(el.textContent).not.toContain('Fast Create');
  });

  it('create with the box ticked sends the title, type and allowPhotos true, with no questions', () => {
    component.onTypeChange(ExerciseType.OPEN_ANSWER);
    component.onTitleInput('Draw a plant cell');
    fixture.detectChanges();
    photoBox()!.click();
    fixture.detectChanges();

    component.saveExercise();

    const req = httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/v1/lessons/l1/exercises'));
    expect(req.request.body).toEqual({
      title: 'Draw a plant cell', type: 'OPEN_ANSWER', settings: { allowPhotos: true },
    });
    req.flush({ id: 'e1' });
  });

  it('create with the box left unticked sends allowPhotos false', () => {
    component.onTypeChange(ExerciseType.OPEN_ANSWER);
    component.onTitleInput('Describe your day');

    component.saveExercise();

    const req = httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/v1/lessons/l1/exercises'));
    expect(req.request.body).toEqual({
      title: 'Describe your day', type: 'OPEN_ANSWER', settings: { allowPhotos: false },
    });
    req.flush({ id: 'e1' });
  });

  it('skips the question rules but still needs a title', () => {
    component.onTypeChange(ExerciseType.OPEN_ANSWER);

    component.saveExercise();

    httpMock.expectNone(() => true);
    expect(component.titleError()).toBe('Title is required');
    expect(component.questionsError()).toBeNull();
    expect(component.questionErrors().size).toBe(0);
  });

  it('keeps today\'s rules when a new exercise switches between types', () => {
    component.onTitleInput('Planets');
    component.onTypeChange(ExerciseType.OPEN_ANSWER);
    component.onTypeChange(ExerciseType.TEXT_ANSWER);

    component.saveExercise();

    httpMock.expectNone(() => true);
    expect(component.questionsError()).toBe('At least one question is required');
  });

  it('locks the type box of a saved Open answer exercise', () => {
    component.exerciseId.set('e1');
    component.exerciseType.set(ExerciseType.OPEN_ANSWER);
    fixture.detectChanges();
    expect(typeBox().disabled).toBeTrue();

    component.onTypeChange(ExerciseType.TEXT_ANSWER);
    expect(component.exerciseType()).toBe(ExerciseType.OPEN_ANSWER);
  });

  it('greys the Open answer option of a saved exercise of another type, and leaves the others usable', () => {
    component.exerciseId.set('e1');
    fixture.detectChanges();

    expect(typeBox().disabled).toBeFalse();
    expect(openOption().disabled).toBeTrue();
    const others = Array.from(typeBox().options).filter(o => o.value !== ExerciseType.OPEN_ANSWER);
    expect(others.every(o => !o.disabled)).toBeTrue();

    component.onTypeChange(ExerciseType.OPEN_ANSWER);
    expect(component.exerciseType()).toBe(ExerciseType.TEXT_ANSWER);
  });

  it('leaves the Open answer option usable while the exercise is new', () => {
    expect(openOption().disabled).toBeFalse();
  });
});

@Component({ template: '' })
class StubComponent {}

/** One of the app's two exercise editor routes, with its own guard, rendering the editor directly instead of lazy-loading it. */
function editorRoute(path: string): Route {
  const manage = routes.find(r => r.path === 'course/:id/manage')!;
  const frame = manage.children!.find(r => r.children?.some(c => c.path === path))!;
  const { loadComponent, ...rest } = frame.children!.find(r => r.path === path)!;
  return { ...rest, component: ExerciseEditorComponent };
}

const NEW_URL = '/course/c1/manage/exercise/new?lessonId=l1';
const EDIT_URL = '/course/c1/manage/exercise/e1/edit';
const LESSON_URL = '/course/c1/manage/material/lesson/l1';

describe('ExerciseEditorComponent leaving', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  let location: Location;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    const testRoutes: Routes = [
      { path: '', pathMatch: 'full', component: StubComponent },
      {
        path: 'course/:id/manage',
        children: [
          editorRoute('exercise/new'),
          editorRoute('exercise/:exerciseId/edit'),
          { path: 'material', component: StubComponent },
          { path: 'material/lesson/:lessonId', component: StubComponent },
        ],
      },
      { path: 'elsewhere', component: StubComponent },
    ];
    TestBed.configureTestingModule({
      providers: [
        provideRouter(testRoutes, withRouterConfig(routerOptions)),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  /** Lets waiting promises and zero-delay timers run, then renders. */
  async function settle(): Promise<void> {
    await new Promise(r => setTimeout(r));
    harness.detectChanges();
  }

  /** Opens the create editor for lesson l1. */
  function openNew(): Promise<ExerciseEditorComponent> {
    return harness.navigateByUrl(NEW_URL, ExerciseEditorComponent);
  }

  /** Opens the edit editor for exercise e1 and answers its two loads: the exercise and its one question. */
  async function openEdit(
    type: ExerciseType = ExerciseType.TEXT_ANSWER,
    settings: Record<string, any> = {},
  ): Promise<ExerciseEditorComponent> {
    const editor = await harness.navigateByUrl(EDIT_URL, ExerciseEditorComponent);
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/exercises/e1')).flush({
      id: 'e1', lessonId: 'l1', title: 'Planets', type,
      settings, orderIndex: 0, createdAt: 0, updatedAt: 0,
    });
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/exercises/e1/questions')).flush([
      { id: 'q1', content: 'Largest planet?', orderIndex: 0, meta: {} },
    ]);
    harness.detectChanges();
    return editor;
  }

  /** The unsaved-changes dialog on screen, or null. */
  function leaveDialog(): HTMLElement | null {
    return document.querySelector('[role="dialog"][aria-label="Unsaved Changes"]');
  }

  /** Presses one of the open leave dialog's two buttons by its label. */
  function press(label: 'Leave' | 'Stay'): void {
    const button = Array.from(leaveDialog()!.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
    button.click();
  }

  /** Every unsaved-changes dialog on the page. */
  function dialogCount(): number {
    return document.querySelectorAll('[role="dialog"][aria-label="Unsaved Changes"]').length;
  }

  /** Clicks the breadcrumb link with this label, as a person would. */
  function clickCrumb(label: string): void {
    const link = Array.from(document.querySelectorAll<HTMLAnchorElement>('lib-breadcrumb a'))
      .find(a => a.textContent?.trim() === label)!;
    link.click();
  }

  /** A navigation's answer, or 'waiting' while it still waits on the guard. */
  async function outcome(nav: Promise<boolean>): Promise<boolean | 'waiting'> {
    return Promise.race([nav, settle().then(() => 'waiting' as const)]);
  }

  it('asks on a link while dirty, keeps the address until answered, and Stay keeps the edits', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    clickCrumb('Course Management');
    await settle();
    expect(dialogCount()).toBe(1);
    expect(router.url).toBe(NEW_URL);
    expect(location.path()).toBe(NEW_URL);

    press('Stay');
    await settle();
    expect(leaveDialog()).toBeNull();
    expect(location.path()).toBe(NEW_URL);
    expect(editor.exerciseTitle()).toBe('Draft');
    expect(editor.isDirty()).toBeTrue();
  });

  it('Leave goes where the person was going, not to a fixed place', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    clickCrumb('Course Management');
    await settle();
    press('Leave');
    await settle();
    expect(location.path()).toBe('/course/c1/manage/material');
    expect(leaveDialog()).toBeNull();
  });

  it('asks on the browser Back button; Stay puts the address back and keeps the edits', async () => {
    router.setUpLocationChangeListener(); // the app's bootstrap does this; a test bed does not
    await harness.navigateByUrl('/elsewhere');
    const editor = await openNew();
    editor.onTitleInput('Draft');

    location.back();
    await settle();
    expect(dialogCount()).toBe(1);
    expect(router.url).toBe(NEW_URL);
    press('Stay');
    await settle();
    expect(leaveDialog()).toBeNull();
    expect(location.path()).toBe(NEW_URL);
    expect(editor.exerciseTitle()).toBe('Draft');
  });

  it('asks on the browser Back button; Leave goes back', async () => {
    router.setUpLocationChangeListener(); // the app's bootstrap does this; a test bed does not
    await harness.navigateByUrl('/elsewhere');
    const editor = await openNew();
    editor.onTitleInput('Draft');

    location.back();
    await settle();
    expect(dialogCount()).toBe(1);
    press('Leave');
    await settle();
    expect(location.path()).toBe('/elsewhere');
  });

  it('Back, Stay, Back again, Leave lands on the page before the editor, not one further', async () => {
    router.setUpLocationChangeListener(); // the app's bootstrap does this; a test bed does not
    await harness.navigateByUrl('/elsewhere');
    await harness.navigateByUrl(LESSON_URL);
    const editor = await openNew();
    editor.onTitleInput('Draft');

    location.back();
    await settle();
    press('Stay');
    await settle();
    expect(location.path()).withContext('after Back and Stay').toBe(NEW_URL);

    location.back();
    await settle();
    expect(dialogCount()).toBe(1);
    press('Leave');
    await settle();
    expect(location.path()).withContext('after second Back and Leave').toBe(LESSON_URL);

    location.forward();
    await settle();
    expect(location.path()).withContext('Forward returns to the editor').toBe(NEW_URL);
  });

  it('leaves with no question when nothing changed', async () => {
    const editor = await openNew();
    const guard = spyOn(editor, 'canLeave').and.callThrough();

    expect(await outcome(router.navigateByUrl('/elsewhere'))).toBeTrue();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(location.path()).toBe('/elsewhere');
  });

  it('leaves with no question while the exercise loads or after its load failed', async () => {
    let editor = await harness.navigateByUrl(EDIT_URL, ExerciseEditorComponent);
    expect(await outcome(router.navigateByUrl('/elsewhere'))).toBeTrue();
    httpMock.match(() => true).forEach(r => expect(r.cancelled).toBeTrue());

    editor = await harness.navigateByUrl(EDIT_URL, ExerciseEditorComponent);
    httpMock.expectOne(r => r.url.endsWith('/v1/exercises/e1')).flush('', { status: 500, statusText: 'Server Error' });
    httpMock.match(r => r.url.endsWith('/v1/exercises/e1/questions'));
    harness.detectChanges();
    expect(editor.screenState()).toBe('error');
    expect(await outcome(router.navigateByUrl('/elsewhere'))).toBeTrue();
  });

  it('a save on the create path leaves with no question', async () => {
    const editor = await openNew();
    editor.onTitleInput('Planets');
    editor.questions.set([{ id: null, content: 'Largest planet?', orderIndex: 0, meta: {}, isNew: true, isEditing: false }]);
    const guard = spyOn(editor, 'canLeave').and.callThrough();

    editor.saveExercise();
    httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/v1/lessons/l1/exercises')).flush({ id: 'e1' });
    await settle();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(leaveDialog()).toBeNull();
    expect(location.path()).toBe(LESSON_URL);
  });

  it('a save on the edit path leaves with no question', async () => {
    const editor = await openEdit();
    editor.onTitleInput('Planets, again');
    const guard = spyOn(editor, 'canLeave').and.callThrough();

    editor.saveExercise();
    httpMock.expectOne(r => r.method === 'PATCH' && r.url.endsWith('/v1/exercises/e1')).flush({ id: 'e1' });
    await settle();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(leaveDialog()).toBeNull();
    expect(location.path()).toBe(LESSON_URL);
  });

  it('ticking the photo box counts as an unsaved edit and the leave question asks', async () => {
    const editor = await openEdit(ExerciseType.OPEN_ANSWER, { allowPhotos: false });
    expect(editor.isDirty()).toBeFalse();

    document.querySelector<HTMLInputElement>('.checkbox-container input[type="checkbox"]')!.click();
    harness.detectChanges();
    expect(editor.isDirty()).toBeTrue();

    const nav = router.navigateByUrl('/elsewhere');
    expect(await outcome(nav)).toBe('waiting');
    expect(dialogCount()).toBe(1);
    press('Stay');
    expect(await nav).toBeFalse();
  });

  it('an Open answer edit sends the title and settings, keeps other keys, and makes no question call', async () => {
    const editor = await openEdit(ExerciseType.OPEN_ANSWER, { allowPhotos: false, other: 7 });
    expect(editor.allowPhotos()).toBeFalse();
    editor.onTitleInput('Planets, again');
    document.querySelector<HTMLInputElement>('.checkbox-container input[type="checkbox"]')!.click();

    editor.saveExercise();

    const req = httpMock.expectOne(r => r.method === 'PATCH' && r.url.endsWith('/v1/exercises/e1'));
    expect(req.request.body).toEqual({
      title: 'Planets, again', type: 'OPEN_ANSWER', settings: { allowPhotos: true, other: 7 },
    });
    req.flush({ id: 'e1' });
    await settle(); // httpMock.verify() in afterEach fails on any question batch call
  });

  it('a failed save stays dirty and still asks', async () => {
    const editor = await openEdit();
    editor.onTitleInput('Planets, again');

    editor.saveExercise();
    httpMock.expectOne(r => r.method === 'PATCH').flush('', { status: 500, statusText: 'Server Error' });
    await settle();
    expect(editor.isDirty()).toBeTrue();
    expect(location.path()).toBe(EDIT_URL);

    const nav = router.navigateByUrl('/elsewhere');
    expect(await outcome(nav)).toBe('waiting');
    expect(dialogCount()).toBe(1);
    press('Stay');
    expect(await nav).toBeFalse();
  });

  it('a save that lands while the question is open closes it and leaves after the save', async () => {
    const editor = await openNew();
    editor.onTitleInput('Planets');
    editor.questions.set([{ id: null, content: 'Largest planet?', orderIndex: 0, meta: {}, isNew: true, isEditing: false }]);
    editor.saveExercise();

    const nav = router.navigateByUrl('/elsewhere');
    await settle();
    expect(dialogCount()).toBe(1);

    httpMock.expectOne(r => r.method === 'POST').flush({ id: 'e1' });
    await settle();
    expect(await nav).toBeFalse();
    expect(leaveDialog()).toBeNull();
    expect(location.path()).toBe(LESSON_URL);
  });

  it("the editor's Cancel while dirty asks exactly once", async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');
    const guard = spyOn(editor, 'canLeave').and.callThrough();

    const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('.header-actions button'))
      .find(b => b.textContent?.trim() === 'Cancel')!;
    cancel.click();
    await settle();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(dialogCount()).toBe(1);

    press('Leave');
    await settle();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(location.path()).toBe(LESSON_URL);
  });

  it("the editor's goBack while dirty asks exactly once; Stay keeps the page", async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');
    const guard = spyOn(editor, 'canLeave').and.callThrough();

    editor.goBack();
    await settle();
    expect(guard).toHaveBeenCalledTimes(1);
    expect(dialogCount()).toBe(1);
    press('Stay');
    await settle();
    expect(location.path()).toBe(NEW_URL);
    expect(leaveDialog()).toBeNull();
  });

  it('a second ask while the dialog is open ends the first as Stay and keeps one dialog', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    const first = editor.canLeave();
    const second = editor.canLeave();
    expect(await first).toBeFalse();
    harness.detectChanges();
    expect(dialogCount()).toBe(1);
    press('Leave');
    expect(await second).toBeTrue();
  });

  it('a second navigation while the dialog is open: Leave goes to the newer one', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    const older = router.navigateByUrl('/elsewhere');
    await settle();
    const newer = router.navigateByUrl('/');
    await settle();
    expect(await older).toBeFalse();
    expect(dialogCount()).toBe(1);
    press('Leave');
    expect(await newer).toBeTrue();
    expect(location.path()).toBe('');
  });

  it('Escape and a backdrop click answer Stay, so a later navigation still works', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    let nav = router.navigateByUrl('/elsewhere');
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await nav).toBeFalse();
    await settle();
    expect(leaveDialog()).toBeNull();

    nav = router.navigateByUrl('/elsewhere');
    await settle();
    document.querySelector<HTMLElement>('.dialog-backdrop')!.click();
    expect(await nav).toBeFalse();
    await settle();
    expect(leaveDialog()).toBeNull();

    nav = router.navigateByUrl('/elsewhere');
    await settle();
    press('Leave');
    expect(await nav).toBeTrue();
  });

  it('the question asked over the open Fast Create sheet keeps the sheet and its text on Stay', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');
    editor.openFastCreate();
    editor.onFastCreateInput('1. Largest planet?');
    harness.detectChanges();

    const nav = router.navigateByUrl('/elsewhere');
    await settle();
    expect(dialogCount()).toBe(1);
    press('Stay');
    expect(await nav).toBeFalse();
    expect(editor.showFastCreate()).toBeTrue();
    expect(editor.fastCreateText()).toBe('1. Largest planet?');
  });

  it('the page destroyed while the dialog is open answers Stay', async () => {
    const editor = await openNew();
    editor.onTitleInput('Draft');

    const answer = editor.canLeave();
    harness.fixture.destroy();
    expect(await answer).toBeFalse();
  });

  it('keeps warning on closing the tab while dirty', async () => {
    const editor = await openNew();
    const clean = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    editor.onBeforeUnload(clean);
    expect(clean.defaultPrevented).toBeFalse();

    editor.onTitleInput('Draft');
    const dirty = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    editor.onBeforeUnload(dirty);
    expect(dirty.defaultPrevented).toBeTrue();
  });
});

describe('ExerciseEditorComponent type box', () => {
  let harness: RouterTestingHarness;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{
          path: 'course/:id/manage',
          children: [editorRoute('exercise/new'), editorRoute('exercise/:exerciseId/edit')],
        }], withRouterConfig(routerOptions)),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  /** Opens the edit editor for exercise e1 of the given type through the real load. */
  async function openEdit(type: ExerciseType): Promise<ExerciseEditorComponent> {
    const editor = await harness.navigateByUrl(EDIT_URL, ExerciseEditorComponent);
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/exercises/e1')).flush({
      id: 'e1', lessonId: 'l1', title: 'Planets', type,
      settings: {}, orderIndex: 0, createdAt: 0, updatedAt: 0,
    });
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/exercises/e1/questions')).flush([]);
    harness.detectChanges();
    return editor;
  }

  function typeBox(): HTMLSelectElement {
    return harness.routeNativeElement!.querySelector<HTMLSelectElement>('#exercise-type')!;
  }

  /** What the box shows: its DOM value and the text of its selected option. */
  function shown(): [string, string] {
    const box = typeBox();
    return [box.value, box.options[box.selectedIndex]?.textContent?.trim() ?? ''];
  }

  function pick(value: ExerciseType): void {
    typeBox().value = value;
    typeBox().dispatchEvent(new Event('change'));
    harness.detectChanges();
  }

  it('shows Open answer on the edit page of an Open answer exercise, locked', async () => {
    await openEdit(ExerciseType.OPEN_ANSWER);
    expect(shown()).toEqual([ExerciseType.OPEN_ANSWER, 'Open answer']);
    expect(typeBox().disabled).toBeTrue();
  });

  it('shows Multiple Choice on the edit page of a multiple-choice exercise, with Open answer greyed', async () => {
    await openEdit(ExerciseType.MULTIPLE_CHOICE);
    expect(shown()).toEqual([ExerciseType.MULTIPLE_CHOICE, 'Multiple Choice']);
    const open = Array.from(typeBox().options).find(o => o.value === ExerciseType.OPEN_ANSWER)!;
    expect(open.disabled).toBeTrue();
    expect(typeBox().disabled).toBeFalse();
  });

  it('shows Text Answer on the edit page of a text exercise', async () => {
    await openEdit(ExerciseType.TEXT_ANSWER);
    expect(shown()).toEqual([ExerciseType.TEXT_ANSWER, 'Text Answer']);
  });

  it('follows a later change of the kind on the edit page', async () => {
    const editor = await openEdit(ExerciseType.MULTIPLE_CHOICE);
    editor.onTypeChange(ExerciseType.TEXT_ANSWER);
    harness.detectChanges();
    expect(shown()).toEqual([ExerciseType.TEXT_ANSWER, 'Text Answer']);
  });

  it('follows the kind picked by hand on a new exercise, and a change made by the page after it', async () => {
    const editor = await harness.navigateByUrl(NEW_URL, ExerciseEditorComponent);
    expect(shown()).toEqual([ExerciseType.TEXT_ANSWER, 'Text Answer']);

    pick(ExerciseType.MULTIPLE_CHOICE);
    expect(editor.exerciseType()).toBe(ExerciseType.MULTIPLE_CHOICE);
    expect(shown()).toEqual([ExerciseType.MULTIPLE_CHOICE, 'Multiple Choice']);

    pick(ExerciseType.OPEN_ANSWER);
    expect(editor.exerciseType()).toBe(ExerciseType.OPEN_ANSWER);
    expect(shown()).toEqual([ExerciseType.OPEN_ANSWER, 'Open answer']);

    editor.onTypeChange(ExerciseType.TEXT_ANSWER);
    harness.detectChanges();
    expect(shown()).toEqual([ExerciseType.TEXT_ANSWER, 'Text Answer']);
  });
});
