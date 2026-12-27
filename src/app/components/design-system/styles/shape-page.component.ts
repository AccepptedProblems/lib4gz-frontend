import { Component } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { tokenValue } from '../frame/token-value';

const USES: [string, string][] = [
  ['none', 'No screen uses it yet'],
  ['xs', 'No screen uses it yet'],
  ['sm', 'Small buttons, text skeletons'],
  ['md', 'Medium buttons, dialogs, toasts, fields'],
  ['lg', 'Large buttons, cards'],
  ['xl', 'The brand panel beside sign-in'],
  ['2xl', 'No screen uses it yet'],
  ['full', 'Avatars, badges, chips, progress bars'],
];

@Component({
  selector: 'app-ds-shape-page',
  imports: [PageComponent, SectionComponent],
  template: `
    <app-ds-page kind="Styles" heading="Shape" lead="The larger the box, the rounder its corners. Small labels and people's pictures are fully round.">
      <app-ds-section anchor="scale" heading="Scale">
        <div class="grid">
          @for (step of steps; track step.name) {
            <div class="tile" [attr.data-token]="step.name">
              <span class="box" [style.border-radius]="'var(' + step.name + ')'"></span>
              <span class="text-body-medium"><code>{{ step.name }}</code></span>
              <span class="text-label-large" data-value>{{ step.value }}</span>
              <span class="use text-body-medium">{{ step.use }}</span>
            </div>
          }
        </div>
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: var(--spacing-lg) }
    .tile { display: flex; flex-direction: column; gap: var(--spacing-xs) }
    .box { height: 96px; width: 96px; margin-bottom: var(--spacing-sm); background: var(--primary-color-300) }
    .use { color: var(--text-secondary-color) }
  `,
})
export class ShapePageComponent {
  readonly steps = USES.map(([step, use]) => ({ name: `--radius-${step}`, use, value: tokenValue(`--radius-${step}`) }));
}
