import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { ModuleService } from '../../../services';
import { CreateOutlineResponse } from '../../../shared/models';
import { ButtonComponent, SideSheetComponent, TextareaComponent, ToastService } from '../../../shared/components';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CurrentModule, outlineCount, parseOutline, previewOutline } from '../../../shared/utils/course-outline';
import { outlinePlaceholder, outlinePrompt } from '../../../shared/utils/fast-create-prompts';

/** Lines not read that are written out; the rest is a number. */
const UNREAD_SHOWN = 10;

/**
 * Fast Create for a course: the AI prompt to copy, the paste box, what the paste would add, and Add.
 * The text stays while the panel is closed. After a save the panel is busy until the tab, which loads
 * the list again, closes it: nothing on the page can change in between.
 */
@Component({
  selector: 'app-outline-fast-create',
  imports: [ButtonComponent, SideSheetComponent, TextareaComponent],
  templateUrl: './outline-fast-create.component.html',
  styleUrl: './outline-fast-create.component.scss',
})
export class OutlineFastCreateComponent {
  private readonly moduleService = inject(ModuleService);
  private readonly toast = inject(ToastService);

  open = input(false);
  courseId = input.required<string>();
  /** The modules on the page, in its order. */
  current = input<CurrentModule[]>([]);

  closed = output<void>();
  added = output<CreateOutlineResponse>();

  readonly placeholder = outlinePlaceholder();
  text = signal('');
  busy = signal(false);
  error = signal('');
  private saved = false;
  /** Raised when the panel moves on: the answer to an older request then changes nothing here. */
  private turn = 0;

  private parsed = computed(() => parseOutline(this.text()));
  preview = computed(() => previewOutline(this.parsed().modules, this.current()));
  unread = computed(() => this.parsed().unread.slice(0, UNREAD_SHOWN));
  unreadMore = computed(() => this.parsed().unread.length - this.unread().length);
  private count = computed(() => outlineCount(this.preview().addedModules, this.preview().addedLessons));
  canAdd = computed(() => !!this.count() && !this.preview().blocked);
  addLabel = computed(() => (this.canAdd() ? `Add ${this.count()}` : 'Add'));
  /** The one line read aloud while the teacher types. */
  summary = computed(() => {
    if (!this.text().trim()) return '';
    if (this.preview().blocked) return this.preview().blocked;
    if (this.preview().modules.length === 0) return 'No module found. Start each module with a number, like "1. Present tenses".';
    return this.count() ? `Will add ${this.count()}.` : 'Nothing new to add: the course already has all of this.';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.turn++);
    // Another course: its paste box starts empty.
    effect(() => {
      this.courseId();
      untracked(() => this.reset());
    });
    effect(() => {
      if (!this.open() && this.saved) untracked(() => this.reset());
    });
  }

  type(text: string): void {
    this.text.set(text);
    this.error.set('');
  }

  close(): void {
    if (!this.busy()) this.closed.emit();
  }

  add(): void {
    if (!this.canAdd() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const turn = this.turn;
    this.moduleService.createOutline(this.courseId(), { modules: this.preview().request }).subscribe({
      next: result => {
        if (turn !== this.turn) return;
        this.saved = true;
        this.added.emit(result);
      },
      error: err => {
        if (turn !== this.turn) return;
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Could not add the outline. Please try again.'));
      },
    });
  }

  copyAiPrompt(): void {
    const write = navigator.clipboard?.writeText(outlinePrompt()) ?? Promise.reject();
    write.then(
      () => this.toast.success('Prompt copied. Paste it into your AI chat.'),
      () => this.toast.error('Could not copy. Your browser blocked clipboard access.'),
    );
  }

  private reset(): void {
    this.turn++;
    this.saved = false;
    this.busy.set(false);
    this.text.set('');
    this.error.set('');
  }
}
