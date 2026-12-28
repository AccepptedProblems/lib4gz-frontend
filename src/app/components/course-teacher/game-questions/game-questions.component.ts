import { Component, DestroyRef, Injector, OnInit, afterNextRender, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { ModuleService, RaceService } from '../../../services';
import {
  ExerciseType, GameQuestionCounts, ModuleResponse, NewGameQuestion, RaceQuestionItem, RaceQuestionResponse,
} from '../../../shared/models';
import {
  ButtonComponent, DialogComponent, IconButtonComponent, SelectComponent, SideSheetComponent, SkeletonComponent, SmallInputComponent,
  TextareaComponent, ToastService,
} from '../../../shared/components';
import { MIN_OPTIONS, WARN_TOO_FEW_OPTIONS, parseFastCreate } from '../../../shared/utils/fast-create';
import { gameQuestionsPrompt } from '../../../shared/utils/fast-create-prompts';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type ScreenState = 'loading' | 'loaded' | 'error';
type ListState = 'loading' | 'loaded' | 'error';

/** Questions a page asks for, and each Load more. */
const PAGE_SIZE = 20;

/**
 * A question has two to four options, here and on the server. The shared parser allows six.
 * Must match the length of `C.ui.cards.fill` in games/lightning-kart/engine/constants.ts,
 * which this screen must not import: that would pull the game into the teacher bundle.
 */
const MAX_OPTIONS = 4;

/** The most questions one Add sends; the server refuses more. */
const MAX_PER_ADD = 100;

/** Copies of the server's `MAX_TEXT_LENGTH` and `MAX_OPTION_LENGTH` in the backend's `race/service/RaceService.kt`, counted after trimming. */
const MAX_TEXT_LENGTH = 1000;
const MAX_OPTION_LENGTH = 200;

/** A fault the server refuses in the question's text or options, or null. Options are trimmed before they are compared. */
function textFault(content: string, options: string[]): 'long' | 'longOption' | 'twice' | null {
  const trimmed = options.map(o => o.trim());
  if (content.trim().length > MAX_TEXT_LENGTH) return 'long';
  if (trimmed.some(o => o.length > MAX_OPTION_LENGTH)) return 'longOption';
  if (new Set(trimmed).size < trimmed.length) return 'twice';
  return null;
}

const LETTERS = 'abcdef';

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 question ${one}` : `${n} questions ${many}`;
}

function toItem(q: RaceQuestionResponse): RaceQuestionItem {
  // A teacher of the course always gets the key; the null is a student's.
  return { id: q.id, moduleId: q.moduleId, content: q.content, options: q.options, correctIndex: q.correctIndex ?? 0 };
}

/** A refused question put back as the paste box reads it, the right option marked with `*`. */
function asPaste(n: number, content: string, options: { text: string; isCorrect: boolean }[]): string {
  const lines = options.map((o, i) => `${o.isCorrect ? '*' : ''}${LETTERS[i]}) ${o.text}`);
  return [`${n}. ${content}`, ...lines].join('\n');
}

/**
 * The course's game questions, one bank for every game, shown one module at a time, 20 rows
 * and then Load more. The page holds the rows it has loaded, in the server's order, and the
 * server's counts for the labels. It changes them only after the server has answered:
 * an Add, a change in the drawer and a delete are each one call. Nothing waits unsaved.
 */
@Component({
  selector: 'app-game-questions',
  imports: [
    ButtonComponent, DialogComponent, IconButtonComponent, RouterLink, SelectComponent, SideSheetComponent, SkeletonComponent,
    SmallInputComponent, TextareaComponent,
  ],
  templateUrl: './game-questions.component.html',
  styleUrl: './game-questions.component.scss',
})
export class GameQuestionsComponent implements OnInit {
  readonly maxOptions = MAX_OPTIONS;
  readonly minOptions = MIN_OPTIONS;
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly moduleService = inject(ModuleService);
  private readonly raceService = inject(RaceService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  courseId = signal('');
  screenState = signal<ScreenState>('loading');
  errorMessage = signal('');

  modules = signal<ModuleResponse[]>([]);
  /** How many questions the course and each module hold, as the server last counted. A module with none may be absent. */
  counts = signal<GameQuestionCounts>({ total: 0, modules: [] });
  /** The module the picker shows; it scopes the list and the paste. */
  moduleId = signal('');
  /** The picked module's loaded questions, in the server's order. */
  rows = signal<RaceQuestionItem[]>([]);
  /** Where the next page starts, or null when every page of the module is loaded. */
  nextCursor = signal<string | null>(null);
  /** The picked module's first page: loading, loaded or failed. */
  listState = signal<ListState>('loading');
  listError = signal('');
  /** A Load more call is out. */
  loadingMore = signal(false);
  /** One entry per module for the picker, with how many questions it holds. */
  choices = computed(() => this.modules().map(m => ({
    id: m.id, label: `${m.title} · ${this.counts().modules.find(c => c.moduleId === m.id)?.count ?? 0}`,
  })));
  /** Counts a page call begun for a module that is no longer picked: its answer is dropped. */
  private listToken = 0;
  private countsToken = 0;
  moduleTitle = computed(() => this.titleOf(this.moduleId()));

  bulkText = signal('');
  /** Why the last Add left questions out, one line each. */
  addWarnings = signal<string[]>([]);

  /** What the last change did, read out by a screen reader. */
  status = signal('');
  private statusCount = 0;
  /**
   * The status as the page draws it. A second identical status would leave the live region's
   * text unchanged and go unannounced, so every other one ends in a no-break space.
   */
  statusShown = computed(() => this.status() + (this.status() && this.statusTick() % 2 ? '\u00A0' : ''));
  private statusTick = signal(0);
  /** What a failed call said; cleared by the next action. */
  actionError = signal('');
  /** A call is out: the buttons that send one wait. */
  busy = signal(false);

  /** The question open in the drawer, by id, or null. `draft` is its working copy. */
  editId = signal<string | null>(null);
  draft = signal<RaceQuestionItem | null>(null);
  draftError = signal('');

  /** The question the delete dialog asks about, or null. */
  deleteTarget = signal<RaceQuestionItem | null>(null);

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id && id !== this.courseId()) {
        this.courseId.set(id);
        this.load(id);
      }
    });
  }

  private load(courseId: string): void {
    this.screenState.set('loading');
    this.errorMessage.set('');
    forkJoin({
      modules: this.moduleService.listByCourse(courseId),
      counts: this.raceService.questionCounts(courseId),
    }).subscribe({
      next: ({ modules, counts }) => {
        this.modules.set(modules);
        this.counts.set(counts);
        const wanted = this.route.snapshot?.queryParamMap.get('module') ?? '';
        const keep = modules.some(m => m.id === this.moduleId()) ? this.moduleId() : '';
        this.moduleId.set(keep || (modules.some(m => m.id === wanted) ? wanted : modules[0]?.id ?? ''));
        this.screenState.set('loaded');
        this.loadFirstPage();
      },
      error: err => {
        this.errorMessage.set(apiErrorMessage(err, 'Failed to load game questions. Please try again.'));
        this.screenState.set('error');
      },
    });
  }

  /** Drops the loaded rows and asks for the picked module's first page. Any call still out for another module is ignored when it lands. */
  loadFirstPage(): void {
    const token = ++this.listToken;
    const moduleId = this.moduleId();
    this.rows.set([]);
    this.nextCursor.set(null);
    this.loadingMore.set(false);
    this.listError.set('');
    if (!moduleId) {
      this.listState.set('loaded');
      return;
    }
    this.listState.set('loading');
    this.raceService.questionPage(this.courseId(), { limit: PAGE_SIZE, moduleId }).subscribe({
      next: page => {
        if (token !== this.listToken) return;
        this.rows.set(page.items.map(toItem));
        this.nextCursor.set(page.nextCursor);
        this.listState.set('loaded');
      },
      error: err => {
        if (token !== this.listToken) return;
        this.listError.set(apiErrorMessage(err, 'Failed to load the questions. Please try again.'));
        this.listState.set('error');
      },
    });
  }

  /** Appends the next page of the picked module. */
  loadMore(): void {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore() || this.busy() || this.listState() !== 'loaded') return;
    const token = this.listToken;
    this.loadingMore.set(true);
    this.actionError.set('');
    this.raceService.questionPage(this.courseId(), { limit: PAGE_SIZE, cursor, moduleId: this.moduleId() }).subscribe({
      next: page => {
        if (token !== this.listToken) return;
        this.rows.update(rows => [...rows, ...page.items.map(toItem)]);
        this.nextCursor.set(page.nextCursor);
        this.loadingMore.set(false);
      },
      error: err => {
        if (token !== this.listToken) return;
        this.loadingMore.set(false);
        this.actionError.set(apiErrorMessage(err, 'Could not load more questions. Please try again.'));
      },
    });
  }

  /** Reads the counts again after an add or a delete. A failed read leaves the labels as they were. */
  private refreshCounts(): void {
    const token = ++this.countsToken;
    this.raceService.questionCounts(this.courseId()).subscribe({
      next: counts => {
        if (token === this.countsToken) this.counts.set(counts);
      },
      error: () => undefined,
    });
  }

  retry(): void {
    this.load(this.courseId());
  }

  titleOf(moduleId: string): string {
    return this.modules().find(m => m.id === moduleId)?.title ?? '';
  }

  pickModule(moduleId: string): void {
    if (moduleId === this.moduleId()) return;
    this.moduleId.set(moduleId);
    this.clearMessages();
    this.loadFirstPage();
  }

  private clearMessages(): void {
    this.status.set('');
    this.actionError.set('');
  }

  private say(text: string): void {
    this.status.set(text);
    this.statusTick.set(++this.statusCount);
  }

  /** Puts focus on `id`'s row once the list has been drawn without the row that went, or on the picker when none is left. */
  private focusAfterRemoval(id: string): void {
    const rows = this.rows();
    const at = rows.findIndex(r => r.id === id);
    const next = rows[at + 1] ?? rows[at - 1];
    afterNextRender(() => {
      const target = next ? document.querySelector<HTMLElement>(`[data-id="${next.id}"]`) : document.getElementById('module-picker');
      target?.focus();
    }, { injector: this.injector });
  }

  /** The start of a question for a button's name. */
  shortName(content: string): string {
    const one = content.replace(/\s+/g, ' ').trim();
    return one.length > 40 ? `${one.slice(0, 40)}…` : one;
  }

  // ── Add ────────────────────────────────────────────────────────────

  /**
   * Parses the paste, cuts each question to its first four options, and sends the good ones in
   * one call. A mark on a cut option counts as no mark. Questions refused here stay in the box,
   * renumbered, with a line each for why. The counts are read again. The rows the server answers
   * with join the list only when every page of the module is loaded; otherwise they appear when
   * their page loads.
   */
  addQuestions(): void {
    const moduleId = this.moduleId();
    if (!moduleId || this.busy() || this.loadingMore() || this.listState() === 'loading') return;
    const parsed = parseFastCreate(ExerciseType.MULTIPLE_CHOICE, this.bulkText());
    this.clearMessages();
    this.addWarnings.set([]);
    if (parsed.length === 0) {
      this.say('No question was added. Number each question: 1. text, then a) b) c) options with * on the right one.');
      return;
    }

    const good: NewGameQuestion[] = [];
    const kept: string[] = [];
    let noText = 0, noCorrect = 0, lateMark = 0, tooFew = 0, blank = 0, longText = 0, longOption = 0, twice = 0, trimmed = 0, over = 0;
    for (const q of parsed) {
      const pasted: { text: string; isCorrect: boolean }[] = q.meta['options'];
      const options = pasted.slice(0, MAX_OPTIONS);
      const correctIndex = options.findIndex(o => o.isCorrect);
      const tooFewHere = q.warnings.includes(WARN_TOO_FEW_OPTIONS);
      const refuse = (): void => {
        const shown = tooFewHere ? pasted.filter(o => o.text.trim()) : pasted;
        kept.push(asPaste(kept.length + 1, q.content, shown));
      };
      if (!q.content.trim()) { noText++; refuse(); continue; }
      if (correctIndex < 0) {
        if (pasted.slice(MAX_OPTIONS).some(o => o.isCorrect)) lateMark++; else noCorrect++;
        refuse();
        continue;
      }
      if (tooFewHere) { tooFew++; refuse(); continue; }
      if (options.some(o => !o.text.trim())) { blank++; refuse(); continue; }
      const fault = textFault(q.content, options.map(o => o.text));
      if (fault) {
        if (fault === 'long') longText++; else if (fault === 'longOption') longOption++; else twice++;
        refuse();
        continue;
      }
      if (good.length >= MAX_PER_ADD) { over++; refuse(); continue; }
      if (pasted.length > MAX_OPTIONS) trimmed++;
      good.push({ content: q.content, options: options.map(o => o.text), correctIndex });
    }

    const warnings: string[] = [];
    if (noText > 0) warnings.push(`${plural(noText, 'has', 'have')} no question text and ${noText === 1 ? 'was' : 'were'} not added.`);
    if (noCorrect > 0) warnings.push(`${plural(noCorrect, 'has', 'have')} no correct answer marked, so ${noCorrect === 1 ? 'it was' : 'they were'} not added.`);
    if (lateMark > 0) warnings.push(`${plural(lateMark, 'marks', 'mark')} an option after the fourth as correct. Move the correct answer into the first ${MAX_OPTIONS}.`);
    if (tooFew > 0) warnings.push(`${plural(tooFew, 'has', 'have')} fewer than ${MIN_OPTIONS} options and ${tooFew === 1 ? 'was' : 'were'} not added.`);
    if (blank > 0) warnings.push(`${plural(blank, 'has', 'have')} an empty option and ${blank === 1 ? 'was' : 'were'} not added.`);
    if (longText > 0) warnings.push(`${plural(longText, 'is', 'are')} longer than ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters and ${longText === 1 ? 'was' : 'were'} not added.`);
    if (longOption > 0) warnings.push(`${plural(longOption, 'has', 'have')} an option longer than ${MAX_OPTION_LENGTH} characters and ${longOption === 1 ? 'was' : 'were'} not added.`);
    if (twice > 0) warnings.push(`${plural(twice, 'has', 'have')} the same option twice and ${twice === 1 ? 'was' : 'were'} not added.`);
    if (trimmed > 0) warnings.push(`${plural(trimmed, 'had', 'had')} more than ${MAX_OPTIONS} options; only the first ${MAX_OPTIONS} are kept.`);
    if (over > 0) warnings.push(`One Add takes ${MAX_PER_ADD} questions. ${plural(over, 'is', 'are')} still in the box: press Add again.`);

    if (good.length === 0) {
      this.addWarnings.set(warnings);
      this.bulkText.set(kept.join('\n\n'));
      this.say('No question was added.');
      return;
    }

    const title = this.titleOf(moduleId);
    this.busy.set(true);
    this.raceService.addQuestions(this.courseId(), { moduleId, questions: good }).subscribe({
      next: created => {
        this.busy.set(false);
        this.refreshCounts();
        if (this.listState() === 'loaded' && this.nextCursor() === null) {
          this.rows.update(rows => [...rows, ...created.map(toItem)]);
        }
        this.addWarnings.set(warnings);
        this.bulkText.set(kept.join('\n\n'));
        this.say(`Added ${created.length === 1 ? '1 question' : `${created.length} questions`} to ${title}.`);
      },
      error: err => {
        this.busy.set(false);
        this.actionError.set(apiErrorMessage(err, 'Could not add the questions. Please try again.'));
      },
    });
  }

  copyAiPrompt(): void {
    const write = navigator.clipboard?.writeText(gameQuestionsPrompt()) ?? Promise.reject();
    write.then(
      () => this.toast.success('Prompt copied. Paste it into your AI chat.'),
      () => this.toast.error('Could not copy. Your browser blocked clipboard access.'),
    );
  }

  // ── The drawer ─────────────────────────────────────────────────────

  /** Opens the drawer on a copy of the question; nothing reaches the server until Done. */
  openEditor(row: RaceQuestionItem): void {
    if (this.busy()) return;
    this.editId.set(row.id);
    this.draft.set({ ...row, options: [...row.options] });
    this.draftError.set('');
  }

  /** Does nothing while the drawer's own call is out: its answer belongs to this question. */
  closeEditor(): void {
    if (this.busy()) return;
    this.editId.set(null);
    this.draft.set(null);
  }

  /** Checks the copy, sends one change, and on success puts the answer in the bank and closes. */
  applyEditor(): void {
    const d = this.draft();
    const id = this.editId();
    if (!d || !id || this.busy()) return;
    if (!d.content.trim()) { this.draftError.set('The question text is empty.'); return; }
    if (d.options.some(o => !o.trim())) { this.draftError.set('Every option needs some text. Fill it in or remove it.'); return; }
    const fault = textFault(d.content, d.options);
    if (fault === 'long') { this.draftError.set(`The question is longer than ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters. Shorten it.`); return; }
    if (fault === 'longOption') { this.draftError.set(`An option is longer than ${MAX_OPTION_LENGTH} characters. Shorten it.`); return; }
    if (fault === 'twice') { this.draftError.set('Two options are the same. Change or remove one.'); return; }
    if (d.options.length > MAX_OPTIONS) { this.draftError.set(`A question has at most ${MAX_OPTIONS} options. Remove ${d.options.length - MAX_OPTIONS === 1 ? 'one' : `${d.options.length - MAX_OPTIONS}`}.`); return; }
    const moved = d.moduleId !== this.rows().find(q => q.id === id)?.moduleId;
    this.draftError.set('');
    this.busy.set(true);
    this.raceService.updateQuestion(this.courseId(), id, {
      moduleId: d.moduleId, content: d.content.trim(), options: d.options.map(o => o.trim()), correctIndex: d.correctIndex,
    }).subscribe({
      next: saved => {
        this.busy.set(false);
        if (moved) this.focusAfterRemoval(id);
        this.rows.update(rows => (moved ? rows.filter(q => q.id !== id) : rows.map(q => (q.id === id ? toItem(saved) : q))));
        if (moved) this.refreshCounts();
        if (this.editId() === id) this.closeEditor();
        this.clearMessages();
        this.say(moved ? `Moved to ${this.titleOf(d.moduleId)}.` : 'Question saved.');
      },
      error: err => {
        this.busy.set(false);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.focusAfterRemoval(id);
          this.rows.update(rows => rows.filter(q => q.id !== id));
          this.refreshCounts();
          if (this.editId() === id) this.closeEditor();
          this.clearMessages();
          this.say('That question was already deleted.');
          return;
        }
        if (this.editId() === id) this.draftError.set(apiErrorMessage(err, 'Could not save the question. Please try again.'));
      },
    });
  }

  setDraftModule(moduleId: string): void {
    this.patchDraft(d => ({ ...d, moduleId }));
  }

  setDraftContent(content: string): void {
    this.patchDraft(d => ({ ...d, content }));
  }

  setDraftOption(optionIndex: number, text: string): void {
    this.patchDraft(d => ({ ...d, options: d.options.map((o, i) => (i === optionIndex ? text : o)) }));
  }

  setDraftCorrect(correctIndex: number): void {
    this.patchDraft(d => ({ ...d, correctIndex }));
  }

  addDraftOption(): void {
    this.patchDraft(d => (d.options.length >= MAX_OPTIONS ? d : { ...d, options: [...d.options, ''] }));
  }

  /** Keeps the correct mark on the same option, or on the first one if that option is removed. */
  removeDraftOption(optionIndex: number): void {
    this.patchDraft(d => {
      if (d.options.length <= MIN_OPTIONS) return d;
      const options = d.options.filter((_, i) => i !== optionIndex);
      const correctIndex = d.correctIndex === optionIndex ? 0 : d.correctIndex > optionIndex ? d.correctIndex - 1 : d.correctIndex;
      return { ...d, options, correctIndex };
    });
  }

  private patchDraft(patch: (d: RaceQuestionItem) => RaceQuestionItem): void {
    this.draft.update(d => (d ? patch(d) : d));
  }

  // ── Delete ─────────────────────────────────────────────────────────

  askDelete(row: RaceQuestionItem): void {
    this.deleteTarget.set(row);
  }

  cancelDelete(): void {
    if (!this.busy()) this.deleteTarget.set(null);
  }

  /** One DELETE. The row goes on a 204 or a 404 (already gone); any other failure leaves it and says so. */
  confirmDelete(): void {
    const row = this.deleteTarget();
    if (!row || this.busy()) return;
    const id = row.id;
    this.busy.set(true);
    this.clearMessages();
    this.raceService.deleteQuestion(this.courseId(), id).subscribe({
      next: () => this.deleted(id),
      error: err => {
        this.busy.set(false);
        this.deleteTarget.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.deleted(id);
          return;
        }
        this.actionError.set(apiErrorMessage(err, 'Could not delete the question. It is still in the list.'));
      },
    });
  }

  private deleted(id: string): void {
    this.busy.set(false);
    this.deleteTarget.set(null);
    this.focusAfterRemoval(id);
    this.rows.update(rows => rows.filter(q => q.id !== id));
    this.refreshCounts();
    this.say('Question deleted.');
  }
}
