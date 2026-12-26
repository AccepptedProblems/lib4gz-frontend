import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { By } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject, of, throwError } from 'rxjs';
import { AuthService, BoardService } from '../../../services';
import { ToastService } from '../../../shared/components';
import { BoardNoteResponse, CourseNote, CursorPage } from '../../../shared/models';
import { CourseLayoutComponent } from '../course-layout/course-layout.component';
import { courseNote } from './course-note.spec-data';
import { CourseNotesComponent } from './course-notes.component';

/** The box the feed scrolls in, as in the course's frame. */
@Component({
  imports: [RouterOutlet],
  template: '<main class="page-scroll" style="height: 400px; overflow-y: auto"><router-outlet /></main>',
})
class FrameComponent {}

describe('CourseNotesComponent', () => {
  let harness: RouterTestingHarness;
  let service: jasmine.SpyObj<BoardService>;
  let toast: jasmine.SpyObj<ToastService>;
  let pages: Subject<CursorPage<CourseNote>>[];
  let page: CourseNotesComponent;
  const courseId = signal('crs_1');

  const root = () => harness.routeNativeElement as HTMLElement;
  const posts = () => Array.from(root().querySelectorAll<HTMLElement>('app-feed-post'));
  const settle = async () => {
    harness.detectChanges();
    await new Promise(r => setTimeout(r, 60));
    harness.detectChanges();
  };
  const answer = async (items: CourseNote[], nextCursor: string | null = null, index = pages.length - 1) => {
    pages[index].next({ items, nextCursor });
    await settle();
  };

  beforeEach(async () => {
    courseId.set('crs_1');
    pages = [];
    service = jasmine.createSpyObj<BoardService>('BoardService', ['courseNotes', 'getNote', 'comments', 'removeNote', 'react', 'updateNote']);
    service.courseNotes.and.callFake(() => {
      const next = new Subject<CursorPage<CourseNote>>();
      pages.push(next);
      return next;
    });
    service.comments.and.returnValue(of({ items: [], nextCursor: null }));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['info', 'error']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: FrameComponent, children: [{ path: 'notes', component: CourseNotesComponent }] }]),
        provideLocationMocks(),
        { provide: BoardService, useValue: service },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_me', name: 'Me' }) } },
        {
          provide: CourseLayoutComponent,
          useValue: { courseId, modulesWithLessons: signal([{ lessons: [{ id: 'les_0' }, { id: 'les_1' }] }]) },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    TestBed.inject(Router).setUpLocationChangeListener();
    await harness.navigateByUrl('/notes', FrameComponent);
    page = harness.routeDebugElement!.query(By.directive(CourseNotesComponent)).componentInstance;
    await settle();
  });

  it('shows the notes in the order given, each with its lesson number, and says when that is all', async () => {
    expect(service.courseNotes).toHaveBeenCalledOnceWith('crs_1', null);
    await answer([courseNote('b'), courseNote('a')]);
    expect(posts().length).toBe(2);
    expect(posts()[0].querySelector('.post__lesson')!.textContent).toContain('1.2 Triangles');
    expect(root().querySelector('.seen')).not.toBeNull();
    expect(pages.length).toBe(1);
  });

  it('asks for the next page near the end, once, and adds no note twice', async () => {
    await answer([courseNote('c'), courseNote('b')], 'older');
    expect(service.courseNotes.calls.mostRecent().args).toEqual(['crs_1', 'older']);
    expect(pages.length).toBe(2);
    await answer([courseNote('b'), courseNote('a')]);
    expect(page.items()!.map(i => i.note.id)).toEqual(['c', 'b', 'a']);
    expect(pages.length).toBe(2);
  });

  it('waits with the next page while the end is far away', async () => {
    await answer(Array.from({ length: 10 }, (_, i) => courseNote(`n${i}`, { content: 'Long line.\n\n'.repeat(12) })), 'older');
    expect(pages.length).toBe(1);
    const box = root().querySelector('.page-scroll') ?? root();
    box.scrollTop = box.scrollHeight;
    await settle();
    expect(pages.length).toBe(2);
  });

  it('keeps the posts when a later page fails, and Retry asks for that page', async () => {
    await answer([courseNote('b')], 'older');
    pages[1].error(new HttpErrorResponse({ status: 500 }));
    await settle();
    expect(posts().length).toBe(1);
    expect(pages.length).toBe(2);
    root().querySelector<HTMLButtonElement>('.failed button')!.click();
    expect(service.courseNotes.calls.mostRecent().args).toEqual(['crs_1', 'older']);
    await answer([courseNote('a')]);
    expect(posts().length).toBe(2);
    expect(root().querySelector('.failed')).toBeNull();
  });

  it('says so when the course has no notes', async () => {
    await answer([]);
    expect(root().querySelector('lib-empty-state')!.textContent).toContain('No notes yet');
    expect(root().querySelector('.seen')).toBeNull();
  });

  it('drops a page on its way when the course changes', async () => {
    courseId.set('crs_2');
    await settle();
    expect(service.courseNotes.calls.mostRecent().args).toEqual(['crs_2', null]);
    await answer([courseNote('old')], null, 0);
    expect(posts().length).toBe(0);
    await answer([courseNote('new')], null, 1);
    expect(page.items()!.map(i => i.note.id)).toEqual(['new']);
  });

  describe('a note opened', () => {
    const post = () => root().querySelector('app-board-post');

    beforeEach(async () => {
      await answer([courseNote('b'), courseNote('a')]);
      service.getNote.and.returnValue(of(courseNote('b', { canMove: true, canEdit: true, canDelete: true, commentCount: 5 }).note));
      posts()[0].querySelector<HTMLButtonElement>('.post__comments')!.click();
      await settle();
    });

    it('is named in the address, and has no Move', () => {
      expect(TestBed.inject(Router).url).toBe('/notes?note=b');
      expect(post()!.querySelector('.post__text')).not.toBeNull();
      expect(post()!.querySelector('.post__move')).toBeNull();
    });

    it('closed by its X brings its post up to date', async () => {
      post()!.querySelector<HTMLButtonElement>('.post__close')!.click();
      await settle();
      expect(TestBed.inject(Router).url).toBe('/notes');
      expect(post()).toBeNull();
      expect(posts()[0].querySelector('.post__comments')!.textContent).toContain('5');
      expect(posts().length).toBe(2);
    });

    it('closes on Back', async () => {
      TestBed.inject(Location).back();
      await settle();
      expect(post()).toBeNull();
      expect(posts()[0].querySelector('.post__comments')!.textContent).toContain('5');
    });

    it('leaves the feed when somebody deleted it meanwhile', async () => {
      service.getNote.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      post()!.querySelector<HTMLButtonElement>('.post__close')!.click();
      await settle();
      expect(page.items()!.map(i => i.note.id)).toEqual(['a']);
    });
  });

  it('keeps the scroll place while a note is open and after it is closed', async () => {
    const long = 'Long line.\n\n'.repeat(12);
    await answer(Array.from({ length: 10 }, (_, i) => courseNote(`n${i}`, { content: long })));
    service.getNote.and.callFake(id => of(courseNote(id, { content: long }).note));
    const box = root().closest('.page-scroll') ?? root().querySelector('.page-scroll')!;
    box.scrollTop = 700;
    posts()[4].querySelector<HTMLButtonElement>('.post__comments')!.click();
    await settle();
    expect(root().querySelector('app-board-post')).not.toBeNull();
    expect(box.scrollTop).toBe(700);
    root().querySelector<HTMLButtonElement>('app-board-post .post__close')!.click();
    await settle();
    expect(root().querySelector('app-board-post')).toBeNull();
    expect(box.scrollTop).toBe(700);
  });

  it('says when the note a link names is gone', async () => {
    await answer([courseNote('a')]);
    service.getNote.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    page.openNote('zz');
    await settle();
    expect(toast.info).toHaveBeenCalledOnceWith('This was removed.');
    expect(TestBed.inject(Router).url).toBe('/notes');
    expect(posts().length).toBe(1);
  });

  describe('the options of a post', () => {
    const mine = { canEdit: true, canDelete: true };
    const choose = async (label: string) => {
      root().querySelector<HTMLButtonElement>('.post__options')!.click();
      await settle();
      Array.from(document.querySelectorAll<HTMLElement>('.menu__item')).find(i => i.textContent!.includes(label))!.click();
      await settle();
    };
    const dialogButton = (label: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog button')).find(b => b.textContent!.includes(label))!;

    beforeEach(async () => {
      await answer([courseNote('b', mine), courseNote('a')]);
      service.getNote.and.returnValue(of(courseNote('b', mine).note));
    });

    it('Delete asks, with no window behind it, and takes the post away', async () => {
      service.removeNote.and.returnValue(of(undefined));
      await choose('Delete');
      expect(root().querySelector('.layer')).toBeNull();
      expect(service.removeNote).not.toHaveBeenCalled();
      dialogButton('Delete').click();
      await settle();
      expect(service.removeNote).toHaveBeenCalledOnceWith('b');
      expect(page.items()!.map(i => i.note.id)).toEqual(['a']);
      expect(root().querySelector('app-board-post')).toBeNull();
    });

    it('Delete cancelled leaves everything', async () => {
      await choose('Delete');
      dialogButton('Cancel').click();
      await settle();
      expect(posts().length).toBe(2);
      expect(root().querySelector('app-board-post')).toBeNull();
    });

    it('Edit opens the edit box alone, and the saved text shows in the post', async () => {
      await choose('Edit');
      expect(root().querySelector('.layer')).toBeNull();
      expect(document.querySelector('app-board-composer')).not.toBeNull();
      const saved = courseNote('b', { ...mine, content: 'Changed' }).note;
      service.updateNote.and.returnValue(of(saved));
      service.getNote.and.returnValue(of(saved));
      Array.from(document.querySelectorAll<HTMLButtonElement>('app-board-composer button')).find(b => b.textContent!.trim() === 'Save')!.click();
      await settle();
      expect(document.querySelector('app-board-composer')).toBeNull();
      expect(posts()[0].querySelector('.post__text')!.textContent).toContain('Changed');
    });
  });

  describe('while a note is on its way', () => {
    const mine = { canEdit: true, canDelete: true };
    const reads = new Map<string, Subject<BoardNoteResponse>[]>();
    const choose = async (index: number, label: string) => {
      posts()[index].querySelector<HTMLButtonElement>('.post__options')!.click();
      await settle();
      Array.from(document.querySelectorAll<HTMLElement>('.menu__item')).find(i => i.textContent!.includes(label))!.click();
      await settle();
    };

    beforeEach(async () => {
      reads.clear();
      service.getNote.and.callFake(id => {
        const read = new Subject<BoardNoteResponse>();
        reads.set(id, [...(reads.get(id) ?? []), read]);
        return read;
      });
      await answer([courseNote('b', { ...mine, content: 'Text of b' }), courseNote('a', { ...mine, content: 'Text of a' })]);
    });

    it('a second Edit takes the place of the first, with its own text', async () => {
      await choose(0, 'Edit');
      await choose(1, 'Edit');
      reads.get('b')![0].next(courseNote('b', { ...mine, content: 'Text of b' }).note);
      await settle();
      expect(document.querySelector('app-board-composer')).toBeNull();
      reads.get('a')![0].next(courseNote('a', { ...mine, content: 'Text of a' }).note);
      await settle();
      const saved = courseNote('a', mine).note;
      service.updateNote.and.returnValue(of(saved));
      Array.from(document.querySelectorAll<HTMLButtonElement>('app-board-composer button')).find(b => b.textContent!.trim() === 'Save')!.click();
      expect(service.updateNote).toHaveBeenCalledOnceWith('a', jasmine.objectContaining({ content: 'Text of a' }));
    });

    it('a note found deleted takes no other note\'s edit box with it', async () => {
      page.refresh('b');
      await choose(1, 'Edit');
      reads.get('a')![0].next(courseNote('a', { ...mine, content: 'Text of a' }).note);
      await settle();
      reads.get('b')![0].error(new HttpErrorResponse({ status: 404 }));
      await settle();
      expect(page.items()!.map(i => i.note.id)).toEqual(['a']);
      expect(document.querySelector('app-board-composer')).not.toBeNull();
    });

    it('another note opened drops the delete question', async () => {
      await choose(0, 'Delete');
      posts()[1].querySelector<HTMLButtonElement>('.post__comments')!.click();
      await settle();
      reads.get('b')![0].next(courseNote('b', mine).note);
      await settle();
      expect(root().querySelectorAll('app-board-post').length).toBe(1);
      expect(document.body.textContent).not.toContain('Delete this note?');
    });

    it('an older read does not take a saved reaction off the post', async () => {
      page.refresh('b');
      service.react.and.returnValue(of(undefined));
      posts()[0].querySelector<HTMLButtonElement>('.thumb')!.click();
      await settle();
      expect(reads.get('b')!.length).toBe(2);
      reads.get('b')![0].next(courseNote('b', mine).note);
      await settle();
      expect(posts()[0].querySelector('.thumb')!.getAttribute('aria-pressed')).toBe('true');
      const like = { emoji: 'LIKE' as const, count: 3, mine: true, people: [] };
      reads.get('b')![1].next(courseNote('b', { ...mine, reactions: [like] }).note);
      await settle();
      expect(posts()[0].querySelector('.thumb')!.textContent).toContain('3');
    });
  });

  it('reads a note again once when its picture does not load', async () => {
    await answer([courseNote('a')]);
    service.getNote.and.returnValue(of(courseNote('a').note));
    page.onPictureFailed('a');
    page.onPictureFailed('a');
    expect(service.getNote).toHaveBeenCalledTimes(1);
  });
});
