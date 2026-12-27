import { Component } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { tokenValue } from '../frame/token-value';

const USES: [string, string][] = [
  ['none', 'No screen uses it yet'],
  ['xxs', 'Between parts that almost touch, such as breadcrumb steps'],
  ['xs', 'Between a heading and its text'],
  ['sm', 'Between small parts of one control'],
  ['md', 'Inside a card, between buttons, at a phone\'s edge'],
  ['lg', 'Inside a side sheet, above a page'],
  ['xl', 'At a page\'s edge on a desktop'],
  ['2xl', 'Above and below an empty state'],
  ['3xl', 'No screen uses it yet'],
  ['4xl', 'No screen uses it yet'],
  ['5xl', 'No screen uses it yet'],
];

@Component({
  selector: 'app-ds-spacing-page',
  imports: [PageComponent, SectionComponent],
  template: `
    <app-ds-page kind="Styles" heading="Spacing" lead="One scale for every gap and padding. Steps closer together belong to things that belong together.">
      <app-ds-section anchor="scale" heading="Scale">
        <ul>
          @for (step of steps; track step.name) {
            <li [attr.data-token]="step.name">
              <span class="facts text-body-medium"><code>{{ step.name }}</code> <span data-value>{{ step.value }}</span></span>
              <span class="bar" [style.width]="'var(' + step.name + ')'"></span>
              <span class="use text-body-medium">{{ step.use }}</span>
            </li>
          }
        </ul>
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    ul { margin: 0; padding: 0; list-style: none; border: 1px solid var(--neutral-color-3); border-radius: var(--radius-lg); background: var(--neutral-color-0) }
    li { display: grid; grid-template-columns: 180px 128px minmax(0, 1fr); align-items: center; gap: var(--spacing-md); padding: var(--spacing-md) }
    li + li { border-top: 1px solid var(--neutral-color-3) }
    .facts { display: flex; justify-content: space-between }
    .bar { height: 20px; border-radius: var(--radius-xs); background: var(--primary-color-400) }
    .use { color: var(--text-secondary-color) }
    @media (max-width: 768px) { li { grid-template-columns: minmax(0, 1fr); gap: var(--spacing-sm) } }
  `,
})
export class SpacingPageComponent {
  readonly steps = USES.map(([step, use]) => ({ name: `--spacing-${step}`, use, value: tokenValue(`--spacing-${step}`) }));
}
