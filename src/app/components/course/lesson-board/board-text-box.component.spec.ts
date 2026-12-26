import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NEVER, Subject, of } from 'rxjs';
import { AuthService, BoardService } from '../../../services';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { AttachmentResponse, BoardCommentResponse, BoardPerson } from '../../../shared/models';
import { BoardCommentComponent } from './board-comment.component';
import { BoardCommentsComponent } from './board-comments.component';
import { BoardComposerComponent } from './board-composer.component';
import { BoardTextBoxComponent } from './board-text-box.component';
import { PictureDraft } from './picture-draft';

const an = { id: 'usr_an', name: 'An', avatarUrl: null };
const pictures = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `att_${i}`, url: 'data:,' }) as unknown as AttachmentResponse);
const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);

describe('BoardTextBoxComponent', () => {
  let fixture: ComponentFixture<unknown>;
  let service: jasmine.SpyObj<BoardService>;
  let draft: PictureDraft;

  const host = () => fixture.nativeElement as HTMLElement;
  const area = () => host().querySelector('textarea')!;
  const toolbar = () => host().querySelector<HTMLElement>('.tools');
  const tool = (format: string) => host().querySelector<HTMLButtonElement>(`[data-format="${format}"]`)!;
  const addButton = () => host().querySelector<HTMLButtonElement>('.add-pictures')!;
  const picker = () => host().querySelector<HTMLInputElement>('.picker')!;

  function create<T>(type: Type<T>, inputs: Record<string, unknown>): T {
    const made = TestBed.createComponent(type);
    fixture = made;
    for (const name in inputs) made.componentRef.setInput(name, inputs[name]);
    document.body.appendChild(made.nativeElement);
    made.detectChanges();
    return made.componentInstance;
  }

  const createBox = (value: string, more: Record<string, unknown> = {}) =>
    create(BoardTextBoxComponent, { value, pictures: draft, lessonId: 'les_1', ...more });

  /** Selects as a person does by key: the browser says so on the document. */
  function select(start: number, end: number): void {
    area().focus();
    area().setSelectionRange(start, end);
    document.dispatchEvent(new Event('selectionchange'));
    fixture.detectChanges();
  }

  function key(target: HTMLElement, name: string, more: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function press(format: string): void {
    tool(format).click();
    fixture.detectChanges();
  }

  /** What the file box does once files are chosen. */
  function pick(...names: string[]): void {
    const data = new DataTransfer();
    names.forEach(name => data.items.add(new File(['x'], name)));
    picker().files = data.files;
    picker().dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<BoardService>('BoardService', ['people', 'upload', 'removeAttachment', 'comments']);
    service.people.and.returnValue(of([an]));
    service.upload.and.returnValue(NEVER);
    service.removeAttachment.and.returnValue(of(undefined));
    service.comments.and.returnValue(of({ items: [], nextCursor: null }));
    TestBed.configureTestingModule({ providers: [
      { provide: BoardService, useValue: service },
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'usr_me' }) } },
    ] });
    draft = new PictureDraft(service, TestBed.inject(ToastService));
    draft.shrink = () => new Promise(() => undefined);
  });

  afterEach(() => host().remove());

  describe('formatting bar', () => {
    it('shows while text is selected, and not for a caret or blank text', () => {
      createBox('say hello  now');
      select(3, 3);
      expect(toolbar()).toBeNull();
      select(4, 9);
      expect(toolbar()).not.toBeNull();
      select(9, 11);
      expect(toolbar()).toBeNull();
      select(4, 9);
      area().blur();
      fixture.detectChanges();
      expect(toolbar()).toBeNull();
    });

    it('waits until the pointer is released', () => {
      createBox('say hello');
      area().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      select(4, 9);
      expect(toolbar()).toBeNull();
      document.dispatchEvent(new PointerEvent('pointerup'));
      fixture.detectChanges();
      expect(toolbar()).not.toBeNull();
    });

    it('stays away while an input method composes', () => {
      createBox('say hello');
      area().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      select(4, 9);
      expect(toolbar()).toBeNull();
      area().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      select(4, 8);
      expect(toolbar()).not.toBeNull();
    });

    for (const [format, result] of [
      ['bold', 'say **hello**'], ['italic', 'say *hello*'], ['strike', 'say ~~hello~~'], ['code', 'say `hello`'], ['quote', '> say hello'],
    ]) {
      it(`${format}: changes the text, says it is on, and takes it off again`, () => {
        const box = createBox('say hello');
        select(4, 9);
        expect(tool(format).getAttribute('aria-pressed')).toBe('false');
        press(format);
        expect(area().value).toBe(result);
        expect(box.value()).toBe(result);
        expect(document.activeElement).toBe(area());
        expect(tool(format).getAttribute('aria-pressed')).toBe('true');
        press(format);
        expect(box.value()).toBe('say hello');
      });
    }

    it('can be undone as typing can', () => {
      const box = createBox('say hello');
      select(4, 9);
      press('bold');
      document.execCommand('undo');
      expect(area().value).toBe('say hello');
      expect(box.value()).toBe('say hello');
    });

    it('asks for no people when a tag gets a format', () => {
      jasmine.clock().install();
      try {
        createBox('Hi @An', { people: [an] });
        select(3, 6);
        press('bold');
        area().dispatchEvent(new Event('click', { bubbles: true }));
        jasmine.clock().tick(1000);
        expect(area().value).toBe('Hi **@An**');
        expect(service.people).not.toHaveBeenCalled();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('has keys for bold and italic', () => {
      const box = createBox('say hello');
      const mod = MAC ? { metaKey: true } : { ctrlKey: true };
      select(4, 9);
      expect(key(area(), 'b', mod).defaultPrevented).toBeTrue();
      expect(box.value()).toBe('say **hello**');
      key(area(), 'i', mod);
      expect(box.value()).toBe('say ***hello***');
      expect(key(area(), 'k', mod).defaultPrevented).toBeFalse();
      expect(key(area(), 'b').defaultPrevented).toBeFalse();
    });

    it('closes on Esc, which goes no further, and the next Esc is not its own', () => {
      createBox('say hello');
      const heard = jasmine.createSpy('heard');
      host().addEventListener('keydown', heard);
      select(4, 9);
      key(area(), 'Escape');
      expect(toolbar()).toBeNull();
      expect(heard).not.toHaveBeenCalled();
      key(area(), 'Escape');
      expect(heard).toHaveBeenCalledTimes(1);
      // Neither a scroll nor the browser's own events bring it back; a new selection does.
      area().dispatchEvent(new Event('scroll'));
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
      expect(toolbar()).toBeNull();
      select(4, 8);
      expect(toolbar()).not.toBeNull();
    });

    it('closes on Esc from one of its buttons too, and goes back to the text', () => {
      createBox('say hello');
      select(4, 9);
      tool('italic').focus();
      fixture.detectChanges();
      expect(toolbar()).not.toBeNull();
      key(tool('italic'), 'Escape');
      expect(toolbar()).toBeNull();
      expect(document.activeElement).toBe(area());
    });

    it('takes the place of the list of people, also when the answer comes late', () => {
      jasmine.clock().install();
      try {
        createBox('hello @a');
        const typeAt = () => {
          area().focus();
          area().setSelectionRange(8, 8);
          area().dispatchEvent(new Event('input', { bubbles: true }));
        };
        typeAt();
        jasmine.clock().tick(300);
        fixture.detectChanges();
        expect(host().querySelector('.people')).not.toBeNull();
        select(0, 5);
        expect(host().querySelector('.people')).toBeNull();
        expect(toolbar()).not.toBeNull();

        const late = new Subject<BoardPerson[]>();
        service.people.and.returnValue(late);
        typeAt();
        jasmine.clock().tick(300);
        area().setSelectionRange(0, 5);
        late.next([an]);
        fixture.detectChanges();
        expect(host().querySelector('.people')).toBeNull();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('stays inside the box that scrolls around it', () => {
      createBox('say hello');
      const scroller = document.createElement('div');
      scroller.style.cssText = 'overflow-y: auto; height: 90px';
      host().replaceWith(scroller);
      scroller.append(host());
      select(4, 9);
      const seen = scroller.getBoundingClientRect();
      const bar = toolbar()!.getBoundingClientRect();
      expect(bar.top).toBeGreaterThanOrEqual(seen.top);
      expect(bar.bottom).toBeLessThanOrEqual(seen.bottom);
      expect(bar.height).toBe(46);
      scroller.remove();
    });

    it('stands over the first selected line, inside the field', () => {
      createBox(`${'word '.repeat(60)}end`);
      // Room over the first line.
      host().style.paddingTop = '100px';
      select(0, 4);
      const field = host().querySelector('.field')!.getBoundingClientRect();
      const first = toolbar()!.getBoundingClientRect();
      expect(first.left).toBeCloseTo(field.left, 0);
      expect(first.bottom).toBeLessThan(area().getBoundingClientRect().top + 16);
      select(area().value.length - 3, area().value.length);
      const last = toolbar()!.getBoundingClientRect();
      expect(last.top).toBeGreaterThan(first.top);
      expect(last.right).toBeLessThanOrEqual(field.right + 0.5);
      expect(host().querySelectorAll('.field > div').length).toBe(1);
    });
  });

  describe('picture button', () => {
    it('adds the pictures picked, the same file twice too, and goes back to the text', () => {
      createBox('');
      const add = spyOn(draft, 'add').and.callThrough();
      pick('a.jpg');
      expect(picker().value).toBe('');
      expect(document.activeElement).toBe(area());
      pick('a.jpg');
      expect(add.calls.allArgs().map(([lesson, files]) => [lesson, files.map(f => f.name)])).toEqual([
        ['les_1', ['a.jpg']], ['les_1', ['a.jpg']],
      ]);
      expect(draft.tiles().length).toBe(2);
    });

    it('opens the file box, but not at four pictures, where it says why; one less and it opens again', () => {
      draft.pictures.set(pictures(4));
      createBox('');
      const open = spyOn(picker(), 'click');
      addButton().click();
      expect(open).not.toHaveBeenCalled();
      expect(addButton().getAttribute('aria-disabled')).toBe('true');
      expect(addButton().title).toBe('You can add up to 4 pictures.');
      draft.remove('att_0');
      fixture.detectChanges();
      expect(addButton().getAttribute('aria-disabled')).toBe('false');
      expect(addButton().title).toBe('Add pictures');
      addButton().click();
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('is off while the text is being saved', () => {
      createBox('', { saving: true });
      expect(addButton().disabled).toBeTrue();
    });

    it('keeps the text clear of itself', () => {
      createBox('');
      const button = addButton().getBoundingClientRect();
      const textEnd = area().getBoundingClientRect().right - parseFloat(getComputedStyle(area()).paddingRight);
      expect(textEnd).toBeLessThanOrEqual(button.left);
    });

    it('works in a note, a new comment and an edited comment', () => {
      create(BoardComposerComponent, { color: 'PINK', content: '', pictures: draft, lessonId: 'les_1' });
      expect(host().querySelector('.pictures')).toBeNull();
      pick('note.jpg');
      expect(draft.tiles().length).toBe(1);
      expect(host().querySelectorAll('.picture--pending').length).toBe(1);
      host().remove();

      const comments = create(BoardCommentsComponent, { noteId: 'bnt_1', lessonId: 'les_1' });
      comments.pictures.shrink = draft.shrink;
      pick('comment.jpg');
      expect(comments.pictures.tiles().length).toBe(1);
      host().remove();

      const comment: BoardCommentResponse = {
        id: 'bcm_1', noteId: 'bnt_1', author: an, content: 'Hi', mentions: [], attachments: [], reactions: [], replyTo: null,
        replyToDeleted: false, editedAt: null, createdAt: 0, canEdit: true, canDelete: true,
      };
      const edited = create(BoardCommentComponent, { comment, lessonId: 'les_1' });
      edited.startEdit();
      edited.editor()!.shrink = draft.shrink;
      fixture.detectChanges();
      expect(document.activeElement).toBe(area());
      expect(area().selectionStart).toBe(2);
      pick('edit.jpg');
      expect(edited.editor()!.tiles().length).toBe(1);
    });
  });
});
