import { Component, signal } from '@angular/core';
import { ChipComponent, ChipVariant } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [ChipComponent, ExampleComponent],
  template: `
    <app-ds-example heading="A filter" note="One chip is chosen at a time. Its color matches the status it filters by.">
      <div class="row" role="listbox" aria-label="Filter by status">
        @for (chip of chips; track chip.value) {
          <lib-chip [label]="chip.label" [value]="chip.value" [variant]="chip.variant" [count]="chip.count" [selected]="chosen() === chip.value"
            (chipClick)="chosen.set($event)" data-measure="Chip" data-part="button" />
        }
      </div>
    </app-ds-example>
    <app-ds-example heading="Every variant, chosen">
      <div class="row" role="listbox" aria-label="Chip variants" aria-multiselectable="true">
        @for (variant of variants; track variant) {
          <lib-chip [label]="variant" [value]="variant" [variant]="variant" [count]="3" [selected]="true" />
        }
      </div>
    </app-ds-example>
  `,
  styles: '.row { display: flex; flex-wrap: wrap; gap: var(--spacing-sm) }',
})
export class ChipExamples {
  readonly chips: { label: string; value: string; variant: ChipVariant; count: number | null }[] = [
    { label: 'All', value: 'All', variant: 'default', count: null },
    { label: 'Active', value: 'ACTIVE', variant: 'success', count: null },
    { label: 'Pending', value: 'PENDING', variant: 'warning', count: 3 },
    { label: 'Rejected', value: 'REJECTED', variant: 'error', count: null },
  ];
  readonly variants: ChipVariant[] = ['default', 'success', 'warning', 'error', 'neutral'];
  readonly chosen = signal('All');
}

@Component({
  imports: [ExampleComponent],
  template: `
    <app-ds-example heading="On, off and disabled">
      <div class="checkbox-container">
        <label class="checkbox text-body-large"><input type="checkbox" checked data-measure="Checkbox" />Students can attach photos</label>
        <label class="checkbox text-body-large"><input type="checkbox" />Students can see the answers</label>
        <label class="checkbox text-body-large"><input type="checkbox" disabled />Not available</label>
      </div>
    </app-ds-example>
  `,
})
export class CheckboxExamples {}

@Component({
  imports: [ExampleComponent],
  template: `
    <app-ds-example heading="A choice from a list" note="A native select, so a phone shows its own picker." [column]="true">
      <div class="select-box-container" data-measure="Select box">
        <select class="select-box small-input" aria-label="Module">
          <option>Unit 1: Stories</option>
          <option>Unit 2: Poems</option>
          <option>Unit 3: Letters</option>
        </select>
        <span class="material-symbols-outlined select-box-icon" aria-hidden="true">keyboard_arrow_down</span>
      </div>
    </app-ds-example>
  `,
})
export class SelectBoxExamples {}
