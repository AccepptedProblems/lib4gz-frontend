import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { LessonBoardComponent } from './lesson-board.component';
import { CourseLessonComponent } from '../course-lesson/course-lesson.component';
import { AuthService, BoardService } from '../../../services';
import { BoardNoteFace, BoardResponse } from '../../../shared/models';
import { ToastService } from '../../../shared/components/toast/toast.component';

function note(id: string, x: number, y: number, authorId = 'usr_other'): BoardNoteFace {
  return { id, x, y, tilt: 1.5, color: 'PINK', author: { id: authorId, name: 'An', avatarUrl: null }, reactionCount: 2, commentCount: 3, createdAt: 0 };
}

function board(notes: BoardNoteFace[], more: Partial<BoardResponse> = {}): BoardResponse {
  return { width: 2000, height: 1500, noteSize: 240, gap: 20, maxNotes: 15, maxNotesPerPerson: 2, myNoteCount: 0, notes, ...more };
}

describe('LessonBoardComponent', () => {
  let fixture: ComponentFixture<LessonBoardComponent>;
  let component: LessonBoardComponent;
  let service: jasmine.SpyObj<BoardService>;
  const isTeacher = signal(false);
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function create(answer: BoardResponse): void {
    service.get.and.returnValue(of(answer));
    fixture = TestBed.createComponent(LessonBoardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    // A board of 1000 by 750 pixels at the page's corner: one pixel is two board points.
    const surface = element('.surface');
    spyOn(surface, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 1000, 750));
    spyOn(element('.slate'), 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 1000, 750));
  }

  const element = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const lessonId = signal('les_1');
  const surfaceHas = (state: 'free' | 'blocked') => element('.surface').classList.contains(`surface--${state}`);

  /** A press and its click at a pixel of the slate. */
  function tap(x: number, y: number, pointerType = 'mouse'): void {
    pointer('pointerdown', x, y, pointerType);
    // Not a PointerEvent: the click must not be what says whether a finger made it.
    element('.surface').dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true }));
    fixture.detectChanges();
  }

  /** Opens the composer through the menu. */
  function openComposer(x: number, y: number): void {
    tap(x, y);
    element('[role="menuitem"]').click();
    fixture.detectChanges();
  }

  function pointer(type: string, x: number, y: number, pointerType = 'mouse'): void {
    element('.surface').dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType, bubbles: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    isTeacher.set(false);
    lessonId.set('les_1');
    service = jasmine.createSpyObj<BoardService>('BoardService', ['get', 'pin', 'move', 'getNote']);
    service.getNote.and.returnValue(new Subject());
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: BoardService, useValue: service },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_me' }) } },
        { provide: CourseLessonComponent, useValue: { lessonId, isTeacher } },
      ],
    });
  });

  it('draws one face per note with its name and counts', () => {
    create(board([note('bnt_1', 500, 500), note('bnt_2', 1000, 500)]));
    expect(service.get).toHaveBeenCalledOnceWith('les_1');
    expect(fixture.nativeElement.querySelectorAll('.note').length).toBe(2);
    expect(element('.note').getAttribute('aria-label')).toBe('Note by An, reactions 2, comments 3');
  });

  it('shows the hand over a free spot, its blocked look beside a note, and neither over a note', () => {
    create(board([note('bnt_1', 500, 500)]));
    pointer('pointermove', 600, 500);
    expect(surfaceHas('free')).toBeTrue();
    pointer('pointermove', 260, 360);
    expect(surfaceHas('blocked')).toBeTrue();
    element('.note').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true }));
    fixture.detectChanges();
    expect(surfaceHas('free') || surfaceHas('blocked')).toBeFalse();
  });

  it('turns the hand blocked when a reload puts a note under a pointer at rest', () => {
    create(board([]));
    pointer('pointermove', 600, 500);
    service.get.and.returnValue(of(board([note('bnt_2', 1200, 1000)])));
    component.reload();
    fixture.detectChanges();
    expect(surfaceHas('blocked')).toBeTrue();
  });

  it('keeps the plain pointer and opens no menu when the board is full, and still opens a note', () => {
    const notes = Array.from({ length: 15 }, (_, i) => note(`bnt_${i}`, 120 + (i % 5) * 300, 120 + Math.floor(i / 5) * 300));
    create(board(notes));
    expect(text()).toContain('This board is full.');
    pointer('pointermove', 900, 700);
    tap(900, 700);
    expect(surfaceHas('free') || surfaceHas('blocked')).toBeFalse();
    expect(element('[role="menu"]')).toBeNull();

    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    element('.note').click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ note: 'bnt_0' });
  });

  it('gives a student whose allowance is used no hand and no menu, and the teacher both', () => {
    create(board([], { myNoteCount: 2 }));
    expect(text()).toContain('You already have 2 notes on this board.');
    pointer('pointermove', 500, 400);
    tap(500, 400);
    expect(surfaceHas('free')).toBeFalse();
    expect(element('[role="menu"]')).toBeNull();

    isTeacher.set(true);
    fixture.detectChanges();
    pointer('pointermove', 500, 400);
    tap(500, 400);
    expect(surfaceHas('free')).toBeTrue();
    expect(element('[role="menu"]')).not.toBeNull();
  });

  it('opens a menu on a free spot, focused, and the composer from it for the spot slid inward', () => {
    create(board([note('bnt_1', 500, 500)]));
    tap(5, 700);
    expect(element('app-board-composer')).toBeNull();
    const item = element('[role="menuitem"]');
    expect(item.textContent).toContain('Create a new note');
    expect(document.activeElement).toBe(item);
    item.click();
    fixture.detectChanges();
    expect(component.spot()).toEqual({ x: 120, y: 1380 });
    expect(element('app-board-composer')).not.toBeNull();
    expect(element('[role="menu"]')).toBeNull();
  });

  it('closes the menu on Escape, a click elsewhere on the board and a click off it', () => {
    create(board([]));
    const closers = [
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => tap(700, 500),
      () => document.body.click(),
    ];
    for (const close of closers) {
      tap(300, 300);
      expect(element('[role="menu"]')).not.toBeNull();
      close();
      fixture.detectChanges();
      expect(element('[role="menu"]')).toBeNull();
    }
    expect(component.spot()).toBeNull();
  });

  it('closes the menu for good when a reload rules it out', () => {
    create(board([]));
    tap(600, 500);
    service.get.and.returnValue(of(board([note('bnt_2', 1200, 1000)])));
    component.reload();
    fixture.detectChanges();
    expect(element('[role="menu"]')).toBeNull();
    service.get.and.returnValue(of(board([])));
    component.reload();
    fixture.detectChanges();
    expect(element('[role="menu"]')).toBeNull();
  });

  it('gives the focus back to the board when Escape closes the menu', () => {
    create(board([]));
    tap(300, 300);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(element('.surface'));
  });

  it('is free of a move and a drag left on their way when the lesson changes', () => {
    create(board([note('bnt_1', 500, 500, 'usr_me')]));
    const answer = new Subject<BoardNoteFace>();
    service.move.and.returnValue(answer);
    component.move.set('bnt_1');
    fixture.detectChanges();
    tap(700, 400, 'touch');
    component.onDragStart();
    service.get.and.returnValue(of(board([note('bnt_9', 500, 500)])));
    lessonId.set('les_2');
    TestBed.flushEffects();
    fixture.detectChanges();
    expect(component.writing()).toBeFalse();
    expect(component.move()).toBeNull();
    answer.error(new HttpErrorResponse({ status: 409, error: { errors: [{ reason: 'This board is full.' }] } }));
    fixture.detectChanges();
    expect(component.notice()).toBe('');
    expect(component.board()!.notes[0].id).toBe('bnt_9');
    // A drag left open would swallow this. The surface element stays, with its measured size.
    pointer('pointermove', 700, 500);
    expect(surfaceHas('free')).toBeTrue();
  });

  it('says "No room here" to a finger on a taken spot, nothing to a mouse, and gives a finger the menu on a free one', () => {
    create(board([note('bnt_1', 500, 500)]));
    const toast = spyOn(TestBed.inject(ToastService), 'info');
    tap(260, 360);
    expect(toast).not.toHaveBeenCalled();
    tap(260, 360, 'touch');
    expect(toast).toHaveBeenCalledOnceWith('No room here');
    expect(element('[role="menu"]')).toBeNull();
    tap(700, 500, 'touch');
    expect(element('[role="menu"]')).not.toBeNull();
  });

  it('pins the draft with no pictures', () => {
    create(board([]));
    service.pin.and.returnValue(new Subject());
    openComposer(500, 400);
    component.draftColor.set('BLUE');
    component.draftContent.set('Hello');
    component.pin();
    expect(service.pin).toHaveBeenCalledOnceWith('les_1', { x: 1000, y: 800, color: 'BLUE', content: 'Hello', attachmentIds: [] });
  });

  it('keeps the text when the spot was taken, and shows the sentence', () => {
    create(board([]));
    const sentence = 'Someone just pinned a note here. Pick another spot.';
    service.pin.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { errors: [{ reason: sentence }] } })));
    openComposer(500, 400);
    component.draftContent.set('Hello');
    component.pin();
    fixture.detectChanges();
    expect(text()).toContain(sentence);
    expect(element('app-board-composer')).toBeNull();
    expect(component.draftContent()).toBe('Hello');
    expect(service.get).toHaveBeenCalledTimes(2);
  });

  it('keeps the composer while a pin is on its way, so a refusal is seen', () => {
    create(board([]));
    const answer = new Subject<never>();
    service.pin.and.returnValue(answer);
    openComposer(500, 400);
    component.draftContent.set('Hello');
    component.pin();
    component.closeComposer();
    expect(component.spot()).not.toBeNull();
    answer.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(text()).toContain('Could not pin the note.');
  });

  it('loads the board of the next lesson and is free to write again, though a write was on its way', () => {
    create(board([]));
    const answer = new Subject<never>();
    service.pin.and.returnValue(answer);
    openComposer(500, 400);
    component.draftContent.set('Hello');
    component.pin();
    service.get.calls.reset();
    service.get.and.returnValue(of(board([note('bnt_9', 500, 500)])));
    lessonId.set('les_2');
    TestBed.flushEffects();
    fixture.detectChanges();
    expect(service.get).toHaveBeenCalledOnceWith('les_2');
    expect(component.writing()).toBeFalse();
    expect(component.draftContent()).toBe('');
    expect(element('app-board-composer')).toBeNull();
    // The late refusal belongs to the lesson left behind.
    answer.error(new HttpErrorResponse({ status: 409, error: { errors: [{ reason: 'This board is full.' }] } }));
    fixture.detectChanges();
    expect(component.notice()).toBe('');
  });

  it('puts the note back when a move is refused, and says why', () => {
    const own = note('bnt_1', 500, 500, 'usr_me');
    create(board([own]));
    const sentence = 'Someone just pinned a note here. Pick another spot.';
    const answer = new Subject<BoardNoteFace>();
    service.move.and.returnValue(answer);
    component.move.set('bnt_1');
    fixture.detectChanges();
    tap(700, 400, 'touch');
    expect(component.board()!.notes[0]).toEqual(jasmine.objectContaining({ x: 1400, y: 800 }));
    answer.error(new HttpErrorResponse({ status: 409, error: { errors: [{ reason: sentence }] } }));
    fixture.detectChanges();
    expect(component.board()!.notes[0]).toEqual(jasmine.objectContaining({ x: 500, y: 500 }));
    expect(text()).toContain(sentence);
    expect(component.move()).toBe('bnt_1');
  });

  it('gives up a move when a reload no longer holds the note', () => {
    create(board([note('bnt_1', 500, 500, 'usr_me')]));
    component.move.set('bnt_1');
    service.get.and.returnValue(of(board([])));
    component.reload();
    expect(component.move()).toBeNull();
  });

  it('moves the note named by `move` to the tapped spot', () => {
    create(board([note('bnt_1', 500, 500, 'usr_me')], { myNoteCount: 2 }));
    service.move.and.returnValue(of(note('bnt_1', 1400, 800, 'usr_me')));
    component.move.set('bnt_1');
    fixture.detectChanges();
    tap(700, 400, 'touch');
    expect(service.move).toHaveBeenCalledOnceWith('bnt_1', { x: 1400, y: 800 });
    expect(component.move()).toBeNull();
  });

  it('a press on a note puts it in the address', () => {
    create(board([note('bnt_1', 500, 500)]));
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    element('.note').click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ note: 'bnt_1' });
    expect(component.spot()).toBeNull();
  });

  it('a real drag moves the author\'s note to a free spot, and nothing onto a taken one', fakeAsync(() => {
    create(board([note('bnt_1', 500, 500, 'usr_me'), note('bnt_2', 1500, 500)]));
    service.move.and.returnValue(new Subject());
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '1000px';
    host.style.height = '900px';
    const surface = element('.surface');
    (surface.getBoundingClientRect as jasmine.Spy).and.callThrough();
    const unit = surface.getBoundingClientRect().width / 2000;

    // Drags the first note by board points.
    const drag = (dx: number, dy: number) => {
      const slot = element('.slot');
      const from = slot.getBoundingClientRect();
      const at = (x: number, y: number) => ({ clientX: from.x + 20 + x * unit, clientY: from.y + 20 + y * unit, bubbles: true, button: 0, buttons: 1, detail: 1 });
      slot.dispatchEvent(new MouseEvent('mousedown', at(0, 0)));
      document.dispatchEvent(new MouseEvent('mousemove', at(dx / 2, dy / 2)));
      document.dispatchEvent(new MouseEvent('mousemove', at(dx, dy)));
      fixture.detectChanges();
      document.dispatchEvent(new MouseEvent('mouseup', at(dx, dy)));
      flush();
      fixture.detectChanges();
    };

    drag(1000, 0);
    expect(service.move).not.toHaveBeenCalled();
    // Over the other note the dragged one says it cannot stay.
    let blocked = false;
    const watch = new MutationObserver(() => undefined);
    watch.observe(element('.slot'), { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    drag(1000, 0);
    blocked = watch.takeRecords().some(r => r.oldValue?.includes('slot--blocked'));
    watch.disconnect();
    expect(blocked).toBeTrue();
    expect(service.move).not.toHaveBeenCalled();

    drag(0, 600);
    expect(service.move).toHaveBeenCalledTimes(1);
    const [id, spot] = service.move.calls.mostRecent().args;
    expect(id).toBe('bnt_1');
    // Screen pixels are whole or fractional at will, so the spot is near, not exact.
    expect(Math.abs(spot.x - 500)).toBeLessThan(5);
    expect(Math.abs(spot.y - 1100)).toBeLessThan(5);
    expect(element('.slot').style.transform).toBe('');
    expect(component.spot()).toBeNull();
    // The 30 second reload's timer must not outlive the test.
    fixture.destroy();
  }));

  it('opens the post of the note `?note=` names', () => {
    query.next(convertToParamMap({ note: 'bnt_1' }));
    create(board([note('bnt_1', 500, 500)]));
    expect(element('app-board-post [role="dialog"]')).not.toBeNull();
    expect(service.getNote).toHaveBeenCalledOnceWith('bnt_1');
  });

  it('opens a post when `?note=` appears on a board already shown, and another for another note', () => {
    create(board([note('bnt_1', 500, 500)]));
    expect(element('app-board-post')).toBeNull();
    query.next(convertToParamMap({ note: 'bnt_1' }));
    fixture.detectChanges();
    query.next(convertToParamMap({ note: 'bnt_2' }));
    fixture.detectChanges();
    expect(service.getNote.calls.allArgs()).toEqual([['bnt_1'], ['bnt_2']]);
    query.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(element('app-board-post')).toBeNull();
  });

  it('says a note that is gone was removed, and clears `?note=`', () => {
    service.getNote.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    create(board([]));
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    query.next(convertToParamMap({ note: 'bnt_gone' }));
    fixture.detectChanges();
    expect(element('.messages').textContent).toContain('This was removed.');
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ note: null, comment: null });
  });

  it('keeps the refusal line while a note is dragged and clears it when the drag ends', fakeAsync(() => {
    const own = note('bnt_1', 500, 500, 'usr_me');
    create(board([own]));
    component.notice.set('This board is full.');
    component.onDragStart();
    expect(component.notice()).toBe('This board is full.');
    component.onDragEnd(own, { source: { reset: () => undefined, getFreeDragPosition: () => ({ x: 0, y: 0 }) } } as never);
    expect(component.notice()).toBe('');
    flush();
    fixture.destroy();
  }));

  it('pins with the pictures of the draft, and keeps them when the pin is refused', () => {
    create(board([]));
    service.pin.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    openComposer(500, 400);
    component.pictures.pictures.set([{ id: 'bat_1', url: 'data:,' } as never]);
    component.draftContent.set('Hello');
    component.pin();
    expect(service.pin.calls.mostRecent().args[1].attachmentIds).toEqual(['bat_1']);
    expect(component.pictures.ids()).toEqual(['bat_1']);
  });

  it('keeps Pin disabled for blank text, pictures or not', () => {
    create(board([]));
    openComposer(500, 400);
    component.pictures.pictures.set([{ id: 'bat_1', url: 'data:,' } as never]);
    component.draftContent.set('  ');
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.dialog__actions button');
    expect((buttons[1] as HTMLButtonElement).disabled).toBeTrue();
  });

  it('reads the board again when a post closes', () => {
    create(board([note('bnt_1', 500, 500)]));
    query.next(convertToParamMap({ note: 'bnt_1' }));
    fixture.detectChanges();
    expect(service.get).toHaveBeenCalledTimes(1);
    query.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(service.get).toHaveBeenCalledTimes(2);
  });

  it('clears the removed line when another note is pressed or `?note=` names one', () => {
    create(board([note('bnt_1', 500, 500)]));
    spyOn(TestBed.inject(Router), 'navigate');
    component.notice.set('This was removed.');
    element('.note').click();
    expect(component.notice()).toBe('');
    component.notice.set('This was removed.');
    query.next(convertToParamMap({ note: 'bnt_2' }));
    expect(component.notice()).toBe('');
    component.notice.set('This board is full.');
    query.next(convertToParamMap({ note: 'bnt_3' }));
    expect(component.notice()).toBe('This board is full.');
  });

  it('pins a tagged note with the token, the box holding the name', () => {
    create(board([]));
    service.pin.and.returnValue(new Subject());
    openComposer(500, 400);
    component.draftContent.set('Hi @An');
    component.draftPeople.set([{ id: 'usr_an', name: 'An', avatarUrl: null }]);
    component.pin();
    expect(service.pin.calls.mostRecent().args[1].content).toBe('Hi <@usr_an>');
  });

  it('asks before closing a new note that holds text, and discards it on yes', () => {
    create(board([]));
    openComposer(500, 400);
    const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('.dialog__actions button')) as HTMLElement[];
    component.draftContent.set('Hello');
    fixture.detectChanges();
    buttons()[0].click();
    fixture.detectChanges();
    expect(text()).toContain('Discard your changes?');
    buttons()[2].click();
    fixture.detectChanges();
    expect(element('app-board-composer')).not.toBeNull();
    expect(component.draftContent()).toBe('Hello');
    buttons()[0].click();
    fixture.detectChanges();
    buttons()[3].click();
    fixture.detectChanges();
    expect(element('app-board-composer')).toBeNull();
    expect(component.draftContent()).toBe('');
  });
});
