import { Component } from '@angular/core';
import { ExampleComponent } from '../frame/example.component';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';

@Component({
  selector: 'app-ds-icons-page',
  imports: [ExampleComponent, PageComponent, SectionComponent],
  template: `
    <app-ds-page kind="Styles" heading="Icons" lead="An icon is a word in the Material Icons font, the only icon font the app loads.">
      <app-ds-section anchor="material-icons" heading="Material Icons">
        <p>Class <code>material-icons</code>. A name ending in <code>_none</code>, <code>_outline</code> or <code>_off_alt</code> is the outlined drawing of the same thing.</p>
        <div class="grid">
          @for (icon of icons; track icon) {
            <div class="tile"><span class="material-icons" aria-hidden="true">{{ icon }}</span><code>{{ icon }}</code></div>
          }
        </div>
      </app-ds-section>
      <app-ds-section anchor="sizes" heading="Sizes">
        <app-ds-example heading="16, 20, 24 and 48 px" note="Small marks, icons in a button, icons alone, and empty states.">
          <span class="material-icons" aria-hidden="true" style="font-size: 16px">edit</span>
          <span class="material-icons" aria-hidden="true" style="font-size: 20px">edit</span>
          <span class="material-icons" aria-hidden="true" style="font-size: 24px">edit</span>
          <span class="material-icons" aria-hidden="true" style="font-size: 48px">edit</span>
        </app-ds-example>
      </app-ds-section>
      <app-ds-section anchor="labels" heading="Labels">
        <p>A screen reader would read the icon's name aloud, so the icon carries <code>aria-hidden="true"</code>. A button that shows only an icon carries an <code>aria-label</code>.</p>
      </app-ds-section>
    </app-ds-page>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: var(--spacing-sm) }
    .tile { display: flex; flex-direction: column; align-items: center; gap: var(--spacing-sm); padding: var(--spacing-md) var(--spacing-xs); border: 1px solid var(--neutral-color-3); border-radius: var(--radius-md); background: var(--neutral-color-0); overflow: hidden }
    .tile code { font-size: 12px }
  `,
})
export class IconsPageComponent {
  readonly icons = [
    'close', 'edit', 'delete', 'add', 'error_outline', 'content_copy', 'arrow_back', 'arrow_forward', 'chevron_left', 'chevron_right',
    'expand_more', 'expand_less', 'check', 'check_circle', 'warning_amber', 'info', 'lock', 'menu', 'menu_book', 'more_horiz', 'more_vert',
    'quiz', 'assignment', 'description', 'school', 'add_a_photo', 'favorite_border', 'reply', 'link', 'sports_esports',
    'notifications_none', 'person_outline', 'logout', 'chat_bubble_outline', 'thumb_up_off_alt', 'thumb_up',
  ];
}
