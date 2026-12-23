import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { ReviewAnswerComponent } from './review-answer.component';
import { ReviewService, SIGNED_OUT } from '../../../services';
import { ToastService } from '../../../shared/components';
import { AnswerMark, AttachmentResponse, StudentAnswerResponse, SubmissionResponse } from '../../../shared/models';

/** `at` is when the text last changed, `v` the server's count of writes (its `updatedAt`). */
function answer(v: number, change: Partial<StudentAnswerResponse> = {}): StudentAnswerResponse {
  return {
    id: 'ans_1', questionId: 'q_1', questionContent: 'Why?', answer: 'Because', teacherComment: null,
    mark: null, markSource: null, answeredAt: 100, createdAt: 0, updatedAt: v, ...change,
  };
}
const marked = (v: number, mark: AnswerMark | null, change: Partial<StudentAnswerResponse> = {}) =>
  answer(v, { mark, markSource: mark && 'TEACHER', ...change });

const refusal = (status: number, reason?: string) =>
  new HttpErrorResponse({ status, error: reason ? { errors: [{ reason }] } : null });
const CHANGED = 'This answer changed. Here is the latest.';

@Component({
  imports: [ReviewAnswerComponent],
  template: `
    @if (drawn()) {
      <app-review-answer
        [answer]="answer()" [photos]="photos()" studentName="Ann" [canMark]="canMark()"
        (answerChange)="onChange($event)" (stale)="stale = stale + 1" (photoError)="photoErrors = photoErrors + 1"
      />
    }
  `,
})
class HostComponent {
  drawn = signal(true);
  answer = signal<StudentAnswerResponse | null>(answer(1));
  photos = signal<AttachmentResponse[]>([]);
  canMark = signal(true);
  changes: StudentAnswerResponse[] = [];
  stale = 0;
  photoErrors = 0;
  /** As a real host does: the saved answer replaces its own copy of that answer. */
  onChange(saved: StudentAnswerResponse): void {
    this.changes.push(saved);
    if (this.answer()?.id === saved.id) this.answer.set(saved);
  }
}

describe('ReviewAnswerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;
  let toast: ToastService;
  /** One entry for each call made, answered by the test when it chooses. */
  let marks: { id: string; mark: AnswerMark | null; answeredAt: number; reply: Subject<StudentAnswerResponse> }[];
  let comments: { id: string; text: string; reply: Subject<SubmissionResponse> }[];

  beforeEach(() => {
    marks = [];
    comments = [];
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{
        provide: ReviewService,
        useValue: {
          mark: (id: string, mark: AnswerMark | null, answeredAt: number) => {
            const reply = new Subject<StudentAnswerResponse>();
            marks.push({ id, mark, answeredAt, reply });
            return reply;
          },
          comment: (id: string, text: string) => {
            const reply = new Subject<SubmissionResponse>();
            comments.push({ id, text, reply });
            return reply;
          },
        },
      }],
    });
    toast = TestBed.inject(ToastService);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  const button = (name: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  const toasts = () => toast.messages().map(m => m.text);

  /** The mark on screen, read from the two buttons. */
  function shown(): AnswerMark | null {
    fixture.detectChanges();
    const on = (name: string) => button(name)!.getAttribute('aria-pressed') === 'true';
    expect(on('Right') && on('Wrong')).toBeFalse();
    return on('Right') ? 'RIGHT' : on('Wrong') ? 'WRONG' : null;
  }
  function press(name: 'Right' | 'Wrong'): void {
    button(name)!.click();
    fixture.detectChanges();
  }
  function reply(i: number, saved: StudentAnswerResponse): void {
    marks[i].reply.next(saved);
    marks[i].reply.complete();
    fixture.detectChanges();
  }
  function fail(i: number, err: HttpErrorResponse): void {
    marks[i].reply.error(err);
    fixture.detectChanges();
  }
  function set(change: () => void): void {
    change();
    fixture.detectChanges();
  }
  const card = () => fixture.debugElement.children[0].componentInstance as ReviewAnswerComponent;
  function saveComment(text: string): void {
    card().editComment();
    card().draft.set(text);
    card().saveComment();
    fixture.detectChanges();
  }
  function replyComment(i: number, copy: StudentAnswerResponse): void {
    comments[i].reply.next({ id: 'sub_1', answers: [answer(9, { id: 'ans_0' }), copy] } as SubmissionResponse);
    comments[i].reply.complete();
    fixture.detectChanges();
  }

  describe('the order of marks', () => {
    it('shows a press at once and hands the host the saved answer', () => {
      press('Right');
      expect(shown()).toBe('RIGHT');
      expect(marks.map(m => [m.id, m.mark, m.answeredAt])).toEqual([['ans_1', 'RIGHT', 100]]);
      expect(host.changes).toEqual([]);

      const saved = marked(2, 'RIGHT');
      reply(0, saved);
      expect(shown()).toBe('RIGHT');
      expect(host.changes).toEqual([saved]);
      expect(toasts()).toEqual([]);
    });

    it('clears the mark when the chosen one is pressed again', () => {
      press('Right');
      reply(0, marked(2, 'RIGHT'));
      press('Right');
      expect(shown()).toBeNull();
      expect(marks[1].mark).toBeNull();
      reply(1, marked(3, null));
      expect(shown()).toBeNull();
    });

    it('holds a second press until the first has answered', () => {
      press('Right');
      press('Wrong');
      expect(marks.length).toBe(1);
      expect(shown()).toBe('WRONG');

      reply(0, marked(2, 'RIGHT'));
      expect(shown()).toBe('WRONG');
      expect(marks.length).toBe(2);
      expect(marks[1].mark).toBe('WRONG');

      reply(1, marked(3, 'WRONG'));
      expect(shown()).toBe('WRONG');
      expect(marks.length).toBe(2);
      expect(host.changes.at(-1)!.mark).toBe('WRONG');
    });

    it('sends only the last of the presses that waited', () => {
      press('Right');
      press('Wrong');
      press('Right');
      expect(shown()).toBe('RIGHT');
      reply(0, marked(2, 'RIGHT'));
      expect(marks.map(m => m.mark)).toEqual(['RIGHT', 'RIGHT']);
      reply(1, marked(3, 'RIGHT'));
      expect(marks.length).toBe(2);
      expect(shown()).toBe('RIGHT');
    });

    it('clears a press that is still on its way when it is pressed again', () => {
      press('Right');
      press('Right');
      expect(shown()).toBeNull();
      reply(0, marked(2, 'RIGHT'));
      expect(shown()).toBeNull();
      expect(marks[1].mark).toBeNull();
      reply(1, marked(3, null));
      expect(shown()).toBeNull();
    });

    it('on a 409 says the server\'s sentence, asks for the answer again and shows the last saved mark', () => {
      host.answer.set(marked(1, 'WRONG'));
      fixture.detectChanges();
      press('Right');
      fail(0, refusal(409, CHANGED));
      expect(toasts()).toEqual([CHANGED]);
      expect(host.stale).toBe(1);
      expect(host.changes).toEqual([]);
      expect(shown()).toBe('WRONG');
    });

    it('drops a press that waited behind a 409: it was made on the same old answer', () => {
      press('Right');
      press('Wrong');
      fail(0, refusal(409, CHANGED));
      expect(marks.length).toBe(1);
      expect(host.stale).toBe(1);
      expect(toasts()).toEqual([CHANGED]);
      expect(shown()).toBeNull();

      host.answer.set(answer(5, { answer: 'New text', answeredAt: 200 }));
      fixture.detectChanges();
      press('Wrong');
      expect(marks[1].answeredAt).toBe(200);
    });

    it('drops a press that waited behind a 409 also when the new text is already on screen', () => {
      press('Right');
      press('Wrong');
      host.answer.set(answer(5, { answer: 'New text', answeredAt: 200 }));
      fixture.detectChanges();
      fail(0, refusal(409, CHANGED));
      expect(marks.length).toBe(1);
      expect(host.stale).toBe(1);
      expect(toasts()).toEqual([CHANGED]);
      expect(shown()).toBeNull();
    });

    it('goes back to the last saved mark on any other failure', () => {
      press('Right');
      reply(0, marked(2, 'RIGHT'));
      press('Wrong');
      fail(1, refusal(400, 'There is no answer to mark.'));
      expect(shown()).toBe('RIGHT');
      expect(host.stale).toBe(0);

      press('Wrong');
      fail(2, refusal(500, 'a stack trace'));
      expect(shown()).toBe('RIGHT');
      press('Wrong');
      fail(3, refusal(0));
      expect(shown()).toBe('RIGHT');
      expect(toasts()).toEqual(['There is no answer to mark.', 'The mark was not saved.', 'The mark was not saved.']);
    });

    it('still sends the press that waited behind a failure, and only that one reports', () => {
      press('Right');
      press('Wrong');
      fail(0, refusal(500));
      expect(shown()).toBe('WRONG');
      expect(toasts()).toEqual([]);
      expect(marks[1].mark).toBe('WRONG');
      fail(1, refusal(500));
      expect(toasts()).toEqual(['The mark was not saved.']);
      expect(shown()).toBeNull();
    });

    it('keeps the press when the host hands in an older or equal copy during the request, and after it', () => {
      press('Right');
      host.answer.set(answer(1));
      expect(shown()).toBe('RIGHT');
      reply(0, marked(2, 'RIGHT'));
      // The host's re-read left before the mark was saved and lands after it.
      host.answer.set(answer(1));
      expect(shown()).toBe('RIGHT');
    });

    it('takes a newer copy from the host', () => {
      press('Right');
      reply(0, marked(2, 'RIGHT'));
      host.answer.set(marked(3, 'WRONG'));
      expect(shown()).toBe('WRONG');
    });

    it('does not show a press on a text it was not made for, and never sends it with the new text\'s time', () => {
      press('Right');
      press('Wrong');
      host.answer.set(answer(5, { answer: 'New text', answeredAt: 200 }));
      expect(shown()).toBeNull();
      expect(el.textContent).toContain('New text');

      // The first mark was saved before the student's change: its answer is older than the card's.
      reply(0, marked(2, 'RIGHT'));
      expect(shown()).toBeNull();
      expect(el.textContent).toContain('New text');
      expect(host.answer()!.answeredAt).toBe(200);
      expect(marks[1].answeredAt).toBe(100);
      fail(1, refusal(409, CHANGED));
      expect(host.stale).toBe(1);
      expect(shown()).toBeNull();
    });

    it('sends a press made on the new text after the old text\'s request is refused', () => {
      press('Right');
      host.answer.set(answer(5, { answer: 'New text', answeredAt: 200 }));
      fixture.detectChanges();
      press('Wrong');
      expect(marks.length).toBe(1);
      fail(0, refusal(409, CHANGED));
      expect(marks.map(m => [m.mark, m.answeredAt])).toEqual([['RIGHT', 100], ['WRONG', 200]]);
      expect(shown()).toBe('WRONG');
      reply(1, marked(6, 'WRONG', { answer: 'New text', answeredAt: 200 }));
      expect(shown()).toBe('WRONG');
    });

    it('keeps two answers apart when the host gives the card another one', () => {
      press('Right');
      press('Wrong');
      host.answer.set(answer(1, { id: 'ans_2', answer: 'Other' }));
      expect(shown()).toBeNull();
      press('Right');
      expect(marks.map(m => m.id)).toEqual(['ans_1', 'ans_2']);

      reply(0, marked(2, 'RIGHT'));
      expect(marks[2].id).toBe('ans_1');
      expect(marks[2].mark).toBe('WRONG');
      expect(host.changes).toEqual([]);
      expect(shown()).toBe('RIGHT');
    });

    it('finishes the marks of a card that is gone, and the next card for that answer shows them', () => {
      press('Right');
      press('Wrong');
      host.drawn.set(false);
      fixture.detectChanges();
      reply(0, marked(2, 'RIGHT'));
      expect(marks[1].mark).toBe('WRONG');

      host.drawn.set(true);
      expect(shown()).toBe('WRONG');
      reply(1, marked(3, 'WRONG'));
      expect(shown()).toBe('WRONG');
      expect(host.answer()!.mark).toBe('WRONG');
    });

    it('says so when a mark fails after its card is gone', () => {
      press('Right');
      host.drawn.set(false);
      fixture.detectChanges();
      fail(0, refusal(500));
      expect(toasts()).toEqual(['The mark was not saved.']);
      host.drawn.set(true);
      expect(shown()).toBeNull();
    });
  });

  describe('a comment crossing a mark', () => {
    it('keeps the press when the comment answers with the mark from before it', () => {
      press('Right');
      saveComment('Good');
      replyComment(0, answer(2, { teacherComment: 'Good' }));
      expect(shown()).toBe('RIGHT');
      reply(0, marked(3, 'RIGHT', { teacherComment: 'Good' }));
      expect(shown()).toBe('RIGHT');
      expect(host.answer()!.teacherComment).toBe('Good');
    });

    it('ignores a comment\'s copy older than the mark already saved', () => {
      press('Right');
      saveComment('Good');
      reply(0, marked(3, 'RIGHT', { teacherComment: 'Good' }));
      replyComment(0, answer(2, { teacherComment: 'Good' }));
      expect(shown()).toBe('RIGHT');
      expect(host.answer()).toEqual(marked(3, 'RIGHT', { teacherComment: 'Good' }));
    });

    it('ignores a mark\'s copy older than the comment already saved', () => {
      press('Right');
      saveComment('Good');
      replyComment(0, marked(3, 'RIGHT', { teacherComment: 'Good' }));
      reply(0, marked(2, 'RIGHT'));
      expect(shown()).toBe('RIGHT');
      expect(host.answer()!.teacherComment).toBe('Good');
    });

    it('keeps the newer copy when the replies land out of order with no card showing', () => {
      const newer = marked(3, 'RIGHT', { teacherComment: 'Good' });
      press('Right');
      saveComment('Good');
      set(() => host.drawn.set(false));
      reply(0, newer);
      replyComment(0, answer(2, { teacherComment: 'Good' }));
      set(() => host.drawn.set(true));
      expect(host.answer()).toEqual(answer(1));
      expect(shown()).toBe('RIGHT');

      host.answer.set(answer(1, { id: 'ans_2' }));
      fixture.detectChanges();
      press('Right');
      saveComment('Good');
      set(() => host.drawn.set(false));
      replyComment(1, { ...newer, id: 'ans_2' });
      reply(1, marked(2, 'RIGHT', { id: 'ans_2' }));
      set(() => host.drawn.set(true));
      expect(el.querySelector('.review-answer__note-text')?.textContent).toBe('Good');
    });

    it('with an answer the student changed meanwhile, keeps the comment and asks for the rest', () => {
      saveComment('Good');
      press('Right');
      replyComment(0, answer(6, { answer: 'New text', answeredAt: 200, teacherComment: 'Good' }));
      expect(el.textContent).not.toContain('New text');
      expect(host.answer()!.teacherComment).toBe('Good');
      expect(host.stale).toBe(1);
      expect(shown()).toBe('RIGHT');

      // Not seen yet, so a press still carries the time of the text on screen and is refused.
      press('Wrong');
      fail(0, refusal(409, CHANGED));
      expect(marks.length).toBe(1);

      host.answer.set(answer(6, { answer: 'New text', answeredAt: 200, teacherComment: 'Good' }));
      expect(shown()).toBeNull();
      expect(el.textContent).toContain('New text');
      press('Right');
      expect(marks[1].answeredAt).toBe(200);
    });
  });

  describe('sign-out', () => {
    const signOut = () => {
      TestBed.inject(SIGNED_OUT).next();
      fixture.detectChanges();
    };

    it('drops the waiting press, and the late answer to the one sent brings nothing back', () => {
      press('Right');
      press('Wrong');
      signOut();
      expect(shown()).toBeNull();
      reply(0, marked(2, 'RIGHT'));
      expect(marks.length).toBe(1);
      expect(shown()).toBeNull();
      expect(host.changes).toEqual([]);
    });

    it('drops the waiting press when the one sent fails, and says that one failed', () => {
      press('Right');
      press('Wrong');
      signOut();
      fail(0, refusal(401));
      expect(marks.length).toBe(1);
      expect(shown()).toBeNull();
      expect(host.stale).toBe(0);
      expect(toasts()).toEqual(['The mark was not saved.']);
    });

    it('forgets a saved mark', () => {
      press('Right');
      reply(0, marked(2, 'RIGHT'));
      signOut();
      host.answer.set(answer(1));
      expect(shown()).toBeNull();
    });

    it('a late answer leaves the next session\'s press on that answer alone', () => {
      press('Right');
      signOut();
      press('Wrong');
      press('Right');
      reply(0, marked(2, 'RIGHT'));
      expect(marks.map(m => m.mark)).toEqual(['RIGHT', 'WRONG']);
      reply(1, marked(3, 'WRONG'));
      expect(marks.map(m => m.mark)).toEqual(['RIGHT', 'WRONG', 'RIGHT']);
    });

    it('a comment\'s late answer brings nothing back', () => {
      saveComment('Good');
      signOut();
      replyComment(0, answer(6, { answeredAt: 200, teacherComment: 'Good' }));
      expect(host.changes).toEqual([]);
      expect(host.stale).toBe(0);
      expect(el.querySelector('.review-answer__note-text')).toBeNull();
    });
  });

  describe('the card', () => {
    afterEach(() => fixture.nativeElement.remove());

    const picture = (width: number) =>
      `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"></svg>`)}`;
    const photo = (id: string, width: number): AttachmentResponse =>
      ({ id, kind: 'IMAGE', contentType: 'image/jpeg', sizeBytes: 1, url: picture(width), urlExpiresAt: 0, createdAt: 0 });

    const find = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(selector);
    const byText = (text: string) =>
      Array.from(el.querySelectorAll('button')).find(b => b.textContent!.trim() === text) ?? null;
    const textarea = () => find<HTMLTextAreaElement>('textarea');
    const note = () => find('.review-answer__note-text')?.textContent ?? null;

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    function click(target: HTMLElement | null): void {
      target!.click();
      fixture.detectChanges();
    }
    function type(text: string): void {
      textarea()!.value = text;
      textarea()!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    const editButton = () => find<HTMLButtonElement>('button[aria-label="Edit comment for Ann"]');

    it('keeps the line breaks of the answer and of the comment', () => {
      set(() => host.answer.set(answer(2, { answer: 'One\nTwo', teacherComment: 'Three\nFour' })));
      const text = find('.review-answer__text')!;
      expect(text.textContent).toBe('One\nTwo');
      expect(getComputedStyle(text).whiteSpace).toBe('pre-wrap');
      expect(note()).toBe('Three\nFour');
      expect(getComputedStyle(find('.review-answer__note-text')!).whiteSpace).toBe('pre-wrap');
    });

    it('says (no answer) with no row, no text or only white space, and still shows the photos', () => {
      set(() => host.photos.set([photo('a1', 10)]));
      for (const row of [null, answer(2, { answer: null }), answer(3, { answer: ' \n ' })]) {
        set(() => host.answer.set(row));
        expect(find('.review-answer__empty')!.textContent).toBe('(no answer)');
        expect(find('.review-answer__text')).toBeNull();
        expect(el.querySelectorAll('img').length).toBe(1);
      }
    });

    it('without canMark has no buttons or editor, and still shows a saved comment with no Edit', () => {
      set(() => host.canMark.set(false));
      expect(el.querySelectorAll('button').length).toBe(0);
      expect(textarea()).toBeNull();
      set(() => host.answer.set(answer(2, { teacherComment: 'Good' })));
      expect(note()).toBe('Good');
      // Any teacher of the course may have written it.
      expect(find('.review-answer__note-title')!.textContent).toBe('Comment');
      expect(el.querySelectorAll('button').length).toBe(0);
    });

    it('names the two mark buttons and says which is pressed', () => {
      expect(find('[role="group"]')!.getAttribute('aria-label')).toBe('Mark for Ann');
      expect(button('Right')!.title).toBe('Right');
      expect(button('Wrong')!.title).toBe('Wrong');
      expect(button('Right')!.getAttribute('aria-pressed')).toBe('false');
      const plain = getComputedStyle(button('Right')!).backgroundColor;
      set(() => host.answer.set(marked(2, 'RIGHT')));
      expect(button('Right')!.getAttribute('aria-pressed')).toBe('true');
      expect(button('Wrong')!.getAttribute('aria-pressed')).toBe('false');
      expect(getComputedStyle(button('Wrong')!).backgroundColor).toBe(plain);
    });

    it('says a mark came from the answer key until the first press', () => {
      set(() => host.answer.set(answer(2, { mark: 'RIGHT', markSource: 'KEY' })));
      expect(el.textContent).toContain('Marked by the answer key');
      press('Wrong');
      expect(el.textContent).not.toContain('Marked by the answer key');
    });

    it('adds a comment', () => {
      click(byText('Add comment'));
      expect(byText('Add comment')).toBeNull();
      type('Well done');
      click(byText('Save'));
      expect(comments.map(c => [c.id, c.text])).toEqual([['ans_1', 'Well done']]);
      expect(textarea()!.disabled).toBeTrue();
      expect(byText('Cancel')!.disabled).toBeTrue();

      replyComment(0, answer(2, { teacherComment: 'Well done' }));
      expect(note()).toBe('Well done');
      expect(textarea()).toBeNull();
      expect(host.changes.map(c => c.teacherComment)).toEqual(['Well done']);
      expect(toasts()).toEqual(['Comment saved']);
    });

    it('edits from the saved text, and saving it empty removes the comment', () => {
      set(() => host.answer.set(answer(2, { teacherComment: 'Old' })));
      expect(byText('Add comment')).toBeNull();
      click(editButton());
      expect(textarea()!.value).toBe('Old');
      expect(note()).toBeNull();
      type('');
      click(byText('Save'));
      expect(comments[0].text).toBe('');
      replyComment(0, answer(3));
      expect(note()).toBeNull();
      expect(byText('Add comment')).not.toBeNull();
      expect(toasts()).toEqual(['Comment removed']);
    });

    it('sends nothing and says nothing when an empty box is saved and there was no comment', async () => {
      document.body.appendChild(fixture.nativeElement);
      for (const blank of ['', ' \n ']) {
        click(byText('Add comment'));
        type(blank);
        click(byText('Save'));
        await settle();
        expect(textarea()).toBeNull();
        expect(document.activeElement).toBe(byText('Add comment'));
      }
      expect(comments.length).toBe(0);
      expect(toasts()).toEqual([]);
    });

    it('sends nothing on Cancel', () => {
      click(byText('Add comment'));
      type('Never mind');
      click(byText('Cancel'));
      expect(textarea()).toBeNull();
      expect(comments.length).toBe(0);
    });

    it('keeps the editor and its text when a save fails', () => {
      click(byText('Add comment'));
      type('Keep me');
      click(byText('Save'));
      comments[0].reply.error(refusal(400, 'That is too long.'));
      fixture.detectChanges();
      expect(textarea()!.value).toBe('Keep me');
      expect(textarea()!.disabled).toBeFalse();
      expect(toasts()).toEqual(['That is too long.']);
    });

    it('keeps the draft when a mark answers meanwhile', () => {
      press('Right');
      click(byText('Add comment'));
      type('Half');
      reply(0, marked(2, 'RIGHT'));
      expect(textarea()!.value).toBe('Half');
    });

    it('cancels the editor on Escape without the key reaching the document', () => {
      document.body.appendChild(fixture.nativeElement);
      const heard = jasmine.createSpy('document keydown');
      click(byText('Add comment'));
      document.addEventListener('keydown', heard);
      textarea()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.removeEventListener('keydown', heard);
      fixture.detectChanges();
      expect(textarea()).toBeNull();
      expect(heard).not.toHaveBeenCalled();
    });

    /** Presses Escape where the focus is, and says whether the document heard it. */
    function escapeReachesDocument(): boolean {
      const heard = jasmine.createSpy('document keydown');
      document.addEventListener('keydown', heard);
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.removeEventListener('keydown', heard);
      fixture.detectChanges();
      return heard.calls.any();
    }

    it('holds the focus and stops Escape while a comment is being saved', async () => {
      document.body.appendChild(fixture.nativeElement);
      click(byText('Add comment'));
      type('Keep me');
      byText('Save')!.focus();
      click(byText('Save'));
      await settle();
      expect(document.activeElement).toBe(find('.review-answer__editor'));
      expect(escapeReachesDocument()).toBeFalse();
      expect(textarea()!.value).toBe('Keep me');
    });

    it('puts the focus back in the box when a save fails, so Escape stops at the editor', async () => {
      document.body.appendChild(fixture.nativeElement);
      click(byText('Add comment'));
      type('Keep me');
      byText('Save')!.focus();
      click(byText('Save'));
      comments[0].reply.error(refusal(500));
      await settle();
      expect(document.activeElement).toBe(textarea());
      expect(textarea()!.value).toBe('Keep me');
      expect(escapeReachesDocument()).toBeFalse();
    });

    it('leaves the focus alone when a save fails after the teacher moved on', async () => {
      document.body.appendChild(fixture.nativeElement);
      const outside = document.body.appendChild(document.createElement('input'));
      click(byText('Add comment'));
      type('Good');
      click(byText('Save'));
      outside.focus();
      comments[0].reply.error(refusal(500));
      await settle();
      expect(document.activeElement).toBe(outside);
      outside.remove();
    });

    it('moves the focus into the editor, and back to the button when it closes', async () => {
      document.body.appendChild(fixture.nativeElement);
      click(byText('Add comment'));
      await settle();
      expect(document.activeElement).toBe(textarea());
      click(byText('Cancel'));
      await settle();
      expect(document.activeElement).toBe(byText('Add comment'));

      click(byText('Add comment'));
      type('Good');
      byText('Save')!.focus();
      click(byText('Save'));
      replyComment(0, answer(2, { teacherComment: 'Good' }));
      await settle();
      expect(document.activeElement).toBe(editButton());
    });

    it('leaves the focus alone when a save ends after the teacher moved on, or the card is gone', async () => {
      document.body.appendChild(fixture.nativeElement);
      const outside = document.body.appendChild(document.createElement('input'));
      click(byText('Add comment'));
      type('Good');
      click(byText('Save'));
      outside.focus();
      replyComment(0, answer(2, { teacherComment: 'Good' }));
      await settle();
      expect(document.activeElement).toBe(outside);

      click(editButton());
      click(byText('Save'));
      set(() => host.drawn.set(false));
      replyComment(1, answer(3, { teacherComment: 'Good' }));
      expect(toasts()).toEqual(['Comment saved', 'Comment saved']);
      outside.remove();
    });

    it('shows the photos as lazy 160 px buttons and opens the viewer on the one clicked', () => {
      set(() => host.photos.set([photo('a1', 10), photo('a2', 20)]));
      const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.review-answer__photo'));
      expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['Open photo 1 from Ann', 'Open photo 2 from Ann']);
      const img = buttons[0].querySelector('img')!;
      expect([img.getAttribute('loading'), img.getAttribute('width'), img.getAttribute('height'), img.alt])
        .toEqual(['lazy', '160', '160', 'Photo 1 from Ann']);
      expect(find('.viewer')).toBeNull();

      click(buttons[1]);
      expect(find('.viewer__photo')!.getAttribute('alt')).toBe('Photo 2 from Ann');
      click(find('[aria-label="Next photo"]'));
      expect(find('.viewer__photo')!.getAttribute('alt')).toBe('Photo 1 from Ann');
      click(find('[aria-label="Close"]'));
      expect(find('.viewer')).toBeNull();
    });

    it('keeps the viewer open over fresh links and closes it when its photo goes away', () => {
      set(() => host.photos.set([photo('a1', 10), photo('a2', 20)]));
      click(el.querySelectorAll<HTMLButtonElement>('.review-answer__photo')[1]);
      set(() => host.photos.set([photo('a1', 30), photo('a2', 40)]));
      expect(find('.viewer__photo')!.getAttribute('src')).toBe(picture(40));
      set(() => host.photos.set([photo('a1', 30)]));
      expect(find('.viewer')).toBeNull();
    });

    it('tells the host of a broken photo', () => {
      set(() => host.photos.set([photo('a1', 10)]));
      find('img')!.dispatchEvent(new Event('error'));
      expect(host.photoErrors).toBe(1);
    });
  });
});
