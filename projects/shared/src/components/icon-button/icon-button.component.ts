import { Component, input } from '@angular/core';

export type IconButtonVariant = 'default' | 'danger';
export type IconButtonSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'button[lib-icon-button]',
  template: '<span class="material-icons" aria-hidden="true">{{ icon() }}</span>',
  styleUrl: './icon-button.component.scss',
  host: {
    type: 'button',
    '[attr.aria-label]': 'label()',
    '[class.danger]': "variant() === 'danger'",
    '[class.sm]': "size() === 'sm'",
    '[class.lg]': "size() === 'lg'",
  },
})
export class IconButtonComponent {
  icon = input.required<string>();
  label = input.required<string>();
  variant = input<IconButtonVariant>('default');
  size = input<IconButtonSize>('md');
}
