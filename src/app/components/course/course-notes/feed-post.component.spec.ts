import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { AuthService, BoardService } from '../../../services';
import { BoardNoteResponse, CourseNote } from '../../../shared/models';
import { courseNote } from './course-note.spec-data';
import { FeedPostComponent } from './feed-post.component';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const pictures = (count: number, url = PIXEL) => Array.from({ length: count }, (_, i) =>
  ({ id: `att_${i}`, kind: 'IMAGE', url, contentType: 'image/gif', sizeBytes: 1, createdAt: 0 })) as unknown as BoardNoteResponse['attachments'];

describe('FeedPostComponent', () => {
  let fixture: ComponentFixture<FeedPostComponent>;
  let service: jasmine.SpyObj<BoardService>;

  const all = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));
  const one = (selector: string) => all(selector)[0];
  const pointer = (target: HTMLElement, type: string, pointerType: string) =>
    target.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: true, cancelable: true }));

  function create(item: CourseNote): FeedPostComponent {
    fixture = TestBed.createComponent(FeedPostComponent);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('courseId', 'crs_1');
    fixture.componentRef.setInput('lessonNumber', '1.2');
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<BoardService>('BoardService', ['react', 'unreact']);
    service.react.and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BoardService, useValue: service },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_me', name: 'Me' }) } },
      ],
    });
  });

  it('names the writer, the time and the lesson, which leads to its whiteboard', () => {
    create(courseNote('a'));
    expect(one('.post__who').textContent).toContain('An');
    expect(one('time').textContent).toBe('2 min');
    expect(one('.post__time').textContent).not.toContain('Edited');
    expect(one('.post__lesson').textContent!.trim()).toBe('1.2 Triangles');
    expect(one('.post__lesson').getAttribute('href')).toBe('/course/crs_1/lesson/les_1/summary?prefix=1.2');
    create(courseNote('a', { editedAt: 1 }));
    expect(one('.post__time').textContent).toContain('Edited');
  });

  it('puts a short text on a panel of its colour, in large letters, and no other', () => {
    create(courseNote('a'));
    expect(one('.post__body--panel')).toBeDefined();
    expect(one('.post__body').style.background).toContain('--board-panel-pink');
    create(courseNote('a', { attachments: pictures(1) }));
    expect(one('.post__body--panel')).toBeUndefined();
    create(courseNote('a', { content: 'a '.repeat(80) }));
    expect(one('.post__body--panel')).toBeUndefined();
  });

  it('has curved corners at every width', () => {
    create(courseNote('a'));
    document.body.append(fixture.nativeElement);
    const token = getComputedStyle(document.documentElement).getPropertyValue('--radius-lg').trim();
    const frame = window.frameElement as HTMLElement | null;
    const width = frame?.style.width ?? '';
    try {
      for (const size of ['390px', '710px', '1100px']) {
        if (frame) frame.style.width = size;
        expect(getComputedStyle(one('.post')).borderRadius).withContext(size).toBe(token || '0px');
      }
    } finally {
      if (frame) frame.style.width = width;
      fixture.nativeElement.remove();
    }
  });

  it('cuts a long text, and See more opens it', async () => {
    create(courseNote('a', { content: Array.from({ length: 12 }, (_, i) => `Line ${i}`).join('\n\n') }));
    await new Promise(r => setTimeout(r, 50));
    fixture.detectChanges();
    const text = one('.post__text');
    const cut = text.clientHeight;
    expect(text.scrollHeight).toBeGreaterThan(cut);
    one('.post__more').click();
    fixture.detectChanges();
    expect(text.clientHeight).toBeGreaterThan(cut);
    expect(one('.post__more')).toBeUndefined();
    expect(document.activeElement).toBe(text);
  });

  it('has no See more under a text that fits', async () => {
    create(courseNote('a', { content: '- one\n- two' }));
    await new Promise(r => setTimeout(r, 50));
    fixture.detectChanges();
    expect(one('.post__more')).toBeUndefined();
  });

  it('opens the picture pressed, and says when one does not load', () => {
    const component = create(courseNote('a', { attachments: pictures(3) }));
    let failed = 0;
    component.pictureFailed.subscribe(() => failed++);
    expect(one('.post__pictures').dataset['count']).toBe('3');
    all('.post__picture')[1].click();
    fixture.detectChanges();
    expect(one('.viewer__photo').getAttribute('alt')).toBe('Picture 2');
    one('.post__pictures img').dispatchEvent(new Event('error'));
    expect(failed).toBe(1);
  });

  it('shows the options only to whoever has them', () => {
    const component = create(courseNote('a'));
    expect(one('.post__options')).toBeUndefined();
    fixture.componentRef.setInput('item', courseNote('a', { canDelete: true }));
    fixture.detectChanges();
    let deleted = 0;
    component.delete.subscribe(() => deleted++);
    one('.post__options').click();
    fixture.detectChanges();
    const items = Array.from(document.querySelectorAll<HTMLElement>('.menu__item'));
    expect(items.map(i => i.textContent!.trim())).toEqual([jasmine.stringContaining('Delete')] as never);
    items[0].click();
    expect(deleted).toBe(1);
  });

  describe('reactions', () => {
    const people = [{ id: 'usr_an', name: 'An', avatarUrl: null }];
    const thumb = () => one('.thumb');
    const pick = () => all('.pick__one');

    it('counts all of them and shows the three used most', () => {
      create(courseNote('a', {
        reactions: [
          { emoji: 'LIKE', count: 1, mine: false, people }, { emoji: 'LOVE', count: 4, mine: false, people },
          { emoji: 'WOW', count: 3, mine: false, people }, { emoji: 'SAD', count: 2, mine: false, people },
        ],
      }));
      expect(thumb().textContent).toContain('10');
      expect(all('.face').map(f => f.textContent)).toEqual(['❤️', '😮', '😢']);
    });

    it('likes at once, tells the host when it is saved, and takes a refused one back', () => {
      const component = create(courseNote('a'));
      const settled: string[] = [];
      const failed: number[] = [];
      component.reacted.subscribe(r => settled.push(r.emoji));
      component.reactionFailed.subscribe(e => failed.push(e.status));
      const answer = new Subject<void>();
      service.react.and.returnValue(answer);
      thumb().click();
      fixture.detectChanges();
      expect(service.react).toHaveBeenCalledOnceWith('a', 'LIKE');
      expect(thumb().getAttribute('aria-pressed')).toBe('true');
      expect(settled).toEqual([]);
      answer.error(new HttpErrorResponse({ status: 500 }));
      fixture.detectChanges();
      expect(thumb().getAttribute('aria-pressed')).toBe('false');
      expect(failed).toEqual([500]);
      service.react.and.returnValue(of(undefined));
      thumb().click();
      expect(settled).toEqual(['LIKE']);
    });

    describe('the row', () => {
      beforeEach(() => jasmine.clock().install());
      afterEach(() => jasmine.clock().uninstall());

      const wait = (ms: number) => {
        jasmine.clock().tick(ms);
        fixture.detectChanges();
      };

      it('opens under a resting mouse, sends the one chosen and closes', () => {
        create(courseNote('a'));
        pointer(one('.likes'), 'pointerenter', 'mouse');
        wait(399);
        expect(pick().length).toBe(0);
        wait(1);
        expect(pick().length).toBe(6);
        pick()[1].click();
        fixture.detectChanges();
        expect(service.react).toHaveBeenCalledOnceWith('a', 'LOVE');
        expect(pick().length).toBe(0);
      });

      it('opens under a held finger, whose release is not a like', () => {
        create(courseNote('a'));
        pointer(thumb(), 'pointerdown', 'touch');
        wait(450);
        expect(pick().length).toBe(6);
        pointer(thumb(), 'pointerup', 'touch');
        thumb().click();
        fixture.detectChanges();
        expect(service.react).not.toHaveBeenCalled();
        expect(pick().length).toBe(6);
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        fixture.detectChanges();
        expect(pick().length).toBe(0);
      });

      it('stays closed under a short tap and under a scroll', () => {
        create(courseNote('a'));
        pointer(thumb(), 'pointerdown', 'touch');
        wait(100);
        pointer(thumb(), 'pointerup', 'touch');
        thumb().click();
        expect(service.react).toHaveBeenCalledTimes(1);
        pointer(thumb(), 'pointerdown', 'touch');
        pointer(thumb(), 'pointercancel', 'touch');
        wait(1000);
        expect(pick().length).toBe(0);
      });

      it('opens by the keyboard on its first reaction, and Esc gives the focus back', () => {
        create(courseNote('a'));
        one('.more').click();
        fixture.detectChanges();
        wait(0);
        expect(document.activeElement).toBe(pick()[0]);
        pick()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        fixture.detectChanges();
        expect(pick().length).toBe(0);
        expect(document.activeElement).toBe(one('.more'));
      });

      it('keeps the focus on the post after a reaction chosen by a key', () => {
        create(courseNote('a'));
        one('.more').click();
        fixture.detectChanges();
        wait(0);
        pick()[2].click();
        fixture.detectChanges();
        expect(service.react).toHaveBeenCalledOnceWith('a', 'LAUGH');
        expect(pick().length).toBe(0);
        expect(document.activeElement).toBe(one('.more'));
      });

      it('closes on Esc when the mouse opened it and the focus is elsewhere', () => {
        create(courseNote('a'));
        pointer(one('.likes'), 'pointerenter', 'mouse');
        wait(400);
        expect(pick().length).toBe(6);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        fixture.detectChanges();
        expect(pick().length).toBe(0);
        expect(document.activeElement).not.toBe(one('.more'));
      });
    });
  });
});
