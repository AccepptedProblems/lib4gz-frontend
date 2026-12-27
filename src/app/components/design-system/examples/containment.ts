import { Component, signal } from '@angular/core';
import { ButtonComponent, CardComponent, DialogComponent, InputComponent, SideSheetComponent, SideSheetPosition, SideSheetSize } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [CardComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Variants" [onPage]="true">
      <lib-card class="box"><h4>Elevated</h4><p>A shadow, no border.</p></lib-card>
      <lib-card class="box" variant="outlined"><h4>Outlined</h4><p>A border, no shadow.</p></lib-card>
      <lib-card class="box" variant="flat"><h4>Flat</h4><p>Neither.</p></lib-card>
    </app-ds-example>
    <app-ds-example heading="Hoverable" note="Lifts under the pointer. For a card that is itself a link or a button." [onPage]="true">
      <lib-card class="box" [hoverable]="true"><h4>Reading a story</h4><p>Move the pointer here.</p></lib-card>
    </app-ds-example>
    <app-ds-example heading="Padding" [onPage]="true">
      <lib-card class="box" padding="none" data-measure="None">none</lib-card>
      <lib-card class="box" padding="sm" data-measure="Small">sm</lib-card>
      <lib-card class="box" padding="md" data-measure="Medium">md</lib-card>
      <lib-card class="box" padding="lg" data-measure="Large">lg</lib-card>
    </app-ds-example>
  `,
  styles: `
    .box { min-width: 160px }
    h4 { margin-bottom: var(--spacing-xs) }
    p { margin: 0; color: var(--text-secondary-color) }
  `,
})
export class CardExamples {}

@Component({
  imports: [ButtonComponent, DialogComponent, ExampleComponent],
  template: `
    <app-ds-example heading="A question" note="The confirm button says what will happen.">
      <lib-button variant="secondary" (buttonClick)="open.set('submit')">Submit exercises</lib-button>
    </app-ds-example>
    <app-ds-example heading="A loss" note="A warning icon and the destructive button.">
      <lib-button variant="secondary" (buttonClick)="open.set('delete')">Delete a quiz</lib-button>
    </app-ds-example>

    <lib-dialog title="Submit Exercises" confirmLabel="Submit" [open]="open() === 'submit'" (confirm)="open.set(null)" (cancel)="open.set(null)">
      Your teacher sees your answers once you submit.
    </lib-dialog>
    <lib-dialog title="Delete this quiz?" icon="warning" iconClass="warning" confirmLabel="Delete" confirmVariant="destructive" [open]="open() === 'delete'"
      [loading]="deleting()" (confirm)="remove()" (cancel)="open.set(null)">
      Its 12 questions go with it. This cannot be undone.
    </lib-dialog>
  `,
})
export class DialogExamples {
  readonly open = signal<'submit' | 'delete' | null>(null);
  readonly deleting = signal(false);

  remove(): void {
    this.deleting.set(true);
    setTimeout(() => {
      this.deleting.set(false);
      this.open.set(null);
    }, 1000);
  }
}

@Component({
  imports: [ButtonComponent, ExampleComponent, InputComponent, SideSheetComponent],
  template: `
    <app-ds-example heading="Sizes">
      @for (option of sizes; track option.size) {
        <lib-button variant="secondary" (buttonClick)="show(option.size, 'end')">{{ option.label }}</lib-button>
      }
    </app-ds-example>
    <app-ds-example heading="From the start edge" note="For a menu. The menu of this page opens so on a phone.">
      <lib-button variant="secondary" (buttonClick)="show('sm', 'start')">Open at the start</lib-button>
    </app-ds-example>

    <lib-side-sheet title="Create Course" [size]="size()" [position]="position()" [open]="open()" (close)="open.set(false)">
      <div class="body"><lib-input label="Course title" /></div>
      <div sideSheetFooter>
        <lib-button variant="secondary" (buttonClick)="open.set(false)">Cancel</lib-button>
        <lib-button (buttonClick)="open.set(false)">Create</lib-button>
      </div>
    </lib-side-sheet>
  `,
  styles: '.body { padding-top: var(--spacing-sm) }',
})
export class SideSheetExamples {
  readonly sizes: { size: SideSheetSize; label: string }[] = [
    { size: 'sm', label: 'Small' }, { size: 'md', label: 'Medium' }, { size: 'lg', label: 'Large' },
  ];
  readonly open = signal(false);
  readonly size = signal<SideSheetSize>('md');
  readonly position = signal<SideSheetPosition>('end');

  show(size: SideSheetSize, position: SideSheetPosition): void {
    this.size.set(size);
    this.position.set(position);
    this.open.set(true);
  }
}
