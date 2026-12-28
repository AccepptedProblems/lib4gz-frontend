import { Component, HostListener, input, output } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { ButtonComponent } from '../button/button.component';

@Component({
  selector: 'lib-dialog',
  standalone: true,
  imports: [A11yModule, ButtonComponent],
  template: `
    @if (open()) {
      <div class="dialog-backdrop" (click)="cancel.emit()" aria-hidden="true"></div>
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="title()"
        [style.width]="width() ? 'min(90vw, ' + width() + ')' : null"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
      >
        <div class="dialog__header">
          @if (icon()) {
            <span class="material-icons dialog__icon" [class]="iconClass()" aria-hidden="true">{{ icon() }}</span>
          }
          <h3 class="text-headline-small dialog__title">{{ title() }}</h3>
        </div>

        <div class="dialog__body text-body-large">
          <ng-content />
        </div>

        <div class="dialog__actions">
          <lib-button variant="secondary" size="md" (buttonClick)="cancel.emit()">
            {{ cancelLabel() }}
          </lib-button>
          <lib-button
            [variant]="confirmVariant()"
            size="md"
            [isLoading]="loading()"
            [disabled]="confirmDisabled()"
            (buttonClick)="confirm.emit()"
          >
            {{ confirmLabel() }}
          </lib-button>
        </div>
      </div>
    }
  `,
  styleUrl: './dialog.component.scss',
})
export class DialogComponent {
  open = input<boolean>(false);
  title = input<string>('');
  icon = input<string>('');
  iconClass = input<string>('');
  width = input<string>('');
  confirmLabel = input<string>('Confirm');
  cancelLabel = input<string>('Cancel');
  confirmVariant = input<'primary' | 'destructive'>('primary');
  loading = input<boolean>(false);
  confirmDisabled = input<boolean>(false);

  confirm = output<void>();
  cancel = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) this.cancel.emit();
  }
}
