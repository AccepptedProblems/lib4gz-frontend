import { Component, input } from '@angular/core';

@Component({
  selector: 'app-ds-section',
  template: `
    <section [id]="anchor()" [attr.aria-labelledby]="anchor() + '-title'">
      <h2 class="text-headline-small" [id]="anchor() + '-title'">{{ heading() }}</h2>
      <ng-content />
    </section>
  `,
  styles: `
    :host { display: block; margin-bottom: var(--spacing-3xl) }
    section { scroll-margin-top: var(--spacing-lg) }
  `,
})
export class SectionComponent {
  anchor = input.required<string>();
  heading = input.required<string>();
}
