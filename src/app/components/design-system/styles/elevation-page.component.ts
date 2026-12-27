import { Component } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { TokenTableComponent } from '../frame/token-table.component';
import { tokenValue } from '../frame/token-value';

@Component({
  selector: 'app-ds-elevation-page',
  imports: [PageComponent, SectionComponent, TokenTableComponent],
  template: `
    <app-ds-page kind="Styles" heading="Elevation" lead="A shadow lifts a surface off the page, so it needs no border. The shadows carry a little of the brand's teal.">
      <app-ds-section anchor="shadows" heading="Shadows">
        <div class="grid">
          @for (shadow of shadows; track shadow.name) {
            <div class="tile" [attr.data-token]="shadow.name" [style.box-shadow]="'var(' + shadow.name + ')'">
              <code>{{ shadow.name }}</code>
              <span class="use text-body-medium">{{ shadow.use }}</span>
              <span class="use text-body-small" data-value>{{ shadow.value }}</span>
            </div>
          }
        </div>
      </app-ds-section>
      <app-ds-section anchor="layers" heading="Layers">
        <p>A higher number covers a lower one.</p>
        <app-ds-token-table label="Layers" [tokens]="layers" />
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--spacing-xl) }
    .tile { display: flex; flex-direction: column; gap: var(--spacing-sm); min-height: 96px; padding: var(--spacing-md); border-radius: var(--radius-lg); background: var(--neutral-color-0) }
    .use { color: var(--text-secondary-color) }
  `,
})
export class ElevationPageComponent {
  readonly shadows = [
    { name: '--shadow-sm', use: 'A surface that barely leaves the page' },
    { name: '--shadow-md', use: 'Cards and toasts' },
    { name: '--shadow-lg', use: 'Dialogs and side sheets' },
  ].map(shadow => ({ ...shadow, value: tokenValue(shadow.name) }));
  readonly layers = [
    { name: '--z-index-below', use: 'No screen uses it yet' },
    { name: '--z-index-base', use: 'No screen uses it yet' },
    { name: '--z-index-dropdown', use: 'Menus under a control' },
    { name: '--z-index-sticky', use: 'The top bar, the quiz editor\'s bar' },
    { name: '--z-index-fixed', use: 'No screen uses it yet' },
    { name: '--z-index-drawer', use: 'Side sheets' },
    { name: '--z-index-modal-backdrop', use: 'The dark layer behind a dialog' },
    { name: '--z-index-modal', use: 'Dialogs, the photo viewer, the full-page spinner' },
    { name: '--z-index-popover', use: 'No screen uses it yet' },
    { name: '--z-index-tooltip', use: 'No screen uses it yet' },
    { name: '--z-index-toast', use: 'The celebration when a lesson is complete. Toasts themselves set 9999 by hand' },
    { name: '--z-index-max', use: 'No screen uses it yet' },
  ];
}
