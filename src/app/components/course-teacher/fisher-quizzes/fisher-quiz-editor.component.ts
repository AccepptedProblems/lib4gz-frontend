import {
  Component, DestroyRef, HostListener, Injector, OnInit, afterNextRender, computed, inject, signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, forkJoin, tap } from 'rxjs';
import { FisherService, ModuleService, RaceService } from '../../../services';
import { FisherQuestionKind, GameQuestionCounts, ModuleResponse, RaceQuestionResponse } from '../../../shared/models';
import { ButtonComponent, CheckboxComponent, DialogComponent, SelectComponent, SideSheetComponent, SkeletonComponent } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { MAX_CHOICE_OPTIONS, MAX_QUESTIONS, MIN_CHOICE_OPTIONS, titleFault } from './fisher-quiz-limits';
import {
  QuestionForm, QuestionState, QuestionView, blankForm, copyForm, draftOf, formFault, formOf, shortText,
} from './fisher-question-form';
import { CallQueue, CallStep } from './fisher-call-queue';
import { AddChoice, FisherQuestionListComponent } from './fisher-question-list.component';
import { FisherQuestionCanvasComponent } from './fisher-question-canvas.component';
import { FisherQuestionSettingsComponent } from './fisher-question-settings.component';
import { FisherFastCreateComponent } from './fisher-fast-create.component';
import { readQuizPaste } from './fisher-quiz-paste';

type ScreenState = 'loading' | 'loaded' | 'error';
type PickerState = 'loading' | 'loaded' | 'error';

/** How many bank questions the picker asks for at a time. */
const BANK_PAGE_SIZE = 20;

/** The quiet time after the last change to a question before it is sent. */
export const SAVE_DELAY_MS = 800;

/** The longest leaving waits for the queue before it asks. */
export const LEAVE_WAIT_MS = 8000;

/** The title's timer key; no question key has a space. */
const TITLE = ' title';

/** What a paste with no numbered line says. */
const NOT_NUMBERED = 'No question was added. Number each question: 1. then its text. A choice question has two to four options a) to d) '
  + 'with * on the right one; a fill in the blank has ___ and a line starting with =.';

/** A failure shown on the page itself, one of each kind; each stays until its own kind succeeds or it is dismissed. */
export type NoticeKind = 'delete' | 'order' | 'orphan' | 'copy';

/** One question of the page. `key` stays for the page's life; `id` is the server's, null until the first add lands. */
interface Entry {
  key: string;
  id: string | null;
  form: QuestionForm;
  /** The draft the server holds, as JSON; null when it holds none. */
  saved: string | null;
  /** The sentence of the last refused or failed save; '' when none. Only Retry or a new change clears it. */
  error: string;
  /** Faults show beside their fields once the question was left, paused on, or retried. */
  checked: boolean;
  /** Its DELETE is queued or travelling; it leaves the page when the call lands. */
  deleting: boolean;
}

function viewOf(e: Entry): QuestionView {
  if (e.deleting) return { key: e.key, form: e.form, state: 'deleting', note: '', fault: null };
  const fault = formFault(e.form);
  if (e.error) return { key: e.key, form: e.form, state: 'failed', note: e.error, fault };
  if (fault) return { key: e.key, form: e.form, state: 'unfinished', note: fault.message, fault };
  const waiting = JSON.stringify(draftOf(e.form)) !== e.saved;
  return { key: e.key, form: e.form, state: waiting ? 'waiting' : 'saved', note: '', fault: null };
}

function same(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * One Tangerine Fisher quiz on a full screen: the questions on the left, the chosen one typed in
 * place in the centre, its settings on the right. A question saves by itself once the page's own
 * checks pass: SAVE_DELAY_MS after its last change, when another is chosen, and on leaving. Every
 * call goes through one queue, one at a time, and each step reads the page when its turn comes.
 */
@Component({
  selector: 'app-fisher-quiz-editor',
  imports: [
    ButtonComponent, CheckboxComponent, DialogComponent, FisherFastCreateComponent, FisherQuestionCanvasComponent, FisherQuestionListComponent,
    FisherQuestionSettingsComponent, RouterLink, SelectComponent, SideSheetComponent, SkeletonComponent,
  ],
  templateUrl: './fisher-quiz-editor.component.html',
  styleUrl: './fisher-quiz-editor.component.scss',
})
export class FisherQuizEditorComponent implements OnInit {
  readonly maxQuestions = MAX_QUESTIONS;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fisher = inject(FisherService);
  private readonly raceService = inject(RaceService);
  private readonly moduleService = inject(ModuleService);

  courseId = signal('');
  quizId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');
  /** The title the server holds. */
  title = signal('');
  /** The field's first value; never rebound, so a rename landing never overwrites what is being typed. */
  fieldTitle = '';
  /** What the title field holds now. */
  titleText = signal('');
  /** The sentence of the last refused or failed rename; '' when none. Only Retry or a new change clears it. */
  titleFailed = signal('');
  /** The title's fault shows once it was paused on or left. */
  private titleChecked = signal(false);
  titleState = computed<QuestionState>(() => {
    if (this.titleFailed()) return 'failed';
    if (titleFault(this.titleText())) return 'unfinished';
    return this.titleText().trim() === this.title() ? 'saved' : 'waiting';
  });
  titleError = computed(() => this.titleFailed() || (this.titleChecked() ? titleFault(this.titleText()) ?? '' : ''));
  /** Failures shown on the page: a delete, a reorder, a dropped question still on the server, a copy. */
  notices = signal<{ kind: NoticeKind; text: string }[]>([]);
  /** How many questions a failed copy did not copy; 0 when none failed or the notice was dismissed. */
  notCopied = signal(0);

  readonly queue = new CallQueue();
  entries = signal<Entry[]>([]);
  chosenKey = signal<string | null>(null);
  /** The saved ids in the server's order, as far as the page knows. */
  private serverOrder: string[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private seq = 0;
  /** False once the page is destroyed: a call's answer then touches nothing on it. */
  private alive = true;
  /** Calls refused or failed so far: leaving stays when one fails while it waits. */
  private failures = 0;
  /** The LEAVE_WAIT_MS timers of leaves still waiting; one each, as Done may be pressed again meanwhile. */
  private readonly settleTimers = new Set<ReturnType<typeof setTimeout>>();

  views = computed(() => this.entries().map(viewOf));
  chosen = computed(() => this.views().find(v => v.key === this.chosenKey()) ?? null);
  chosenEntry = computed(() => this.entries().find(e => e.key === this.chosenKey()) ?? null);
  /** Every question on the page counts, saved or not. */
  atLimit = computed(() => this.entries().length >= MAX_QUESTIONS);
  /** Unfinished, failed and waiting questions; one being deleted is not counted. */
  unsavedQuestions = computed(() => this.views().filter(v => v.state !== 'saved' && v.state !== 'deleting').length);
  /** The unsaved questions, and the title when it is not saved. */
  unsaved = computed(() => this.unsavedQuestions() + (this.titleState() === 'saved' ? 0 : 1));
  /** Failed questions and a failed title: Retry all shows when there is more than one. */
  failedCount = computed(() => this.views().filter(v => v.state === 'failed').length + (this.titleFailed() ? 1 : 0));
  /** Leaving waited LEAVE_WAIT_MS and calls were still out. */
  stuck = signal(false);
  saveState = computed(() => {
    const views = this.views();
    const title = this.titleState();
    const calls = this.queue.size();
    const pending = calls > 0 || title === 'waiting' || views.some(v => v.state === 'waiting');
    const notSaved = views.filter(v => v.state === 'unfinished' || v.state === 'failed').length
      + (title === 'unfinished' || title === 'failed' ? 1 : 0);
    const saving = calls > 1 ? `Saving… ${calls} to go` : 'Saving…';
    if (notSaved > 0) return pending ? `${saving}, ${notSaved} not saved` : `${notSaved} not saved`;
    return pending ? saving : 'Saved';
  });

  // Fast Create: one text, shown in the side sheet or, in an empty quiz, in the centre.
  fastOpen = signal(false);
  pasteText = signal('');
  pasteWarnings = signal<string[]>([]);
  pasteStatus = signal('');

  deleteKey = signal<string | null>(null);
  leaveAsk = signal(false);
  private leaveAnswer: ((leave: boolean) => void) | null = null;

  // The picker over the course's bank.
  pickerOpen = signal(false);
  pickerState = signal<PickerState>('loading');
  pickerLoadError = signal('');
  pickerError = signal('');
  copying = signal(false);
  modules = signal<ModuleResponse[]>([]);
  /** The open module's questions loaded so far. */
  bank = signal<RaceQuestionResponse[]>([]);
  bankCounts = signal<GameQuestionCounts>({ total: 0, modules: [] });
  bankModuleId = signal('');
  bankNextCursor = signal<string | null>(null);
  bankState = signal<PickerState>('loaded');
  bankLoadingMore = signal(false);
  /** Ticked bank ids from every module, in the order they were ticked: the order the copies are placed in. */
  picked = signal<string[]>([]);
  /** Counts the picker's openings: a copy's answer acts on the sheet only while the one it was sent from is open. */
  private pickerSession = 0;
  /** Each read of the bank's modules and counts, and each read of a module's pages, takes a number; an older answer is dropped. */
  private bankToken = 0;
  private pageToken = 0;
  placesLeft = computed(() => Math.max(0, MAX_QUESTIONS - this.entries().length));
  /** One choice per module with how many questions it holds. */
  bankChoices = computed(() => this.modules().map(m => ({
    id: m.id, label: `${m.title} · ${this.bankCounts().modules.find(c => c.moduleId === m.id)?.count ?? 0}`,
  })));

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.alive = false;
      this.timers.forEach(t => clearTimeout(t));
      this.settleTimers.forEach(t => clearTimeout(t));
      // No save waiting is sent once the page is gone; a clean-up still is, and the call travelling still ends.
      this.queue.close();
    });
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      const quizId = params.get('quizId');
      if (id && quizId && (id !== this.courseId() || quizId !== this.quizId())) {
        this.courseId.set(id);
        this.quizId.set(quizId);
        this.load();
      }
    });
  }

  listLink(): string[] {
    return ['/course', this.courseId(), 'manage', 'fisher-quizzes'];
  }

  load(): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    this.fisher.getQuiz(this.courseId(), this.quizId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: quiz => {
        this.title.set(quiz.title);
        this.fieldTitle = quiz.title;
        this.titleText.set(quiz.title);
        this.serverOrder = quiz.questions.map(q => q.id);
        this.entries.set(quiz.questions.map(q => {
          const form = formOf(q);
          return { key: q.id, id: q.id, form, saved: JSON.stringify(draftOf(form)), error: '', checked: true, deleting: false };
        }));
        this.chosenKey.set(quiz.questions[0]?.id ?? null);
        this.screenState.set('loaded');
      },
      error: err => {
        this.errorMessage.set(apiErrorMessage(err, 'Could not load the quiz. Check the connection and retry.'));
        this.screenState.set('error');
      },
    });
  }

  private entry(key: string): Entry | undefined {
    return this.entries().find(e => e.key === key);
  }

  private setEntry(key: string, patch: Partial<Entry>): void {
    this.entries.update(list => list.map(e => (e.key === key ? { ...e, ...patch } : e)));
  }

  // ── Title ──────────────────────────────────────────────────────────

  /** A keystroke in the title: kept at once, sent SAVE_DELAY_MS after the last one, like a question. */
  typeTitle(value: string): void {
    this.titleText.set(value);
    this.titleFailed.set('');
    this.clearTimer(TITLE);
    this.timers.set(TITLE, setTimeout(() => {
      this.timers.delete(TITLE);
      this.flushTitle();
    }, SAVE_DELAY_MS));
  }

  /** The field was left or Enter pressed: the title is trimmed in the field and sent now. */
  commitTitle(input: HTMLInputElement): void {
    const value = titleFault(input.value) ? input.value : input.value.trim();
    input.value = value;
    this.titleText.set(value);
    this.flushTitle();
  }

  /** Sends the title if it can be sent: its fault now shows. */
  private flushTitle(): void {
    this.clearTimer(TITLE);
    this.titleChecked.set(true);
    if (this.titleFailed() || titleFault(this.titleText())) return;
    // Always queued: a rename still travelling may differ from what is wanted now. The step skips when nothing changed.
    this.queue.push({
      tag: 'rename',
      run: () => {
        if (this.titleFailed() || titleFault(this.titleText())) return null;
        const wanted = this.titleText().trim();
        if (wanted === this.title()) return null;
        return this.fisher.renameQuiz(this.courseId(), this.quizId(), wanted).pipe(
          tap(saved => {
            if (!this.alive) return;
            this.title.set(saved.title);
            // Typed back to the old title while this one travelled: send it now.
            if (this.titleText().trim() !== saved.title) this.flushTitle();
          }),
          catchError(err => {
            if (this.alive) {
              this.failures++;
              this.titleFailed.set(apiErrorMessage(err, 'Could not rename the quiz. Check the connection and retry.'));
            }
            return EMPTY;
          }),
        );
      },
    });
  }

  retryTitle(): void {
    this.titleFailed.set('');
    this.flushTitle();
  }

  // ── Choosing and changing a question ───────────────────────────────

  /** Shows another question; the one left is sent now if it is complete and changed. */
  choose(key: string): void {
    const old = this.chosenKey();
    if (key === old) return;
    if (old) this.flush(old);
    this.chosenKey.set(key);
  }

  /** A change from the canvas or the settings: kept at once, sent SAVE_DELAY_MS after the last one. */
  patch(key: string, patch: Partial<QuestionForm>): void {
    const e = this.entry(key);
    if (!e) return;
    this.setEntry(key, { form: { ...e.form, ...patch }, error: '' });
    this.clearTimer(key);
    this.timers.set(key, setTimeout(() => {
      this.timers.delete(key);
      this.flush(key);
    }, SAVE_DELAY_MS));
  }

  /** Sends the question at once if it can be sent: its faults now show. */
  private flush(key: string): void {
    this.clearTimer(key);
    const e = this.entry(key);
    if (!e) return;
    if (!e.checked) this.setEntry(key, { checked: true });
    this.trySave(key);
  }

  private flushAll(): void {
    this.entries().forEach(e => this.flush(e.key));
    if (this.timers.has(TITLE) || this.titleState() !== 'saved') this.flushTitle();
  }

  private clearTimer(key: string): void {
    const t = this.timers.get(key);
    if (t !== undefined) clearTimeout(t);
    this.timers.delete(key);
  }

  /** Queues a save unless the question is unfinished, failed or already saved. */
  private trySave(key: string): void {
    const e = this.entry(key);
    if (!e || e.deleting || e.error || formFault(e.form)) return;
    if (JSON.stringify(draftOf(e.form)) === e.saved) return;
    this.queue.push(this.saveStep(key));
  }

  /** An add while the question has no id, else an update; built from the question as it is when its turn comes. */
  private saveStep(key: string): CallStep {
    return {
      tag: `save:${key}`,
      run: () => {
        const e = this.entry(key);
        if (!e || e.error || formFault(e.form)) return null;
        const draft = draftOf(e.form);
        const json = JSON.stringify(draft);
        if (json === e.saved) return null;
        const id = e.id;
        const call = id === null
          ? this.fisher.addQuestion(this.courseId(), this.quizId(), draft)
          : this.fisher.updateQuestion(this.courseId(), this.quizId(), id, draft);
        return call.pipe(
          tap(q => this.landed(key, q.id, json, id === null)),
          catchError(err => {
            this.refused(key, id, err);
            return EMPTY;
          }),
        );
      },
    };
  }

  private landed(key: string, id: string, json: string, added: boolean): void {
    // Deleted on the page while its add travelled: delete it on the server too, ahead of any add
    // waiting, so a full quiz never holds one too many. A clean-up, so it is sent even after the page is gone.
    const orphan = added && !this.entry(key);
    if (orphan) this.queue.pushFront(this.orphanStep(id));
    if (!this.alive) return;
    if (added) this.serverOrder = [...this.serverOrder, id];
    if (!orphan) this.setEntry(key, { id, saved: json });
    this.syncOrder();
  }

  private refused(key: string, sentId: string | null, err: unknown): void {
    const e = this.entry(key);
    if (!this.alive || !e) return;
    // Its confirmed DELETE waits: the question is going, so its failed save keeps no one on the page.
    if (!e.deleting) this.failures++;
    const gone = sentId !== null && err instanceof HttpErrorResponse && err.status === 404;
    if (gone) this.serverOrder = this.serverOrder.filter(x => x !== sentId);
    this.setEntry(key, {
      error: apiErrorMessage(err, 'Could not save this question. Check the connection and retry.'),
      checked: true,
      // The server no longer has it: Retry adds it again.
      ...(gone ? { id: null, saved: null } : {}),
    });
  }

  retry(key: string): void {
    this.setEntry(key, { error: '', checked: true });
    this.trySave(key);
  }

  /** Retries every failed question, in page order, and a failed title. */
  retryAll(): void {
    this.entries().filter(e => e.error).forEach(e => this.retry(e.key));
    if (this.titleFailed()) this.retryTitle();
  }

  // ── Add, duplicate, delete ─────────────────────────────────────────

  add(what: AddChoice): void {
    if (what === 'bank') {
      this.openPicker();
      return;
    }
    if (what === 'fast') {
      // An empty quiz already shows the paste box in the centre.
      if (this.entries().length > 0) this.fastOpen.set(true);
      else this.focusPaste();
      return;
    }
    if (this.atLimit()) return;
    this.insert({ key: this.newKey(), id: null, form: blankForm(what), saved: null, error: '', checked: false, deleting: false }, this.entries().length);
    this.focusText();
  }

  /** The copy lands right under the original and is chosen. */
  duplicate(): void {
    const e = this.chosenEntry();
    if (!e || this.atLimit()) return;
    const at = this.entries().findIndex(x => x.key === e.key) + 1;
    const copy: Entry = { key: this.newKey(), id: null, form: copyForm(e.form), saved: null, error: '', checked: e.checked, deleting: false };
    this.insert(copy, at);
    this.trySave(copy.key);
  }

  setPaste(text: string): void {
    this.pasteText.set(text);
  }

  /**
   * Adds what the paste holds that fits, at the end in paste order, with the default time; each is
   * sent through the queue in that order. Refused and left-over questions stay in the box with
   * their warnings, and the sheet stays open to show them. When nothing is added the box keeps
   * exactly what was typed: only questions really added ever leave it.
   */
  addPasted(): void {
    const paste = readQuizPaste(this.pasteText(), this.placesLeft());
    this.pasteWarnings.set(paste.warnings);
    const n = paste.added.length;
    if (n === 0) {
      this.pasteStatus.set(paste.read === 0 ? NOT_NUMBERED : 'No question was added.');
      return;
    }
    this.pasteText.set(paste.kept);
    this.pasteStatus.set(n === 1 ? 'Added 1 question.' : `Added ${n} questions.`);
    const fresh: Entry[] = paste.added.map(form => ({ key: this.newKey(), id: null, form, saved: null, error: '', checked: true, deleting: false }));
    this.entries.update(list => [...list, ...fresh]);
    this.choose(fresh[0].key);
    fresh.forEach(e => this.trySave(e.key));
    this.fastOpen.set(paste.kept !== '');
  }

  /** Empties the paste box and what the last Add said about it. */
  clearPaste(): void {
    this.pasteText.set('');
    this.pasteWarnings.set([]);
    this.pasteStatus.set('');
  }

  closeFast(): void {
    this.fastOpen.set(false);
  }

  private insert(e: Entry, at: number): void {
    this.entries.update(list => [...list.slice(0, at), e, ...list.slice(at)]);
    this.choose(e.key);
  }

  private newKey(): string {
    return `new_${++this.seq}`;
  }

  askDelete(): void {
    this.deleteKey.set(this.chosenKey());
  }

  cancelDelete(): void {
    this.deleteKey.set(null);
  }

  /**
   * The dialog closes at once. A question the server never got goes with no call; a saved one shows
   * "Deleting…" and goes when its DELETE, in the queue, lands.
   */
  confirmDelete(): void {
    const key = this.deleteKey();
    this.deleteKey.set(null);
    const e = key ? this.entry(key) : undefined;
    if (!key || !e || e.deleting) return;
    if (e.id === null) {
      this.removeLocal(key);
      return;
    }
    this.clearTimer(key);
    this.setEntry(key, { deleting: true });
    this.notice('delete', '');
    this.queue.push({
      tag: `delete:${key}`,
      // Confirmed: sent even when the page is left before its turn.
      cleanup: true,
      run: () => {
        const cur = this.entry(key);
        if (!cur) return null;
        if (cur.id === null) {
          if (this.alive) this.removeLocal(key);
          return null;
        }
        const id = cur.id;
        const gone = (): void => {
          if (!this.alive) return;
          this.serverOrder = this.serverOrder.filter(x => x !== id);
          this.removeLocal(key);
        };
        return this.fisher.deleteQuestion(this.courseId(), this.quizId(), id).pipe(
          tap(() => gone()),
          catchError(err => {
            if (err instanceof HttpErrorResponse && err.status === 404) {
              gone();
            } else if (this.alive) {
              this.failures++;
              this.setEntry(key, { deleting: false });
              this.notice('delete', apiErrorMessage(err, 'Could not delete the question. It is still in the list.'));
              this.trySave(key);
            }
            return EMPTY;
          }),
        );
      },
    });
  }

  /** A question added on the server after the page dropped it. */
  private orphanStep(id: string): CallStep {
    const forget = (): void => {
      if (this.alive) this.serverOrder = this.serverOrder.filter(x => x !== id);
    };
    return {
      tag: `orphan:${id}`,
      cleanup: true,
      run: () => this.fisher.deleteQuestion(this.courseId(), this.quizId(), id).pipe(
        tap(() => forget()),
        catchError(err => {
          if (err instanceof HttpErrorResponse && err.status === 404) {
            forget();
          } else if (this.alive) {
            this.failures++;
            this.notice('orphan', apiErrorMessage(err, 'A deleted question is still in the quiz on the server. Reload the page to see it.'));
          }
          return EMPTY;
        }),
      ),
    };
  }

  /** Drops the question from the page and chooses the next one, else the one before. */
  private removeLocal(key: string): void {
    this.clearTimer(key);
    const list = this.entries();
    const at = list.findIndex(e => e.key === key);
    if (at < 0) return;
    const next = list[at + 1] ?? list[at - 1];
    this.entries.set(list.filter(e => e.key !== key));
    if (this.entries().length === 0) this.fastOpen.set(false);
    if (this.chosenKey() === key) this.chosenKey.set(next?.key ?? null);
    this.focusCard(next?.key ?? null);
  }

  // ── Order ──────────────────────────────────────────────────────────

  /** A drag or an arrow key: the page moves at once and the server follows. */
  move(from: number, to: number): void {
    const list = [...this.entries()];
    if (from === to || to < 0 || to >= list.length) return;
    const [e] = list.splice(from, 1);
    list.splice(to, 0, e);
    this.entries.set(list);
    this.syncOrder();
  }

  /** The saved ids in the page's order, then any the server has and the page dropped: every id once. */
  private orderToSend(): string[] {
    const known = new Set(this.serverOrder);
    const page = this.entries().map(e => e.id).filter((id): id is string => id !== null && known.has(id));
    const onPage = new Set(page);
    return [...page, ...this.serverOrder.filter(id => !onPage.has(id))];
  }

  /** Queues a reorder when the server's order differs from the page's. Unsaved questions keep their place on the page. */
  private syncOrder(): void {
    if (this.queue.has('reorder') || same(this.orderToSend(), this.serverOrder)) return;
    this.queue.push({
      tag: 'reorder',
      run: () => {
        const ids = this.orderToSend();
        if (same(ids, this.serverOrder)) return null;
        return this.fisher.reorderQuestions(this.courseId(), this.quizId(), ids).pipe(
          tap(quiz => {
            if (!this.alive) return;
            this.notice('order', '');
            this.serverOrder = quiz.questions.map(q => q.id);
            this.syncOrder();
          }),
          catchError(err => {
            if (!this.alive) return EMPTY;
            this.failures++;
            this.putBack();
            this.notice('order', apiErrorMessage(err, 'Could not save the new order. The old order is back.'));
            return EMPTY;
          }),
        );
      },
    });
  }

  /** Puts the saved questions back in the server's order, in the places saved questions hold. */
  private putBack(): void {
    const byId = new Map(this.entries().filter(e => e.id !== null).map(e => [e.id!, e]));
    const inOrder = this.serverOrder.map(id => byId.get(id)).filter((e): e is Entry => !!e);
    const known = new Set(inOrder);
    let k = 0;
    this.entries.update(list => list.map(e => (known.has(e) ? inOrder[k++] : e)));
  }

  // ── Notices ────────────────────────────────────────────────────────

  /** Shows `text` as the notice of its kind, in place of the last one; '' takes it away. */
  private notice(kind: NoticeKind, text: string): void {
    this.notices.update(list => {
      const others = list.filter(n => n.kind !== kind);
      return text ? [...others, { kind, text }] : others;
    });
    if (kind === 'copy' && !text) this.notCopied.set(0);
  }

  dismiss(kind: NoticeKind): void {
    this.notice(kind, '');
  }

  // ── Leaving ────────────────────────────────────────────────────────

  done(): void {
    this.router.navigate(this.listLink());
  }

  /**
   * The route's leave guard. Sends what can be sent and waits for the queue, at most LEAVE_WAIT_MS.
   * A call that fails meanwhile keeps the page, its failure in sight: pressing Done again leaves, or
   * asks. Otherwise, if anything is still not saved, still on its way, not copied or still in the
   * Fast Create box, it asks once.
   */
  async canLeave(): Promise<boolean> {
    if (this.screenState() !== 'loaded') return true;
    const failuresBefore = this.failures;
    this.flushAll();
    const settled = await this.settle();
    // The page went while it waited: nothing to ask, nothing to touch.
    if (!this.alive) return true;
    this.stuck.set(!settled);
    if (this.failures > failuresBefore) return false;
    if (settled && !this.leavesSomething()) return true;
    this.leaveAnswer?.(false);
    this.leaveAsk.set(true);
    return new Promise<boolean>(resolve => (this.leaveAnswer = resolve));
  }

  /** Something leaving would lose that the queue cannot send: an unsaved question or title, a failed copy, text in Fast Create. */
  private leavesSomething(): boolean {
    return this.unsaved() > 0 || this.notCopied() > 0 || this.pasteText().trim() !== '';
  }

  /** True once the queue is empty; false when LEAVE_WAIT_MS passes first. */
  private settle(): Promise<boolean> {
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.settleTimers.delete(timer);
        resolve(false);
      }, LEAVE_WAIT_MS);
      this.settleTimers.add(timer);
      this.queue.idle().then(() => {
        clearTimeout(timer);
        this.settleTimers.delete(timer);
        resolve(true);
      });
    });
  }

  /** The leave question's body: what is not saved, and whether saving is still going. */
  leaveText(): string {
    const q = this.unsavedQuestions();
    const c = this.notCopied();
    const parts: string[] = [];
    if (q > 0) parts.push(q === 1 ? '1 question is not saved.' : `${q} questions are not saved.`);
    if (this.titleState() !== 'saved') parts.push('The quiz title is not saved.');
    if (c > 0) parts.push(c === 1 ? '1 game question was not copied.' : `${c} game questions were not copied.`);
    if (this.pasteText().trim()) parts.push('Fast Create still holds text that was not added.');
    if (this.stuck()) parts.push('Saving has not finished, so leaving now may lose changes still on their way.');
    else parts.push('Leaving loses what is not saved.');
    return parts.join(' ');
  }

  answerLeave(leave: boolean): void {
    this.leaveAsk.set(false);
    const answer = this.leaveAnswer;
    this.leaveAnswer = null;
    answer?.(leave);
  }

  /** Closing or reloading the tab: send what can be sent, and ask the browser to warn while anything is not saved. */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.screenState() !== 'loaded') return;
    this.flushAll();
    if (this.leavesSomething() || this.queue.size() > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  // ── Focus ──────────────────────────────────────────────────────────

  /** In an empty quiz, Fast Create goes to the paste box in the centre. */
  private focusPaste(): void {
    const box = document.querySelector<HTMLElement>('.empty textarea');
    box?.scrollIntoView({ block: 'center' });
    box?.focus({ preventScroll: true });
  }

  private focusText(): void {
    afterNextRender(() => document.querySelector<HTMLElement>('#q-text')?.focus(), { injector: this.injector });
  }

  /** Focuses the card of `key`, or the first way to add when the quiz is empty. */
  private focusCard(key: string | null): void {
    afterNextRender(() => {
      const target = key
        ? document.querySelector<HTMLElement>(`[data-key="${key}"]`)
        : document.querySelector<HTMLElement>('.empty textarea');
      target?.focus();
    }, { injector: this.injector });
  }

  // ── The picker ─────────────────────────────────────────────────────

  openPicker(): void {
    this.pickerSession++;
    this.pickerOpen.set(true);
    this.picked.set([]);
    this.pickerError.set('');
    this.loadBank();
  }

  /** Reads the modules and the counts, then the first page of the open module (kept when `keep`, else the first module that has questions). */
  loadBank(keep = false): void {
    const token = ++this.bankToken;
    this.pageToken++;
    this.pickerState.set('loading');
    this.pickerLoadError.set('');
    forkJoin({
      modules: this.moduleService.listByCourse(this.courseId()),
      counts: this.raceService.questionCounts(this.courseId()),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ modules, counts }) => {
        if (token !== this.bankToken) return;
        this.modules.set(modules);
        this.bankCounts.set(counts);
        const current = this.bankModuleId();
        const withQuestions = modules.find(m => (counts.modules.find(c => c.moduleId === m.id)?.count ?? 0) > 0);
        this.bankModuleId.set(keep && modules.some(m => m.id === current) ? current : (withQuestions ?? modules[0])?.id ?? '');
        this.pickerState.set('loaded');
        this.loadBankPage();
      },
      error: err => {
        if (token !== this.bankToken) return;
        this.pickerLoadError.set(apiErrorMessage(err, 'Could not load the game questions. Check the connection and retry.'));
        this.pickerState.set('error');
      },
    });
  }

  pickBankModule(id: string): void {
    if (id === this.bankModuleId()) return;
    this.bankModuleId.set(id);
    this.loadBankPage();
  }

  /** Drops the rows shown and asks for the open module's first page. The ticks stay. */
  loadBankPage(): void {
    const token = ++this.pageToken;
    const moduleId = this.bankModuleId();
    this.bank.set([]);
    this.bankNextCursor.set(null);
    this.bankLoadingMore.set(false);
    if (!moduleId) {
      this.bankState.set('loaded');
      return;
    }
    this.bankState.set('loading');
    this.raceService.questionPage(this.courseId(), { limit: BANK_PAGE_SIZE, moduleId })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: page => {
          if (token !== this.pageToken) return;
          this.bank.set(page.items);
          this.bankNextCursor.set(page.nextCursor);
          this.bankState.set('loaded');
        },
        error: err => {
          if (token !== this.pageToken) return;
          this.pickerLoadError.set(apiErrorMessage(err, 'Could not load the game questions. Check the connection and retry.'));
          this.bankState.set('error');
        },
      });
  }

  loadMoreBank(): void {
    const cursor = this.bankNextCursor();
    if (!cursor || this.bankLoadingMore() || this.bankState() !== 'loaded') return;
    const token = this.pageToken;
    this.bankLoadingMore.set(true);
    this.pickerError.set('');
    this.raceService.questionPage(this.courseId(), { limit: BANK_PAGE_SIZE, cursor, moduleId: this.bankModuleId() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: page => {
          if (token !== this.pageToken) return;
          this.bank.update(rows => [...rows, ...page.items]);
          this.bankNextCursor.set(page.nextCursor);
          this.bankLoadingMore.set(false);
        },
        error: err => {
          if (token !== this.pageToken) return;
          this.bankLoadingMore.set(false);
          this.pickerError.set(apiErrorMessage(err, 'Could not load more questions. Check the connection and retry.'));
        },
      });
  }

  /** Always closes; a copy already sent still lands, or fails on the page, in the queue. */
  closePicker(): void {
    this.pickerOpen.set(false);
  }

  /** Why a bank question cannot be picked, or null: a quiz's choice question takes 2 to 4 options, and the server refuses the rest. */
  reasonOf(q: RaceQuestionResponse): string | null {
    const n = q.options.length;
    if (n >= MIN_CHOICE_OPTIONS && n <= MAX_CHOICE_OPTIONS) return null;
    return `Has ${n} ${n === 1 ? 'option' : 'options'}. A quiz question takes ${MIN_CHOICE_OPTIONS} to ${MAX_CHOICE_OPTIONS}.`;
  }

  /** A row cannot be ticked when the server would refuse it (`reasonOf`), or when every place left is taken. */
  tickLocked(q: RaceQuestionResponse): boolean {
    return this.copying() || this.reasonOf(q) !== null || (!this.picked().includes(q.id) && this.picked().length >= this.placesLeft());
  }

  toggle(q: RaceQuestionResponse): void {
    if (this.copying()) return;
    if (this.picked().includes(q.id)) this.picked.update(p => p.filter(id => id !== q.id));
    else if (!this.tickLocked(q)) this.picked.update(p => [...p, q.id]);
  }

  /** One POST with the ticked ids, in the queue; all or none. The copies land last on the page. */
  copyPicked(): void {
    const ids = this.picked();
    if (ids.length === 0 || this.copying()) return;
    const session = this.pickerSession;
    const sameSheet = (): boolean => this.pickerOpen() && this.pickerSession === session;
    this.copying.set(true);
    this.pickerError.set('');
    this.notice('copy', '');
    this.queue.push({
      tag: 'copy',
      run: () => this.fisher.copyQuestions(this.courseId(), this.quizId(), ids).pipe(
        tap(created => {
          if (!this.alive) return;
          this.copying.set(false);
          this.serverOrder = [...this.serverOrder, ...created.map(q => q.id)];
          const first = created[0]?.id;
          this.entries.update(list => [...list, ...created.map(q => {
            const form = formOf(q);
            return { key: q.id, id: q.id, form, saved: JSON.stringify(draftOf(form)), error: '', checked: true, deleting: false };
          })]);
          // A sheet opened again since has its own ticks: it stays.
          if (sameSheet()) {
            this.picked.set([]);
            this.pickerOpen.set(false);
          }
          if (first) this.choose(first);
          this.syncOrder();
        }),
        catchError(err => {
          if (!this.alive) return EMPTY;
          this.failures++;
          this.copying.set(false);
          const why = apiErrorMessage(err, 'Could not copy the questions. Check the connection and retry.');
          if (!sameSheet()) {
            // The sheet it was sent from is closed: the page says so until dismissed or copied again.
            const n = ids.length;
            this.notCopied.set(n);
            this.notice('copy', `${why} ${n === 1 ? '1 question was' : `${n} questions were`} not copied.`);
          } else {
            if (err instanceof HttpErrorResponse && err.status === 404) {
              // A ticked question is gone from the bank: read the counts and the open module again and start the ticks over.
              this.pickerError.set(`${why} Your ticks were cleared. Pick again.`);
              this.picked.set([]);
              this.loadBank(true);
            } else {
              this.pickerError.set(why);
            }
          }
          return EMPTY;
        }),
      ),
    });
  }

  shortName(text: string): string {
    return shortText(text);
  }

  /** The kind's name for the delete dialog and the cards. */
  kindName(kind: FisherQuestionKind): string {
    return kind === 'choice' ? 'Choice' : 'Fill in the blank';
  }

  deleteText(): string {
    const key = this.deleteKey();
    const e = key ? this.entry(key) : undefined;
    return e ? shortText(e.form.text, 120) || 'This question has no text yet.' : '';
  }
}
