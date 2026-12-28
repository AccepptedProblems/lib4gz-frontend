import { Component, signal } from '@angular/core';
import { CheckboxComponent, ChipComponent, ChipVariant, SelectComponent } from '../../../shared/components';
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
  imports: [CheckboxComponent, ExampleComponent],
  template: `
    <app-ds-example heading="On, off and disabled">
      <div class="checks">
        <label class="text-body-large"><input type="checkbox" lib-checkbox checked data-measure="Checkbox" />Students can attach photos</label>
        <label class="text-body-large"><input type="checkbox" lib-checkbox />Students can see the answers</label>
        <label class="text-body-large"><input type="checkbox" lib-checkbox disabled />Not available</label>
      </div>
    </app-ds-example>
  `,
  styles: `
    .checks { display: flex; flex-direction: column; gap: 12px }
    label { display: flex; align-items: center; gap: 12px }
  `,
})
export class CheckboxExamples {}

@Component({
  imports: [ExampleComponent, SelectComponent],
  template: `
    <app-ds-example heading="A choice from a list" note="A native select, so a phone shows its own picker." [column]="true">
      <select lib-select aria-label="Module" data-measure="Normal">
        <option>Unit 1: Stories</option>
        <option>Unit 2: Poems</option>
        <option>Unit 3: Letters</option>
      </select>
    </app-ds-example>
    <app-ds-example heading="Small and disabled" [column]="true">
      <select lib-select size="small" aria-label="Module" data-measure="Small">
        <option>Unit 1: Stories</option>
      </select>
      <select lib-select size="small" aria-label="Module" disabled>
        <option>Unit 1: Stories</option>
      </select>
    </app-ds-example>
  `,
})
export class SelectExamples {}
