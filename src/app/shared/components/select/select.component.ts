import { Component, input } from '@angular/core';

export type SelectSize = 'normal' | 'small';

@Component({
  selector: 'select[lib-select]',
  template: '<ng-content />',
  styleUrl: './select.component.scss',
  host: { '[class.small]': "size() === 'small'" },
})
export class SelectComponent {
  size = input<SelectSize>('normal');
}
