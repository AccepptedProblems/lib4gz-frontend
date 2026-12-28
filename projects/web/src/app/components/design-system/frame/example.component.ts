import { Component, input } from '@angular/core';

@Component({
  selector: 'app-ds-example',
  template: `
    <h3 class="text-title-medium">{{ heading() }}</h3>
    @if (note()) {
      <p class="note text-body-medium">{{ note() }}</p>
    }
    <div class="stage" [class.stage--column]="column()" [class.stage--page]="onPage()"><ng-content /></div>
  `,
  styles: `
    :host { display: block; margin-bottom: var(--spacing-xl) }
    h3 { margin-bottom: var(--spacing-xs) }
    .note { max-width: 640px; margin-bottom: 0; color: var(--text-secondary-color) }
    .stage {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--spacing-md);
      margin-top: var(--spacing-sm);
      padding: var(--spacing-lg);
      border: 1px solid var(--neutral-color-3);
      border-radius: var(--radius-lg);
      background: var(--neutral-color-0);
    }
    .stage--column { flex-direction: column; flex-wrap: nowrap; align-items: stretch }
    .stage--page { background: var(--surface-page) }
  `,
})
export class ExampleComponent {
  heading = input.required<string>();
  note = input('');
  column = input(false);
  onPage = input(false);
}
