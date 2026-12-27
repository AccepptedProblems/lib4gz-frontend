import { Component } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { TableComponent } from '../frame/table.component';
import { TokenTableComponent } from '../frame/token-table.component';
import { tokenValue } from '../frame/token-value';

const USES: [string, string][] = [
  ['display-large', 'No screen uses it yet'],
  ['display-medium', 'No screen uses it yet'],
  ['display-small', 'No screen uses it yet'],
  ['headline-large', 'A short note in the Hall of notes'],
  ['headline-medium', 'The title of a page'],
  ['headline-small', 'The title of a dialog'],
  ['title-large', 'A section, an empty state'],
  ['title-medium', 'A card, a side sheet, a form group'],
  ['title-small', 'Names, and warnings inside a dialog'],
  ['body-large', 'Reading text, inputs, tabs'],
  ['body-medium', 'Supporting text, lists, toasts'],
  ['body-small', 'Hints and error text under a field'],
  ['label-large', 'Badges, and counts beside an icon'],
  ['label-medium', 'Counts and small numbers'],
  ['label-small', 'No screen uses it yet'],
];

@Component({
  selector: 'app-ds-typography-page',
  imports: [PageComponent, SectionComponent, TableComponent, TokenTableComponent],
  template: `
    <app-ds-page kind="Styles" heading="Typography" lead="Text is the reader's own system font. A screen picks one of these styles and never sets a size by hand.">
      <app-ds-section anchor="styles" heading="Text styles">
        <div class="list">
          @for (style of styles; track style.name) {
            <div class="line">
              <p [class]="'text-' + style.name">The fox wants the cheese</p>
              <p class="line__facts text-body-small"><code>.text-{{ style.name }}</code> · <span data-value>{{ style.size }}</span> on {{ style.height }}, weight {{ style.weight }} · {{ style.use }}</p>
            </div>
          }
        </div>
      </app-ds-section>
      <app-ds-section anchor="headings" heading="Plain HTML headings">
        <p>With no class, a heading or paragraph gets one of the styles above.</p>
        <app-ds-table label="HTML elements" [columns]="['Element', 'Text style']" [rows]="elements" [code]="[0, 1]" />
      </app-ds-section>
      <app-ds-section anchor="tokens" heading="Sizes and weights">
        <app-ds-token-table label="Text sizes and weights" [tokens]="tokens" />
      </app-ds-section>
      <app-ds-section anchor="phones" heading="On a phone">
        <p>Below 768 px the display styles and headline medium get smaller. Everything else keeps its size.</p>
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    .list { border: 1px solid var(--neutral-color-3); border-radius: var(--radius-lg); background: var(--neutral-color-0) }
    .line { padding: var(--spacing-md) var(--spacing-lg); overflow: hidden }
    .line + .line { border-top: 1px solid var(--neutral-color-3) }
    .line p { margin: 0 }
    .line .line__facts { margin-top: var(--spacing-xs); color: var(--text-secondary-color) }
  `,
})
export class TypographyPageComponent {
  readonly styles = USES.map(([name, use]) => ({
    name,
    use,
    size: tokenValue(`--${name}-size`),
    height: tokenValue(`--${name}-height`),
    weight: tokenValue(`--${name}-weight`),
  }));
  readonly elements = [
    ['h1', '.text-headline-medium'], ['h2', '.text-title-large'], ['h3', '.text-title-medium'], ['h4', '.text-title-small'],
    ['h5', '.text-title-medium'], ['h6', '.text-title-small'], ['p', '.text-body-large'],
  ];
  readonly tokens = [
    ...['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', 'xxxxl'].map(step => ({ name: `--font-size-${step}` })),
    ...['light', 'regular', 'medium', 'semibold', 'bold'].map(step => ({ name: `--font-weight-${step}` })),
    { name: '--font-family' },
  ];
}
