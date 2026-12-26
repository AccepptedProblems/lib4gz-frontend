import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Observable, Subject, of, throwError } from 'rxjs';
import { BoardCommentsComponent } from './board-comments.component';
import { AuthService, BoardService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { TAG_PLACES } from './tag-places.spec-data';
import { BoardCommentResponse, BoardPerson, CursorPage } from '../../../shared/models';

const an: BoardPerson = { id: 'usr_an', name: 'An', avatarUrl: null };
const binh: BoardPerson = { id: 'usr_binh', name: 'Binh Tran', avatarUrl: null };

function comment(n: number, more: Partial<BoardCommentResponse> = {}): BoardCommentResponse {
  return {
    id: `bcm_${n}`, noteId: 'bnt_1', author: an, content: `Comment ${n}`, mentions: [], attachments: [], reactions: [],
    replyTo: null, replyToDeleted: false, editedAt: null, createdAt: n, canEdit: false, canDelete: false, ...more,
  };
}
/** As the server answers: newest first. */
const page = (numbers: number[], nextCursor: string | null = null): CursorPage<BoardCommentResponse> =>
  ({ items: numbers.map(n => comment(n)), nextCursor });

describe('BoardCommentsComponent', () => {
  let fixture: ComponentFixture<BoardCommentsComponent>;
  let component: BoardCommentsComponent;
  let service: jasmine.SpyObj<BoardService>;

  function create(answer: CursorPage<BoardCommentResponse>): void {
    service.comments.and.returnValue(of(answer));
    fixture = TestBed.createComponent(BoardCommentsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('noteId', 'bnt_1');
    fixture.componentRef.setInput('lessonId', 'les_1');
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const element = (selector: string) => host().querySelector(selector) as HTMLElement;
  const all = (selector: string) => Array.from(host().querySelectorAll<HTMLElement>(selector));
  const texts = () => all('.comment__text').map(e => e.textContent!.trim());
  const box = () => element('.composer textarea') as HTMLTextAreaElement;
  const send = () => (element('.composer__send button') as HTMLButtonElement);

  /** Types in a box as a person does: the value, the caret at the end, the input event. */
  function type(area: HTMLTextAreaElement, value: string): void {
    area.focus();
    area.value = value;
    area.setSelectionRange(value.length, value.length);
    area.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function key(target: HTMLElement, name: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  /** Delete is in the "More actions" menu. */
  function pressDelete(): void {
    element('.comment__more').click();
    fixture.detectChanges();
    element('.comment__delete').click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<BoardService>('BoardService', [
      'comments', 'addComment', 'updateComment', 'removeComment', 'reactComment', 'unreactComment', 'people', 'upload',
      'removeAttachment',
    ]);
    service.people.and.returnValue(of([an, binh]));
    TestBed.configureTestingModule({
      providers: [
        { provide: BoardService, useValue: service },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_me', name: 'Me' }) } },
      ],
    });
  });

  afterEach(() => fixture.nativeElement.remove());

  it('lists the comments oldest first', () => {
    create(page([3, 2, 1]));
    expect(texts()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
    expect(element('.comments__earlier')).toBeNull();
  });

  it('asks "Load earlier" with the cursor and puts the older ones above', fakeAsync(() => {
    create(page([4, 3], 'cur_3'));
    service.comments.and.returnValue(of(page([2, 1])));
    (element('.comments__earlier button') as HTMLButtonElement).click();
    tick();
    fixture.detectChanges();
    expect(service.comments.calls.mostRecent().args).toEqual(['bnt_1', 'cur_3']);
    expect(texts()).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Comment 4']);
    expect(element('.comments__earlier')).toBeNull();
    fixture.destroy();
    flush();
  }));

  it('shows a reply with its quote and names, and a deleted original with its line', () => {
    const quoting = comment(2, { replyTo: { id: 'bcm_1', author: binh, excerpt: 'Ask <@usr_an>' }, mentions: [an] });
    create({ items: [comment(3, { replyToDeleted: true }), quoting], nextCursor: null });
    expect(element('.comment__quote').textContent).toContain('Binh Tran');
    expect(element('.comment__quote-text').textContent).toBe('Ask @An');
    expect(element('.comment__deleted').textContent).toBe('original message deleted');
  });

  it('replies to a comment, and keeps the text and says why when the server refuses', () => {
    create(page([1]));
    element('.comment__reply').click();
    fixture.detectChanges();
    expect(element('.composer__reply').textContent).toContain('Replying to An: Comment 1');
    service.addComment.and.returnValue(throwError(() =>
      new HttpErrorResponse({ status: 400, error: { errors: [{ reason: 'Too long.' }] } })));
    type(box(), 'Yes');
    send().click();
    fixture.detectChanges();
    expect(service.addComment).toHaveBeenCalledOnceWith('bnt_1', { content: 'Yes', replyToId: 'bcm_1', attachmentIds: [] });
    expect(element('.composer__error').textContent).toContain('Too long.');
    expect(box().value).toBe('Yes');

    let changed = 0;
    component.changed.subscribe(() => changed++);
    service.addComment.and.returnValue(of(comment(2, { content: 'Yes' })));
    service.comments.and.returnValue(of({ items: [comment(2, { content: 'Yes' }), comment(1)], nextCursor: null }));
    send().click();
    fixture.detectChanges();
    expect(texts()).toEqual(['Comment 1', 'Yes']);
    expect(box().value).toBe('');
    expect(element('.composer__reply')).toBeNull();
    expect(changed).toBe(1);
  });

  it('refuses blank text and counts the text as it is stored', () => {
    create(page([]));
    type(box(), '   ');
    expect(send().disabled).toBeTrue();
    component.draftPeople.set([an]);
    // "@An" is 3 characters in the box and 9 as its token "<@usr_an>".
    type(box(), `${'a'.repeat(590)} @An`);
    expect(element('.composer__count').textContent).toBe('600 / 600');
    expect(send().disabled).toBeFalse();
    type(box(), `${'a'.repeat(591)} @An`);
    expect(send().disabled).toBeTrue();
  });

  it('lists people after @, picks one by key, shows the name and saves the token', fakeAsync(() => {
    create(page([]));
    type(box(), 'Hi @b');
    tick(200);
    fixture.detectChanges();
    expect(service.people).toHaveBeenCalledOnceWith('les_1', 'b');
    expect(all('.people__item').length).toBe(2);
    key(box(), 'ArrowDown');
    const enter = key(box(), 'Enter');
    expect(enter.defaultPrevented).toBeTrue();
    expect(box().value).toBe('Hi @Binh Tran ');
    expect(all('.people__item').length).toBe(0);
    service.addComment.and.returnValue(of(comment(1)));
    send().click();
    expect(service.addComment.calls.mostRecent().args[1].content).toBe('Hi <@usr_binh> ');
    fixture.destroy();
    flush();
  }));

  it('picks by tap too, and Esc closes only the list', fakeAsync(() => {
    create(page([]));
    const heard = jasmine.createSpy('outside');
    host().addEventListener('keydown', heard);
    type(box(), '@');
    tick(200);
    fixture.detectChanges();
    key(box(), 'Escape');
    expect(all('.people__item').length).toBe(0);
    expect(heard).not.toHaveBeenCalled();
    expect(box().value).toBe('@');
    // Typing on in the same tag does not bring it back; a new @ does.
    type(box(), '@An');
    tick(200);
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(0);
    type(box(), '@An and @');
    tick(200);
    fixture.detectChanges();
    all('.people__item')[0].click();
    expect(box().value).toBe('@An and @An ');
    fixture.destroy();
    flush();
  }));

  it('keeps the list until the click elsewhere has landed, so the button does not move away', fakeAsync(() => {
    create(page([]));
    type(box(), '@');
    tick(200);
    fixture.detectChanges();
    box().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(2);
    element('.comments__title').click();
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(0);
    fixture.destroy();
    flush();
  }));

  it('drops the answer to an older question', fakeAsync(() => {
    create(page([]));
    const slow = new Subject<BoardPerson[]>();
    service.people.and.returnValue(slow);
    type(box(), '@a');
    tick(200);
    service.people.and.returnValue(of([binh]));
    type(box(), '@ab');
    slow.next([an]);
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(0);
    tick(200);
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(1);
    expect(element('.people__item').textContent).toContain('Binh Tran');
    fixture.destroy();
    flush();
  }));

  it('reloads every 15 seconds, keeping typed text, an edit and the earlier pages', fakeAsync(() => {
    create({ items: [comment(4, { canEdit: true }), comment(3)], nextCursor: 'cur_3' });
    service.comments.and.returnValue(of(page([2, 1])));
    void component.loadEarlier();
    tick();
    fixture.detectChanges();
    type(box(), 'half a sentence');
    all('.comment__edit-button')[0].click();
    fixture.detectChanges();
    type(element('.comment__edit textarea') as HTMLTextAreaElement, 'changing');

    service.comments.and.returnValue(of({ items: [comment(5), comment(4, { canEdit: true }), comment(2)], nextCursor: 'cur_2' }));
    let changed = 0;
    component.changed.subscribe(() => changed++);
    tick(15_000);
    fixture.detectChanges();
    expect(box().value).toBe('half a sentence');
    expect((element('.comment__edit textarea') as HTMLTextAreaElement).value).toBe('changing');
    // 3 is gone from the newest page: deleted.
    expect(component.comments().map(c => c.id)).toEqual(['bcm_1', 'bcm_2', 'bcm_4', 'bcm_5']);
    expect(changed).toBe(1);
    fixture.destroy();
    flush();
  }));

  it('tells the board gone when the note is', () => {
    service.comments.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    fixture = TestBed.createComponent(BoardCommentsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('noteId', 'bnt_1');
    fixture.componentRef.setInput('lessonId', 'les_1');
    let gone = 0;
    component.gone.subscribe(() => gone++);
    fixture.detectChanges();
    expect(gone).toBe(1);
  });

  it('edits a saved text with names, and saves the tokens back', () => {
    create({ items: [comment(1, { content: 'Hi <@usr_an>', mentions: [an], canEdit: true })], nextCursor: null });
    element('.comment__edit-button').click();
    fixture.detectChanges();
    const area = element('.comment__edit textarea') as HTMLTextAreaElement;
    expect(area.value).toBe('Hi @An');
    type(area, 'Hello @An!');
    service.updateComment.and.returnValue(of(comment(1, { content: 'Hello <@usr_an>!', mentions: [an], editedAt: 2 })));
    (element('.comment__save button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.updateComment).toHaveBeenCalledOnceWith('bcm_1', { content: 'Hello <@usr_an>!', attachmentIds: [] });
    expect(element('.comment__edit')).toBeNull();
    expect(element('.comment__edited')).not.toBeNull();
  });

  it('hides Edit and Delete without their flags', () => {
    create(page([1]));
    expect(element('.comment__edit-button')).toBeNull();
    expect(element('.comment__delete')).toBeNull();
  });

  it('shows each person the actions they may do, and none while editing', () => {
    const labels = (n: number) =>
      Array.from(all('app-board-comment')[n].querySelectorAll('.comment__bar button')).map(b => b.getAttribute('aria-label'));
    create({
      items: [comment(3), comment(2, { canDelete: true }), comment(1, { canEdit: true, canDelete: true })],
      nextCursor: null,
    });
    expect(labels(0)).toEqual(['Reply', 'Edit', 'More actions']);
    expect(labels(1)).toEqual(['Reply', 'More actions']);
    expect(labels(2)).toEqual(['Reply']);
    element('.comment__edit-button').click();
    fixture.detectChanges();
    expect(labels(0)).toEqual([]);
    expect(labels(1)).toEqual(['Reply', 'More actions']);
  });

  it('has Delete only in the open menu, which Esc closes without telling the post', () => {
    create({ items: [comment(1, { canDelete: true })], nextCursor: null });
    const heard = jasmine.createSpy('outside');
    host().addEventListener('keydown', heard);
    const more = element('.comment__more');
    expect(element('.comment__delete')).toBeNull();
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    fixture.detectChanges();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(element('.comment__delete'));
    key(element('.comment__delete'), 'Escape');
    expect(element('.comment__delete')).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(heard).not.toHaveBeenCalled();
    key(more, 'Escape');
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('closes the menu on Tab either way, and gives the focus back after a cancelled delete', () => {
    create({ items: [comment(1, { canDelete: true })], nextCursor: null });
    const more = element('.comment__more');
    for (const shiftKey of [false, true]) {
      more.click();
      fixture.detectChanges();
      const tab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      element('.comment__delete').dispatchEvent(tab);
      fixture.detectChanges();
      expect(tab.defaultPrevented).toBeFalse();
      expect(element('.comment__menu')).toBeNull();
      expect(document.activeElement).toBe(more);
    }
    pressDelete();
    expect(element('.comment__menu')).toBeNull();
    all('.dialog__actions button')[0].click();
    fixture.detectChanges();
    expect(element('.dialog__title')).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(service.removeComment).not.toHaveBeenCalled();
  });

  it('closes the menu on a press outside, which beside the post does nothing else', () => {
    create({ items: [comment(2, { canDelete: true }), comment(1, { canDelete: true })], nextCursor: null });
    const layer = document.createElement('div');
    const post = scrolling();
    document.body.appendChild(layer).appendChild(post);
    const heard = jasmine.createSpy('layer');
    layer.addEventListener('pointerdown', heard);
    const press = (target: HTMLElement) => {
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      fixture.detectChanges();
    };
    const open = () => {
      element('.comment__more').click();
      fixture.detectChanges();
    };
    open();
    press(element('.comment__delete'));
    expect(element('.comment__menu')).not.toBeNull();
    press(all('.comment__more')[1]);
    expect(element('.comment__menu')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    open();
    press(layer);
    expect(element('.comment__menu')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    press(layer);
    expect(heard).toHaveBeenCalledTimes(3);
    layer.remove();
  });

  it('cancels an unchanged edit on Esc, asks before dropping a changed one, and keeps Esc from the post', () => {
    create({ items: [comment(1, { canEdit: true })], nextCursor: null });
    const heard = jasmine.createSpy('outside');
    host().addEventListener('keydown', heard);
    element('.comment__edit-button').click();
    fixture.detectChanges();
    key(element('.comment__edit textarea'), 'Escape');
    expect(element('.comment__edit')).toBeNull();

    element('.comment__edit-button').click();
    fixture.detectChanges();
    type(element('.comment__edit textarea') as HTMLTextAreaElement, 'new words');
    key(element('.comment__edit textarea'), 'Escape');
    expect(element('.dialog__title').textContent).toContain('Discard your changes?');
    key(element('.dialog__actions button'), 'Escape');
    expect(element('.dialog__title')).toBeNull();
    expect((element('.comment__edit textarea') as HTMLTextAreaElement).value).toBe('new words');
    expect(heard).not.toHaveBeenCalled();
  });

  it('deletes after the confirm, and the reply to it shows the deleted line', () => {
    const reply = comment(2, { replyTo: { id: 'bcm_1', author: an, excerpt: 'Comment 1' } });
    create({ items: [reply, comment(1, { canDelete: true })], nextCursor: null });
    service.removeComment.and.returnValue(of(undefined));
    pressDelete();
    expect(service.removeComment).not.toHaveBeenCalled();
    all('.dialog__actions button')[1].click();
    fixture.detectChanges();
    expect(service.removeComment).toHaveBeenCalledOnceWith('bcm_1');
    expect(texts()).toEqual(['Comment 2']);
    expect(element('.comment__deleted')).not.toBeNull();
  });

  it('tells the board of a delete that ends after the post is closed', () => {
    create({ items: [comment(1, { canDelete: true })], nextCursor: null });
    const late = jasmine.createSpy('late');
    fixture.componentRef.setInput('lateWrite', late);
    const answer = new Subject<void>();
    service.removeComment.and.returnValue(answer);
    pressDelete();
    all('.dialog__actions button')[1].click();
    fixture.destroy();
    expect(late).not.toHaveBeenCalled();
    answer.next();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('reacts to a comment, and a reload meanwhile does not undo the press', fakeAsync(() => {
    create(page([1]));
    const answer = new Subject<void>();
    service.reactComment.and.returnValue(answer);
    element('.reaction').click();
    tick(15_000);
    fixture.detectChanges();
    expect(element('.reaction').getAttribute('aria-pressed')).toBe('true');
    answer.next();
    fixture.detectChanges();
    expect(element('.reaction').getAttribute('aria-pressed')).toBe('true');
    expect(element('.reaction').textContent).toContain('1');
    fixture.destroy();
    flush();
  }));

  it('goes to the comment `?comment=` names, loading earlier pages, and follows a change of it', fakeAsync(() => {
    create(page([4, 3], 'cur_3'));
    const scrolled = spyOn(Element.prototype, 'scrollIntoView');
    service.comments.and.callFake((_, cursor) => of(cursor ? page([2, 1]) : page([4, 3], 'cur_3')));
    fixture.componentRef.setInput('commentId', 'bcm_1');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(component.marked()).toBe('bcm_1');
    expect(element('.comment--marked').textContent).toContain('Comment 1');
    expect(scrolled).toHaveBeenCalled();
    fixture.componentRef.setInput('commentId', 'bcm_4');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(element('.comment--marked').textContent).toContain('Comment 4');
    tick(2_000);
    fixture.detectChanges();
    expect(element('.comment--marked')).toBeNull();
    const toast = spyOn(TestBed.inject(ToastService), 'info');
    fixture.componentRef.setInput('commentId', 'bcm_99');
    fixture.detectChanges();
    tick();
    expect(toast).toHaveBeenCalledOnceWith('This was removed.');
    fixture.destroy();
    flush();
  }));

  it('lets an uploading picture be removed, aborting it', fakeAsync(() => {
    create(page([]));
    let aborted = false;
    component.pictures.shrink = () => Promise.resolve(new Blob());
    service.upload.and.returnValue(new Observable<never>(sub => {
      sub.next({ type: HttpEventType.Sent } as never);
      return () => (aborted = true);
    }));
    component.pictures.add('les_1', [new File([''], 'a.jpg')]);
    tick();
    fixture.detectChanges();
    (element('.picture__drop button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(aborted).toBeTrue();
    expect(element('.picture--pending')).toBeNull();
    fixture.destroy();
    flush();
  }));

  /** Puts the component in a scrolling `.post`, as it sits in the app. */
  function scrolling(): HTMLElement {
    const post = document.createElement('div');
    post.className = 'post';
    post.style.cssText = 'height: 300px; overflow-y: auto; position: fixed; top: 0; left: 0; width: 400px';
    document.body.appendChild(post);
    post.appendChild(host());
    return post;
  }
  const topOf = (e: HTMLElement) => Math.round(e.getBoundingClientRect().top);

  it('keeps the box being typed in where it is on screen when a reload brings new comments', fakeAsync(() => {
    create(page([8, 7, 6, 5, 4, 3, 2, 1]));
    const post = scrolling();
    type(box(), 'half typed');
    post.scrollTop = post.scrollHeight;
    const before = topOf(box());
    service.comments.and.returnValue(of(page([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])));
    tick(15_000);
    fixture.detectChanges();
    expect(texts().length).toBe(11);
    expect(Math.abs(topOf(box()) - before)).toBeLessThanOrEqual(1);
    fixture.destroy();
    post.remove();
    flush();
  }));

  it('leaves the scroll alone when the focused box is out of view', fakeAsync(() => {
    create(page([8, 7, 6, 5, 4, 3, 2, 1]));
    const post = scrolling();
    type(box(), 'half typed');
    post.scrollTop = 0;
    service.comments.and.returnValue(of(page([9, 8, 7, 6, 5, 4, 3, 2, 1])));
    tick(15_000);
    fixture.detectChanges();
    expect(post.scrollTop).toBe(0);
    fixture.destroy();
    post.remove();
    flush();
  }));

  it('holds the place the person scrolled to while "Load earlier" was on its way', fakeAsync(() => {
    create(page([8, 7, 6, 5], 'cur_5'));
    const post = scrolling();
    const answer = new Subject<CursorPage<BoardCommentResponse>>();
    service.comments.and.returnValue(answer);
    (element('.comments__earlier button') as HTMLButtonElement).click();
    post.scrollTop = 200;
    const last = all('app-board-comment')[3];
    const before = topOf(last);
    answer.next(page([4, 3, 2, 1]));
    answer.complete();
    tick();
    fixture.detectChanges();
    expect(texts().length).toBe(8);
    expect(Math.abs(topOf(last) - before)).toBeLessThanOrEqual(1);
    fixture.destroy();
    post.remove();
    flush();
  }));

  it('shows the whole conversation after a comment sent before the first read answered', () => {
    const first = new Subject<CursorPage<BoardCommentResponse>>();
    service.comments.and.returnValue(first);
    fixture = TestBed.createComponent(BoardCommentsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('noteId', 'bnt_1');
    fixture.componentRef.setInput('lessonId', 'les_1');
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const again = new Subject<CursorPage<BoardCommentResponse>>();
    service.comments.and.returnValue(again);
    service.addComment.and.returnValue(of(comment(3)));
    type(box(), 'quick');
    send().click();
    fixture.detectChanges();
    expect(component.loaded()).toBeFalse();
    again.next(page([3, 2, 1]));
    fixture.detectChanges();
    expect(texts()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
  });

  it('keeps a comment posted while `?comment=` is being read', fakeAsync(() => {
    create(page([1]));
    const slow = new Subject<CursorPage<BoardCommentResponse>>();
    service.comments.and.returnValue(slow);
    fixture.componentRef.setInput('commentId', 'bcm_2');
    fixture.detectChanges();
    service.addComment.and.returnValue(of(comment(3)));
    service.comments.and.returnValue(of(page([3, 2, 1])));
    type(box(), 'meanwhile');
    send().click();
    slow.next(page([2, 1]));
    tick();
    fixture.detectChanges();
    expect(texts()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
    expect(component.marked()).toBe('bcm_2');
    fixture.destroy();
    flush();
  }));

  it('says so when the original a quote names is gone', fakeAsync(() => {
    create({ items: [comment(2, { replyTo: { id: 'bcm_1', author: an, excerpt: 'x' } })], nextCursor: null });
    const toast = spyOn(TestBed.inject(ToastService), 'info');
    element('.comment__quote').click();
    tick();
    expect(toast).toHaveBeenCalledOnceWith('This was removed.');
    fixture.destroy();
    flush();
  }));

  it('says why a comment or an edit was refused after the post was closed', () => {
    create({ items: [comment(1, { canEdit: true })], nextCursor: null });
    const toast = spyOn(TestBed.inject(ToastService), 'error');
    const refused = new HttpErrorResponse({ status: 400, error: { errors: [{ reason: 'Too long.' }] } });
    const post = new Subject<BoardCommentResponse>();
    const edit = new Subject<BoardCommentResponse>();
    service.addComment.and.returnValue(post);
    service.updateComment.and.returnValue(edit);
    element('.comment__edit-button').click();
    fixture.detectChanges();
    type(element('.comment__edit textarea') as HTMLTextAreaElement, 'changed');
    (element('.comment__save button') as HTMLButtonElement).click();
    type(box(), 'late');
    send().click();
    fixture.destroy();
    post.error(refused);
    edit.error(refused);
    expect(toast.calls.allArgs()).toEqual([['Too long.'], ['Too long.']]);
  });

  it('gives the box the focus after "Cancel reply"', () => {
    create(page([1]));
    element('.comment__reply').click();
    fixture.detectChanges();
    element('.composer__reply-cancel').click();
    expect(document.activeElement).toBe(box());
  });

  it('counts text, a picture and a changed edit as unsaved', () => {
    create({ items: [comment(1, { canEdit: true })], nextCursor: null });
    expect(component.unsaved()).toBeFalse();
    type(box(), '  ');
    expect(component.unsaved()).toBeFalse();
    type(box(), 'words');
    expect(component.unsaved()).toBeTrue();
    type(box(), '');
    component.pictures.pictures.set([{ id: 'bat_1', url: 'data:,' } as never]);
    expect(component.unsaved()).toBeTrue();
    component.pictures.pictures.set([]);
    element('.comment__edit-button').click();
    fixture.detectChanges();
    expect(component.unsaved()).toBeFalse();
    type(element('.comment__edit textarea') as HTMLTextAreaElement, 'other');
    expect(component.unsaved()).toBeTrue();
  });

  it('does not count a comment on its way as unsaved, only what is added after it was sent', () => {
    create(page([]));
    const answer = new Subject<BoardCommentResponse>();
    service.addComment.and.returnValue(answer);
    type(box(), 'on its way');
    component.pictures.pictures.set([{ id: 'bat_1', url: 'data:,' } as never]);
    send().click();
    fixture.detectChanges();
    expect(component.unsaved()).toBeFalse();
    type(box(), 'on its way, and more');
    expect(component.unsaved()).toBeTrue();
    type(box(), 'on its way');
    answer.error(new HttpErrorResponse({ status: 500 }));
    // Refused while the post is open: the text is unsaved again.
    expect(component.unsaved()).toBeTrue();
  });

  it('closes the list on Tab while a newer answer is awaited, picking nobody', fakeAsync(() => {
    create(page([]));
    type(box(), '@a');
    tick(200);
    fixture.detectChanges();
    type(box(), '@an');
    expect(all('.people__item').length).toBe(2);
    const tab = key(box(), 'Tab');
    expect(tab.defaultPrevented).toBeFalse();
    expect(all('.people__item').length).toBe(0);
    expect(box().value).toBe('@an');
    tick(200);
    fixture.detectChanges();
    expect(all('.people__item').length).toBe(0);
    fixture.destroy();
    flush();
  }));

  it('lists people only where a tag may start', fakeAsync(() => {
    create(page([]));
    for (const [before, after, tagged] of TAG_PLACES) {
      // As typed inside what is already there: the caret behind "@An", the rest after it.
      const area = box();
      area.focus();
      area.value = '';
      area.dispatchEvent(new Event('input', { bubbles: true }));
      area.value = `${before}@An${after}`;
      area.setSelectionRange(before.length + 3, before.length + 3);
      area.dispatchEvent(new Event('input', { bubbles: true }));
      tick(200);
      fixture.detectChanges();
      expect(all('.people__item').length > 0).withContext(JSON.stringify(area.value)).toBe(tagged);
    }
    fixture.destroy();
    flush();
  }));

  it('scrolls the chosen person into view on every arrow, and tells a screen reader which', fakeAsync(() => {
    service.people.and.returnValue(of(Array.from({ length: 8 }, (_, i) => ({ id: `usr_${i}`, name: `P${i}`, avatarUrl: null }))));
    create(page([]));
    expect(box().getAttribute('aria-expanded')).toBe('false');
    type(box(), '@');
    tick(200);
    fixture.detectChanges();
    const list = element('.people');
    list.style.maxHeight = '80px';
    for (let i = 0; i < 7; i++) key(box(), 'ArrowDown');
    const item = element('.people__item--active');
    expect(item.getBoundingClientRect().bottom).toBeLessThanOrEqual(list.getBoundingClientRect().bottom + 1);
    expect(list.getAttribute('role')).toBe('listbox');
    expect(item.getAttribute('role')).toBe('option');
    expect(box().getAttribute('aria-expanded')).toBe('true');
    expect(box().getAttribute('aria-controls')).toBe(list.id);
    expect(box().getAttribute('aria-activedescendant')).toBe(item.id);
    key(box(), 'Escape');
    expect(box().getAttribute('aria-expanded')).toBe('false');
    expect(box().getAttribute('aria-activedescendant')).toBeNull();
    fixture.destroy();
    flush();
  }));
});
