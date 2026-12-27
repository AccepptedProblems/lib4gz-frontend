import { Component, signal } from '@angular/core';
import { ButtonComponent } from '../../../shared/components';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { tokenValue } from '../frame/token-value';

const read = (rows: [string, string][]) => rows.map(([name, use]) => ({ name, use, value: tokenValue(name) }));

@Component({
  selector: 'app-ds-motion-page',
  imports: [ButtonComponent, PageComponent, SectionComponent],
  template: `
    <app-ds-page kind="Styles" heading="Motion" lead="Motion shows what changed and where it went. Small changes are fast, large ones a little slower.">
      <app-ds-section anchor="durations" heading="Durations">
        <lib-button variant="secondary" size="sm" (buttonClick)="durationsMoved.set(!durationsMoved())">Play durations</lib-button>
        <ul>
          @for (row of durations; track row.name) {
            <li [attr.data-token]="row.name">
              <span class="facts text-body-medium"><code>{{ row.name }}</code> <span data-value>{{ row.value }}</span></span>
              <span class="track"><span class="ball" [class.ball--moved]="durationsMoved()" [style.transition-duration]="'var(' + row.name + ')'"></span></span>
              <span class="use text-body-medium">{{ row.use }}</span>
            </li>
          }
        </ul>
      </app-ds-section>
      <app-ds-section anchor="easings" heading="Easings">
        <p>Played over one second, so the difference shows.</p>
        <lib-button variant="secondary" size="sm" (buttonClick)="easingsMoved.set(!easingsMoved())">Play easings</lib-button>
        <ul>
          @for (row of easings; track row.name) {
            <li [attr.data-token]="row.name">
              <span class="facts text-body-medium"><code>{{ row.name }}</code></span>
              <span class="track"><span class="ball" [class.ball--moved]="easingsMoved()" style="transition-duration: 1s" [style.transition-timing-function]="'var(' + row.name + ')'"></span></span>
              <span class="use text-body-medium">{{ row.use }} <span class="text-body-small" data-value>{{ row.value }}</span></span>
            </li>
          }
        </ul>
      </app-ds-section>
      <app-ds-section anchor="reduced" heading="Reduced motion">
        <p>When someone asks their device for less motion, every animation and transition in the app ends at once. The balls above then jump.</p>
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    ul { margin: var(--spacing-md) 0 0; padding: 0; list-style: none; border: 1px solid var(--neutral-color-3); border-radius: var(--radius-lg); background: var(--neutral-color-0) }
    li { display: grid; grid-template-columns: 210px 160px minmax(0, 1fr); align-items: center; gap: var(--spacing-lg); padding: var(--spacing-md) }
    li + li { border-top: 1px solid var(--neutral-color-3) }
    .facts { display: flex; justify-content: space-between; gap: var(--spacing-sm) }
    .track { position: relative; width: 160px; height: 20px; border-radius: var(--radius-full); background: var(--neutral-color-2) }
    .ball { position: absolute; left: 0; width: 20px; height: 20px; border-radius: var(--radius-full); background: var(--primary-color-600); transition: transform var(--duration-normal) var(--easing-ease-in-out) }
    .ball--moved { transform: translateX(140px) }
    .use { color: var(--text-secondary-color) }
    @media (max-width: 768px) { li { grid-template-columns: minmax(0, 1fr); gap: var(--spacing-sm) } }
  `,
})
export class MotionPageComponent {
  readonly durationsMoved = signal(false);
  readonly easingsMoved = signal(false);
  readonly durations = read([
    ['--duration-instant', 'No screen uses it yet'],
    ['--duration-fast', 'Color under the pointer, a dark layer fading in'],
    ['--duration-normal', 'Buttons and fields'],
    ['--duration-slow', 'Dialogs, side sheets, progress bars'],
    ['--duration-slower', 'Course cards arriving, the celebration'],
    ['--duration-slowest', 'No screen uses it yet'],
  ]);
  readonly easings = read([
    ['--easing-linear', 'Same speed all the way. No screen uses it yet.'],
    ['--easing-ease', 'Color and shadow changes.'],
    ['--easing-ease-in', 'Leaves slowly. No screen uses it yet.'],
    ['--easing-ease-out', 'Arrives slowly. Progress bars.'],
    ['--easing-ease-in-out', 'Buttons, dialogs, side sheets.'],
    ['--easing-spring', 'Goes a little too far, then back. The lesson check mark.'],
  ]);
}
