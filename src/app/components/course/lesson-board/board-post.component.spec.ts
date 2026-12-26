import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';
import { BoardPostComponent } from './board-post.component';
import { AuthService, BoardService } from '../../../services';
import { BoardNoteResponse } from '../../../shared/models';

function post(more: Partial<BoardNoteResponse> = {}): BoardNoteResponse {
  return {
    id: 'bnt_1', x: 500, y: 500, tilt: 1, color: 'PINK', author: { id: 'usr_other', name: 'An', avatarUrl: null },
    reactionCount: 1, commentCount: 0, createdAt: 0, lessonId: 'les_1', content: '**Bold** and <@usr_an>',
    mentions: [{ id: 'usr_an', name: 'An', avatarUrl: null }], attachments: [],
    reactions: [{ emoji: 'LIKE', count: 1, mine: false, people: [{ id: 'usr_an', name: 'An', avatarUrl: null }] }],
    editedAt: null, canEdit: false, canDelete: false, canMove: false, ...more,
  };
}

describe('BoardPostComponent', () => {
  let fixture: ComponentFixture<BoardPostComponent>;
  let service: jasmine.SpyObj<BoardService>;

  function create(answer: BoardNoteResponse): BoardPostComponent {
    service.getNote.and.returnValue(of(answer));
    fixture = TestBed.createComponent(BoardPostComponent);
    fixture.componentRef.setInput('noteId', 'bnt_1');
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const element = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement;
  const like = () => element('.reaction');
  const openMenu = () => {
    element('.post__kebab').click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    service = jasmine.createSpyObj<BoardService>('BoardService', ['getNote', 'react', 'unreact', 'removeNote', 'updateNote', 'comments']);
    service.comments.and.returnValue(of({ items: [], nextCursor: null }));
    TestBed.configureTestingModule({
      providers: [
        { provide: BoardService, useValue: service },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_me', name: 'Me' }) } },
      ],
    });
  });

  it('shows the markdown with the mentioned name, and "edited" only for a changed note', () => {
    create(post());
    expect(element('.post__text strong').textContent).toBe('Bold');
    expect(element('.post__text .board-mention').textContent).toBe('@An');
    expect(element('.post__edited')).toBeNull();
    create(post({ editedAt: 1 }));
    expect(element('.post__edited')).not.toBeNull();
  });

  it('toggles a reaction: its count and mine, once while it is on its way', () => {
    const component = create(post());
    const answer = new Subject<void>();
    service.react.and.returnValue(answer);
    like().click();
    like().click();
    fixture.detectChanges();
    expect(service.react).toHaveBeenCalledOnceWith('bnt_1', 'LIKE');
    expect(like().getAttribute('aria-pressed')).toBe('true');
    expect(like().textContent).toContain('2');
    expect(like().title).toBe('An, Me');
    let changed = 0;
    component.changed.subscribe(() => changed++);
    answer.next();
    expect(changed).toBe(1);
    fixture.detectChanges();

    service.unreact.and.returnValue(of(undefined));
    like().click();
    fixture.detectChanges();
    expect(service.unreact).toHaveBeenCalledOnceWith('bnt_1', 'LIKE');
    expect(like().getAttribute('aria-pressed')).toBe('false');
    expect(like().textContent).toContain('1');
  });

  it('puts a refused reaction back', () => {
    create(post());
    const answer = new Subject<void>();
    service.react.and.returnValue(answer);
    like().click();
    answer.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(like().getAttribute('aria-pressed')).toBe('false');
    expect(like().textContent).toContain('1');
  });

  it('hides Move and the kebab without their flags, and lists in the menu only what is allowed', () => {
    create(post());
    expect(element('.post__move')).toBeNull();
    expect(element('.post__kebab')).toBeNull();
    create(post({ canDelete: true }));
    openMenu();
    expect(element('.post__edit')).toBeNull();
    expect(element('.post__delete')).not.toBeNull();
    create(post({ canMove: true, canEdit: true, canDelete: true }));
    expect(element('.post__move')).not.toBeNull();
    expect(element('.post__edit')).toBeNull();
    openMenu();
    expect(element('.post__edit')).not.toBeNull();
    expect(element('.post__delete')).not.toBeNull();
  });

  it('closes only the menu on Esc or a press elsewhere, and moves in it with the arrows', () => {
    const component = create(post({ canEdit: true, canDelete: true }));
    let closed = 0;
    component.closed.subscribe(() => closed++);
    const key = (name: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    openMenu();
    expect(document.activeElement).toBe(element('.post__edit'));
    key('ArrowDown');
    expect(document.activeElement).toBe(element('.post__delete'));
    key('ArrowUp');
    expect(document.activeElement).toBe(element('.post__edit'));
    key('Escape');
    expect(element('.post__menu')).toBeNull();
    expect(document.activeElement).toBe(element('.post__kebab'));

    openMenu();
    const layer = element('.layer');
    layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    layer.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(element('.post__menu')).toBeNull();
    expect(closed).toBe(0);
    key('Escape');
    expect(closed).toBe(1);
  });

  it('deletes only after the confirm, which says it cannot be undone', () => {
    const component = create(post({ canDelete: true }));
    service.removeNote.and.returnValue(of(undefined));
    const deleted: string[] = [];
    component.deleted.subscribe(id => deleted.push(id));
    openMenu();
    element('.post__delete').click();
    fixture.detectChanges();
    expect(element('.post__menu')).toBeNull();
    expect(element('.dialog__body').textContent).toContain('This cannot be undone.');
    expect(service.removeNote).not.toHaveBeenCalled();
    (fixture.nativeElement.querySelectorAll('.dialog__actions button')[1] as HTMLElement).click();
    expect(service.removeNote).toHaveBeenCalledOnceWith('bnt_1');
    expect(deleted).toEqual(['bnt_1']);
  });

  it('tells the board of a delete that ends after the post is closed', () => {
    create(post({ canDelete: true }));
    const late = jasmine.createSpy('late');
    fixture.componentRef.setInput('lateWrite', late);
    const answer = new Subject<void>();
    service.removeNote.and.returnValue(answer);
    openMenu();
    element('.post__delete').click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelectorAll('.dialog__actions button')[1] as HTMLElement).click();
    fixture.destroy();
    expect(late).not.toHaveBeenCalled();
    answer.next();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('saves an edit with the pictures kept', () => {
    const component = create(post({ canEdit: true, attachments: [{ id: 'bat_1', url: 'data:,' } as never] }));
    service.updateNote.and.returnValue(of(post({ content: 'New', editedAt: 1 })));
    component.startEdit();
    component.editContent.set('New');
    component.save();
    fixture.detectChanges();
    expect(service.updateNote).toHaveBeenCalledOnceWith('bnt_1', { content: 'New', color: 'PINK', attachmentIds: ['bat_1'] });
    expect(element('app-board-composer')).toBeNull();
    expect(element('.post__text').textContent).toContain('New');
  });

  it('closes on a press beside the post, not on a selection let go there', () => {
    const component = create(post());
    let closed = 0;
    component.closed.subscribe(() => closed++);
    const layer = element('.layer');
    const press = (from: Element) => {
      from.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };
    press(element('.post__text'));
    expect(closed).toBe(0);
    press(layer);
    expect(closed).toBe(1);
  });

  it('edits a tagged note with the name in the box, and saves its token', () => {
    const component = create(post({ canEdit: true, content: 'Hi <@usr_an>' }));
    service.updateNote.and.returnValue(of(post()));
    component.startEdit();
    fixture.detectChanges();
    expect((element('app-board-composer textarea') as HTMLTextAreaElement).value).toBe('Hi @An');
    component.editContent.set('Bye @An');
    component.save();
    expect(service.updateNote.calls.mostRecent().args[1].content).toBe('Bye <@usr_an>');
  });

  it('tells the board of a save that ends after the post is closed', () => {
    const answer = new Subject<BoardNoteResponse>();
    const component = create(post({ canEdit: true }));
    const late = jasmine.createSpy('lateWrite');
    fixture.componentRef.setInput('lateWrite', late);
    service.updateNote.and.returnValue(answer);
    component.startEdit();
    component.save();
    fixture.destroy();
    answer.next(post());
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('tells the board of a reaction that ends after the post is closed, and of no refused one', () => {
    create(post());
    const late = jasmine.createSpy('late');
    fixture.componentRef.setInput('lateWrite', late);
    fixture.detectChanges();
    const answers = { LIKE: new Subject<void>(), LOVE: new Subject<void>() } as Record<string, Subject<void>>;
    service.react.and.callFake((_, emoji) => answers[emoji]);
    fixture.nativeElement.querySelectorAll('.reaction')[0].click();
    fixture.nativeElement.querySelectorAll('.reaction')[1].click();
    fixture.destroy();
    expect(late).not.toHaveBeenCalled();
    answers['LIKE'].next();
    answers['LOVE'].error(new HttpErrorResponse({ status: 500 }));
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('has no Move where no board is on screen', () => {
    create(post({ canMove: true }));
    expect(element('.post__move')).not.toBeNull();
    fixture.componentRef.setInput('movable', false);
    fixture.detectChanges();
    expect(element('.post__move')).toBeNull();
  });

  it('asks before X, the backdrop, Esc or Move drops a written comment', () => {
    const component = create(post({ canMove: true }));
    let closed = 0;
    let moved = 0;
    component.closed.subscribe(() => closed++);
    component.move.subscribe(() => moved++);
    const area = element('.composer textarea') as HTMLTextAreaElement;
    area.value = 'a long comment';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const esc = (target: HTMLElement) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const layer = element('.layer');
    const ways = [
      () => element('.post__close').click(),
      () => {
        layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        layer.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      },
      () => esc(element('.reaction')),
      () => esc(area),
      () => esc(document.body),
      () => element('.post__move button').click(),
    ];
    for (const [i, way] of ways.entries()) {
      way();
      fixture.detectChanges();
      expect(element('.dialog__title')?.textContent).withContext(`way ${i}`).toContain('Discard what you wrote?');
      (element('.dialog__actions button') as HTMLElement).click();
      fixture.detectChanges();
      expect(element('.dialog')).withContext(`way ${i}`).toBeNull();
    }
    expect([closed, moved]).toEqual([0, 0]);
    element('.post__close').click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelectorAll('.dialog__actions button')[1] as HTMLElement).click();
    expect(closed).toBe(1);
  });

  it('closes without a question when nothing is written, on Esc from the page too', () => {
    const component = create(post());
    let closed = 0;
    component.closed.subscribe(() => closed++);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    element('.post__close').click();
    expect(closed).toBe(2);
  });

  it('asks before the note edit drops a change, and Esc on the question keeps editing', () => {
    create(post({ canEdit: true }));
    openMenu();
    element('.post__edit').click();
    fixture.detectChanges();
    const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    esc();
    fixture.detectChanges();
    expect(element('app-board-composer')).toBeNull();

    openMenu();
    element('.post__edit').click();
    fixture.detectChanges();
    const area = element('app-board-composer textarea') as HTMLTextAreaElement;
    area.value = 'more words';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    esc();
    fixture.detectChanges();
    expect(element('app-board-composer').textContent).toContain('Discard your changes?');
    esc();
    fixture.detectChanges();
    expect(element('app-board-composer').textContent).not.toContain('Discard your changes?');
    expect(element('app-board-composer')).not.toBeNull();
  });
});
