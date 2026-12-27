import { Component, signal } from '@angular/core';
import { AvatarComponent, ButtonComponent, PageColumnComponent, PhotoViewerComponent } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

const drawing = (body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">${body}</svg>`)}`;
const PHOTOS = [
  { alt: 'Green hills under a yellow sun', url: drawing('<rect width="640" height="480" fill="#bfe3f5"/><circle cx="480" cy="120" r="56" fill="#f6c445"/><path d="M0 480 210 210 370 380 470 280 640 480Z" fill="#3f8f5b"/>') },
  { alt: 'A boat on the sea', url: drawing('<rect width="640" height="480" fill="#dcefff"/><rect y="320" width="640" height="160" fill="#3a7ca5"/><path d="M200 320H440L400 380H240Z" fill="#8a4b2a"/><path d="M320 120V310H430Z" fill="#fff"/>') },
];

@Component({
  imports: [AvatarComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Sizes">
      <lib-avatar name="Linh Tran" size="sm" data-measure="Small" data-part=".avatar" />
      <lib-avatar name="Minh Pham" size="md" data-measure="Medium" data-part=".avatar" />
      <lib-avatar name="An Nguyen" size="lg" data-measure="Large" data-part=".avatar" />
    </app-ds-example>
    <app-ds-example heading="Picture, initials, no name" note="With no picture it shows up to two initials. With no name either, a question mark.">
      <lib-avatar name="Linh Tran" size="lg" [src]="picture" />
      <lib-avatar name="Linh Tran" size="lg" />
      <lib-avatar size="lg" />
    </app-ds-example>
  `,
})
export class AvatarExamples {
  readonly picture = PHOTOS[0].url;
}

@Component({
  imports: [ButtonComponent, ExampleComponent, PhotoViewerComponent],
  template: `
    <app-ds-example heading="Several photos" note="Fills the window. After the last photo comes the first.">
      <lib-button variant="secondary" (buttonClick)="open.set(true)">View 2 photos</lib-button>
    </app-ds-example>
    <lib-photo-viewer [photos]="photos" [index]="index()" [open]="open()" (indexChange)="index.set($event)" (close)="open.set(false)" />
  `,
})
export class PhotoViewerExamples {
  readonly photos = PHOTOS;
  readonly open = signal(false);
  readonly index = signal(0);
}

@Component({
  imports: [ExampleComponent, PageColumnComponent],
  template: `
    <app-ds-example heading="A live column" note="This page's route names the form width, so this column stops at 560 px and stays in the middle. The dashed line is the column with its gutters." [column]="true">
      <lib-page-column class="column" data-measure="Column"><p class="content">The page's content</p></lib-page-column>
    </app-ds-example>
  `,
  styles: `
    .column { box-sizing: border-box; outline: 1px dashed var(--primary-color-400) }
    .content { margin: 0; padding: var(--spacing-md); border-radius: var(--radius-sm); background: var(--primary-color-100); color: var(--primary-color-800); text-align: center }
  `,
})
export class PageColumnExamples {}
