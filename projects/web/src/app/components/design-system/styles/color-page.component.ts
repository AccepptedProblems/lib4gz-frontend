import { Component } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { TokenTableComponent } from '../frame/token-table.component';
import { tokenValue } from '../frame/token-value';

const range = (prefix: string, steps: number[]) => steps.map(step => `${prefix}-${step}`);
const TEN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

@Component({
  selector: 'app-ds-color-page',
  imports: [PageComponent, SectionComponent, TokenTableComponent],
  template: `
    <app-ds-page kind="Styles" heading="Color" lead="Screens take a color by its role, such as text or border. The scales below are what the roles are made of.">
      <app-ds-section anchor="roles" heading="Roles">
        <app-ds-token-table label="Color roles" [tokens]="roles" />
      </app-ds-section>
      <app-ds-section anchor="scales" heading="Scales">
        @for (scale of scales; track scale.name) {
          <h3 class="text-title-medium">{{ scale.name }}</h3>
          <p class="text-body-medium">{{ scale.note }}</p>
          <div class="scale">
            @for (step of scale.steps; track step.name) {
              <div class="step" [attr.data-token]="step.name">
                <span class="step__color" [style.background]="'var(' + step.name + ')'"></span>
                <span class="text-label-medium">{{ step.label }}</span>
                <span class="step__value text-body-small" data-value>{{ step.value }}</span>
              </div>
            }
          </div>
        }
      </app-ds-section>
      <app-ds-section anchor="status" heading="Success, warning and error">
        <p>Text on one of the light surfaces takes the text color of the same name. All four pairs pass 4.5:1.</p>
        <app-ds-token-table label="Status colors" [tokens]="status" />
      </app-ds-section>
      <app-ds-section anchor="parts" heading="Buttons, inputs and the top bar">
        <app-ds-token-table label="Component colors" [tokens]="parts" />
      </app-ds-section>
      <app-ds-section anchor="board" heading="Whiteboard">
        <p>Only the lesson whiteboard and the Hall of notes use these.</p>
        <app-ds-token-table label="Whiteboard colors" [tokens]="board" />
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    .scale { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: var(--spacing-sm); margin-bottom: var(--spacing-xl) }
    .step { display: flex; flex-direction: column }
    .step__color { height: 56px; margin-bottom: var(--spacing-xs); border: 1px solid var(--neutral-color-3); border-radius: var(--radius-md) }
    .step__value { color: var(--text-secondary-color) }
    h3 { margin-bottom: var(--spacing-xs) }
    p { color: var(--text-secondary-color) }
  `,
})
export class ColorPageComponent {
  readonly roles = [
    { name: '--primary-color', use: 'The brand color: the chosen tab, progress, focus' },
    { name: '--surface-page', use: 'Behind every page' },
    { name: '--surface-default', use: 'Cards, dialogs, fields' },
    { name: '--surface-sunken', use: 'A quiet area inside a card' },
    { name: '--surface-hover', use: 'A row or quiet button under the pointer' },
    { name: '--border-color', use: 'Edges of boxes and controls' },
    { name: '--border-color-subtle', use: 'Lines between rows, edges of cards' },
    { name: '--border-color-hover', use: 'The same edges under the pointer' },
    { name: '--text-primary-color', use: 'Main text' },
    { name: '--text-secondary-color', use: 'Supporting text' },
    { name: '--text-color-on-primary-bg', use: 'Text on the brand color' },
    { name: '--error-color', use: 'Errors, as text or as a fill' },
    { name: '--focus-ring-color', use: 'The ring around the control the keyboard is on' },
  ];
  readonly status = [
    { name: '--surface-primary-subtle', use: 'Behind news and a chosen status' },
    { name: '--primary-color-800', use: 'Text on it' },
    { name: '--surface-success-subtle', use: 'Behind success' },
    { name: '--success-text-color', use: 'Text on it, and success as text anywhere' },
    { name: '--surface-warning-subtle', use: 'Behind a warning' },
    { name: '--warning-text-color', use: 'Text on it, and a warning as text anywhere' },
    { name: '--surface-error-subtle', use: 'Behind an error' },
    { name: '--error-text-color', use: 'Text on it' },
    { name: '--success-color', use: 'Success fills, borders and icons. Not for text' },
    { name: '--warning-color', use: 'Warning fills, borders and icons. Not for text' },
  ];
  readonly scales = [
    { name: 'Primary', note: 'Mint. 600 is the brand color. White text needs 700 or darker behind it, and so does brand-colored text on white.', prefix: '--primary-color', steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] },
    { name: 'Neutral', note: 'From white (0) to the darkest text (9).', prefix: '--neutral-color', steps: TEN },
  ].map(scale => ({
    name: scale.name,
    note: scale.note,
    steps: range(scale.prefix, scale.steps).map((name, i) => ({ name, label: `${scale.steps[i]}`, value: tokenValue(name) })),
  }));
  readonly parts = [
    '--button-bg-color', '--button-bg-color-hover', '--button-text-color', '--button-secondary-bg-color', '--button-secondary-bg-color-hover',
    '--button-secondary-text-color', '--button-secondary-border-color', '--button-destructive-bg-color', '--button-disabled-bg-color',
    '--button-disabled-text-color', '--input-border-color', '--input-border-color-focus', '--nav-bar-bg-color', '--nav-bar-border-color',
    '--nav-bar-text-color', '--nav-bar-brand-color', '--nav-bar-hover-bg-color', '--nav-bar-button-bg-color', '--nav-bar-button-text-color',
  ].map(name => ({ name }));
  readonly board = [
    '--board-note-paper', '--board-note-line', '--board-note-yellow', '--board-note-pink', '--board-note-blue', '--board-note-green',
    '--board-note-orange', '--board-panel-yellow', '--board-panel-pink', '--board-panel-blue', '--board-panel-green', '--board-panel-orange',
    '--board-slate', '--board-slate-shade', '--board-chalk', '--board-chalk-warn', '--board-chalk-pink', '--board-smudge', '--board-wood',
    '--board-wood-light', '--board-wood-dark', '--board-felt', '--board-shadow',
  ].map(name => ({ name }));
}
