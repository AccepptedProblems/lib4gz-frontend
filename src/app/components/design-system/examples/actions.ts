import { Component } from '@angular/core';
import { ButtonComponent } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [ButtonComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Variants" note="Primary for the main action, secondary for the rest, destructive for a loss, tertiary for a quiet action.">
      <lib-button>Primary</lib-button>
      <lib-button variant="secondary">Secondary</lib-button>
      <lib-button variant="destructive">Destructive</lib-button>
      <lib-button variant="tertiary">Tertiary</lib-button>
    </app-ds-example>
    <app-ds-example heading="Sizes">
      <lib-button size="sm" data-measure="Small" data-part="button">Small</lib-button>
      <lib-button size="md" data-measure="Medium" data-part="button">Medium</lib-button>
      <lib-button size="lg" data-measure="Large" data-part="button">Large</lib-button>
    </app-ds-example>
    <app-ds-example heading="With an icon">
      <lib-button><span class="material-icons" aria-hidden="true" style="font-size: 20px">add</span>Add module</lib-button>
      <lib-button variant="secondary"><span class="material-icons" aria-hidden="true" style="font-size: 20px">content_copy</span>Copy prompt</lib-button>
    </app-ds-example>
    <app-ds-example heading="Loading and disabled" note="While it loads, a spinner takes the label's place, the width stays, and presses do nothing.">
      <lib-button [isLoading]="true">Save</lib-button>
      <lib-button variant="secondary" [isLoading]="true">Load more</lib-button>
      <lib-button [disabled]="true">Save</lib-button>
      <lib-button variant="secondary" [disabled]="true">Next</lib-button>
    </app-ds-example>
  `,
})
export class ButtonExamples {}
