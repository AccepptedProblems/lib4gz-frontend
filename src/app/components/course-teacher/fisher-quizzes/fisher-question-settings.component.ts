import { Component, input, output } from '@angular/core';
import { FisherQuestionKind } from '../../../shared/models';
import { ButtonComponent, SmallInputComponent } from '../../../shared/components';
import { FormFault, QuestionForm } from './fisher-question-form';
import { MAX_SECONDS, MIN_SECONDS } from './fisher-quiz-limits';

/** The chosen question's settings: its kind, its time, Duplicate and Delete. */
@Component({
  selector: 'app-fisher-question-settings',
  imports: [ButtonComponent, SmallInputComponent],
  templateUrl: './fisher-question-settings.component.html',
  styleUrl: './fisher-question-settings.component.scss',
})
export class FisherQuestionSettingsComponent {
  readonly picks = [10, 20, 30, 60];
  readonly minSeconds = MIN_SECONDS;
  readonly maxSeconds = MAX_SECONDS;
  form = input.required<QuestionForm>();
  /** The fault to show beside its field, or null. */
  fault = input<FormFault | null>(null);
  atLimit = input(false);

  patch = output<Partial<QuestionForm>>();
  duplicate = output<void>();
  remove = output<void>();

  setKind(kind: FisherQuestionKind): void {
    if (kind !== this.form().kind) this.patch.emit({ kind });
  }

  setSeconds(value: string): void {
    this.patch.emit({ seconds: value });
  }

  secondsFault(): string {
    const f = this.fault();
    return f && f.field === 'seconds' ? f.message : '';
  }
}
