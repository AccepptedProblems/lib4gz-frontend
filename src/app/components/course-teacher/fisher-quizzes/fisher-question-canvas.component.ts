import { Component, input, output } from '@angular/core';
import { FormField, FormFault, QuestionForm } from './fisher-question-form';
import { MAX_ACCEPTED, MAX_CHOICE_OPTIONS, MIN_CHOICE_OPTIONS } from './fisher-quiz-limits';
import { ButtonComponent, IconButtonComponent, SmallInputComponent } from '../../../shared/components';

/**
 * The chosen question, typed in place: its text large, then two to four answer boxes, two by two, with the
 * right one marked, a remove on each while there are more than two and "Add answer" while there are fewer than four, or a fill question's accepted answers. Every keystroke goes up as a patch.
 */
@Component({
  selector: 'app-fisher-question-canvas',
  imports: [ButtonComponent, IconButtonComponent, SmallInputComponent],
  templateUrl: './fisher-question-canvas.component.html',
  styleUrl: './fisher-question-canvas.component.scss',
})
export class FisherQuestionCanvasComponent {
  readonly maxAccepted = MAX_ACCEPTED;
  readonly minOptions = MIN_CHOICE_OPTIONS;
  readonly maxOptions = MAX_CHOICE_OPTIONS;
  form = input.required<QuestionForm>();
  number = input(1);
  /** The fault to show beside its field, or null. */
  fault = input<FormFault | null>(null);
  /** The server's sentence for a failed save; '' when none. */
  error = input('');

  patch = output<Partial<QuestionForm>>();
  retry = output<void>();

  faultOf(field: FormField): string {
    const f = this.fault();
    return f && f.field === field ? f.message : '';
  }

  setText(value: string): void {
    this.patch.emit({ text: value });
  }

  setOption(i: number, value: string): void {
    this.patch.emit({ options: this.form().options.map((o, k) => (k === i ? value : o)) });
  }

  markRight(i: number): void {
    this.patch.emit({ correctIndex: i });
  }

  addOption(): void {
    const options = this.form().options;
    if (options.length < MAX_CHOICE_OPTIONS) this.patch.emit({ options: [...options, ''] });
  }

  /** Takes answer `i` away; the mark stays on its answer, and none is marked when that answer goes. */
  removeOption(i: number): void {
    const { options, correctIndex: c } = this.form();
    if (options.length <= MIN_CHOICE_OPTIONS) return;
    const correctIndex = c === null || c === i ? null : c > i ? c - 1 : c;
    this.patch.emit({ options: options.filter((_, k) => k !== i), correctIndex });
  }

  setAccepted(i: number, value: string): void {
    this.patch.emit({ accepted: this.form().accepted.map((a, k) => (k === i ? value : a)) });
  }

  addAccepted(): void {
    const accepted = this.form().accepted;
    if (accepted.length < MAX_ACCEPTED) this.patch.emit({ accepted: [...accepted, ''] });
  }

  removeAccepted(i: number): void {
    const accepted = this.form().accepted;
    if (accepted.length > 1) this.patch.emit({ accepted: accepted.filter((_, k) => k !== i) });
  }
}
