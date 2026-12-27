import { Component, inject, signal } from '@angular/core';
import {
  BadgeComponent, ButtonComponent, EmptyStateComponent, ProgressBarComponent, SkeletonComponent, SpinnerComponent, ToastService,
} from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [BadgeComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Variants">
      <lib-badge variant="primary" data-measure="Badge" data-part="span">Submitted</lib-badge>
      <lib-badge variant="success">Approved</lib-badge>
      <lib-badge variant="warning">Needs revision</lib-badge>
      <lib-badge variant="error">Rejected</lib-badge>
      <lib-badge variant="neutral">Draft</lib-badge>
    </app-ds-example>
  `,
})
export class BadgeExamples {}

@Component({
  imports: [ButtonComponent, EmptyStateComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Nothing here yet" [column]="true">
      <lib-empty-state icon="dynamic_feed" title="No notes yet" message="Open a lesson and pin the first note on its whiteboard, in the Summary tab." />
    </app-ds-example>
    <app-ds-example heading="Could not load" note="The error tone, with a way to try again." [column]="true">
      <lib-empty-state icon="error_outline" tone="error" message="Failed to load the course.">
        <lib-button variant="secondary">Retry</lib-button>
      </lib-empty-state>
    </app-ds-example>
  `,
})
export class EmptyStateExamples {}

@Component({
  imports: [ButtonComponent, ExampleComponent, ProgressBarComponent],
  template: `
    <app-ds-example heading="With its number" [column]="true">
      <lib-progress-bar [value]="value()" [showLabel]="true" data-measure="Bar" data-part=".progress__track" />
      <div><lib-button variant="secondary" size="sm" (buttonClick)="value.set((value() + 20) % 120)">Add 20%</lib-button></div>
    </app-ds-example>
    <app-ds-example heading="Success" note="For something finished." [column]="true">
      <lib-progress-bar [value]="100" [showLabel]="true" variant="success" />
    </app-ds-example>
  `,
})
export class ProgressBarExamples {
  readonly value = signal(40);
}

@Component({
  imports: [ExampleComponent, SkeletonComponent],
  template: `
    <app-ds-example heading="Variants" note="Text, rect and circle." [column]="true">
      <lib-skeleton width="60%" height="20px" />
      <lib-skeleton variant="rect" height="80px" />
      <lib-skeleton variant="circle" width="48px" height="48px" />
    </app-ds-example>
    <app-ds-example heading="A list while it loads" note="Give each piece the size of what will replace it, so nothing jumps." [column]="true">
      @for (row of [1, 2, 3]; track row) {
        <div class="row">
          <lib-skeleton variant="circle" width="36px" height="36px" />
          <div class="row__text"><lib-skeleton width="40%" height="16px" /><lib-skeleton width="70%" height="14px" /></div>
        </div>
      }
    </app-ds-example>
  `,
  styles: `
    .row { display: flex; align-items: center; gap: var(--spacing-md) }
    .row__text { display: grid; flex: 1; gap: var(--spacing-sm) }
  `,
})
export class SkeletonExamples {}

@Component({
  imports: [ButtonComponent, ExampleComponent, SpinnerComponent],
  template: `
    <app-ds-example heading="Inline" note="Any diameter. With color inherit it takes the color of the text around it.">
      <lib-spinner [diameter]="24" [strokeWidth]="3" label="Loading, small" />
      <lib-spinner />
      <span class="inherit"><lib-spinner color="inherit" [diameter]="24" [strokeWidth]="3" label="Loading, in the text's color" /></span>
    </app-ds-example>
    <app-ds-example heading="Overlay" note="Covers the whole window. This one goes away after two seconds.">
      <lib-button variant="secondary" [disabled]="covering()" (buttonClick)="cover()">Show overlay</lib-button>
      @if (covering()) {
        <lib-spinner type="overlay" />
      }
    </app-ds-example>
  `,
  styles: '.inherit { color: var(--error-color) }',
})
export class SpinnerExamples {
  readonly covering = signal(false);

  cover(): void {
    this.covering.set(true);
    setTimeout(() => this.covering.set(false), 2000);
  }
}

@Component({
  imports: [ButtonComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Variants" note="Shown at the top right. An error stays until it is dismissed, the others leave after 4 seconds.">
      <lib-button variant="secondary" (buttonClick)="toast.success('Lesson updated')">Success</lib-button>
      <lib-button variant="secondary" (buttonClick)="toast.error('Could not save the note.')">Error</lib-button>
      <lib-button variant="secondary" (buttonClick)="toast.info('This was removed.')">Info</lib-button>
      <lib-button variant="secondary" (buttonClick)="toast.warning('Photos are still uploading.')">Warning</lib-button>
    </app-ds-example>
    <app-ds-example heading="With an action" note="Stays 6 seconds, so there is time to press it.">
      <lib-button variant="secondary" (buttonClick)="toast.success('Request rejected', undo)">Reject with undo</lib-button>
    </app-ds-example>
  `,
})
export class ToastExamples {
  readonly toast = inject(ToastService);
  readonly undo = { label: 'Undo', run: () => this.toast.info('The request is back.') };
}
