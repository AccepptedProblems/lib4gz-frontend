import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, map } from 'rxjs';
import { ReviewService, SIGNED_OUT } from '../../../services';
import { AnswerMark, StudentAnswerResponse } from '../../../shared/models';
import { ToastService } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';

/** One press, with the `answeredAt` of the answer that was on screen when it was made. */
interface Press {
  mark: AnswerMark | null;
  answeredAt: number;
}

interface Entry {
  /** The newest copy a mark or a comment call answered with. */
  saved?: StudentAnswerResponse;
  sent?: Press;
  /** Pressed while `sent` was out. A later press replaces it. */
  waiting?: Press;
}

/** When the answer last changed. Marking a whole lesson as reviewed turns `answeredAt` negative and keeps the time. */
const answeredTime = (a: StudentAnswerResponse) => Math.abs(a.answeredAt);

/** Above 0 when `a` is the newer copy. The server moves `updatedAt` on every write to the answer. */
export function compareAge(a: StudentAnswerResponse, b: StudentAnswerResponse): number {
  return answeredTime(a) - answeredTime(b) || a.updatedAt - b.updatedAt;
}

/**
 * The order of marks. One request at a time for each answer; only the last press made meanwhile follows it.
 *
 * It lives outside the card because a card goes away (the sheet closes, the host moves to the next
 * student) while its request is out: the waiting press must still be sent, and the card drawn next for
 * that answer must show it.
 */
@Injectable({ providedIn: 'root' })
export class AnswerMarksService {
  private readonly review = inject(ReviewService);
  private readonly toast = inject(ToastService);

  private readonly entries = signal<Record<string, Entry>>({});
  /** Moves at each sign-out: a reply to a request from an earlier session changes nothing here. */
  private session = 0;

  /** `saved`: a newer copy is held. `stale`: the answer changed on the server and must be read again. */
  readonly events = new Subject<{ answerId: string; kind: 'saved' | 'stale' }>();

  constructor() {
    inject(SIGNED_OUT).subscribe(() => {
      this.session++;
      this.entries.set({});
    });
  }

  /** The host's copy, or the one a call answered with if that is not older. */
  newest(answer: StudentAnswerResponse): StudentAnswerResponse {
    const saved = this.entries()[answer.id]?.saved;
    return saved && compareAge(saved, answer) >= 0 ? saved : answer;
  }

  /** The last press not yet answered. One made on an earlier version of the answer does not count. */
  pending(answer: StudentAnswerResponse): { mark: AnswerMark | null } | null {
    const entry = this.entries()[answer.id];
    const press = entry?.waiting ?? entry?.sent;
    return press?.answeredAt === answer.answeredAt ? press : null;
  }

  press(answer: StudentAnswerResponse, mark: AnswerMark | null): void {
    const press: Press = { mark, answeredAt: answer.answeredAt };
    if (this.entries()[answer.id]?.sent) this.patch(answer.id, { waiting: press });
    else this.send(answer.id, press);
  }

  /** A blank text removes the comment. */
  comment(answer: StudentAnswerResponse, text: string): Observable<void> {
    const session = this.session;
    return this.review.comment(answer.id, text).pipe(map(({ answers }) => {
      if (session !== this.session) return;
      const held = this.newest(answer);
      const copy = answers?.find(a => a.id === answer.id);
      if (copy && answeredTime(copy) <= answeredTime(held)) {
        this.keep(copy);
        this.events.next({ answerId: answer.id, kind: 'saved' });
        return;
      }
      // The student changed the answer meanwhile. Its new text waits for the host's read, which brings the
      // photos too: taking `answeredAt` here would let a press mark work the teacher has not seen.
      this.keep({ ...held, teacherComment: copy ? copy.teacherComment : text.trim() || null });
      this.events.next({ answerId: answer.id, kind: 'saved' });
      this.events.next({ answerId: answer.id, kind: 'stale' });
    }));
  }

  private send(answerId: string, press: Press): void {
    const session = this.session;
    this.patch(answerId, { sent: press, waiting: undefined });
    this.review.mark(answerId, press.mark, press.answeredAt).subscribe({
      next: saved => {
        if (session !== this.session) return;
        this.keep(saved);
        this.sendWaiting(answerId);
        this.events.next({ answerId, kind: 'saved' });
      },
      error: (err: unknown) => {
        if (session !== this.session) {
          this.toast.error(apiErrorMessage(err, 'The mark was not saved.'));
          return;
        }
        const changed = err instanceof HttpErrorResponse && err.status === 409;
        // A press on the version just refused would be refused too.
        const dropped = changed && this.entries()[answerId].waiting?.answeredAt === press.answeredAt;
        if (dropped) this.patch(answerId, { waiting: undefined });
        const overtaken = !!this.entries()[answerId].waiting;
        this.sendWaiting(answerId);
        // A failed press that a newer one replaced lost nothing: the newer one reports for itself.
        if (changed || !overtaken) this.toast.error(apiErrorMessage(err, 'The mark was not saved.'));
        if (changed) this.events.next({ answerId, kind: 'stale' });
      },
    });
  }

  private sendWaiting(answerId: string): void {
    const waiting = this.entries()[answerId].waiting;
    if (waiting) this.send(answerId, waiting);
    else this.patch(answerId, { sent: undefined });
  }

  private keep(answer: StudentAnswerResponse): void {
    const saved = this.entries()[answer.id]?.saved;
    if (!saved || compareAge(answer, saved) >= 0) this.patch(answer.id, { saved: answer });
  }

  private patch(answerId: string, change: Entry): void {
    this.entries.update(all => ({ ...all, [answerId]: { ...all[answerId], ...change } }));
  }
}
