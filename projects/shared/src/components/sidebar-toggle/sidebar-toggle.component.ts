import { Component, output } from '@angular/core';
import { PageColumnComponent } from '../page-column/page-column.component';

/**
 * The button that opens a frame's sidebar on a small screen. It stands in a page column of its own, so its
 * icon starts on the same line as the screen's content, whatever width the route names. The scrolling area
 * under it must keep room for its scroll bar as this does (`page-scroll` in `_layout.scss`).
 */
@Component({
  selector: 'lib-sidebar-toggle',
  imports: [PageColumnComponent],
  template: `
    <lib-page-column [bar]="true">
      <button type="button" class="toggle" aria-label="Toggle sidebar" (click)="pressed.emit()">
        <span class="material-icons" aria-hidden="true">menu</span>
      </button>
    </lib-page-column>
  `,
  styleUrl: './sidebar-toggle.component.scss',
  host: { class: 'page-scroll' },
})
export class SidebarToggleComponent {
  pressed = output<void>();
}
