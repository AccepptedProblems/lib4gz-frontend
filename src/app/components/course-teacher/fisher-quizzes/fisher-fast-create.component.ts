import { Component, ElementRef, computed, inject, input, output } from '@angular/core';
import { ButtonComponent, TextareaComponent, ToastService } from '../../../shared/components';
import { fisherQuizPlaceholder, fisherQuizPrompt } from '../../../shared/utils/fast-create-prompts';
import { readQuizPaste } from './fisher-quiz-paste';

/**
 * Fast Create for a quiz: the paste box, the AI prompt to copy, a hint, an Add that says how many it
 * will add, a Clear while the box holds text, and the warnings of the last Add. The editor owns the
 * text and does the adding and the clearing.
 */
@Component({
  selector: 'app-fisher-fast-create',
  imports: [ButtonComponent, TextareaComponent],
  templateUrl: './fisher-fast-create.component.html',
  styleUrl: './fisher-fast-create.component.scss',
})
export class FisherFastCreateComponent {
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly placeholder = fisherQuizPlaceholder();
  text = input('');
  warnings = input<string[]>([]);
  /** What the last Add did, for the live region. */
  status = input('');
  placesLeft = input(0);
  minRows = input(8);

  textChange = output<string>();
  add = output<void>();
  clear = output<void>();

  /** How many questions an Add would add now. */
  toAdd = computed(() => readQuizPaste(this.text(), this.placesLeft()).added.length);
  addLabel = computed(() => {
    const n = this.toAdd();
    return n === 0 ? 'Add' : n === 1 ? 'Add 1 question' : `Add ${n} questions`;
  });

  /** Clear goes with the text it clears, so focus moves to the empty box. */
  clearBox(): void {
    this.clear.emit();
    this.host.nativeElement.querySelector('textarea')?.focus();
  }

  copyAiPrompt(): void {
    const write = navigator.clipboard?.writeText(fisherQuizPrompt()) ?? Promise.reject();
    write.then(
      () => this.toast.success('Prompt copied. Paste it into your AI chat.'),
      () => this.toast.error('Could not copy. Your browser blocked clipboard access.'),
    );
  }
}
