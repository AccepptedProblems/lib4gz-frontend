import { Component, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputComponent, OtpInputComponent, SmallInputComponent, TextareaComponent } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [ExampleComponent, InputComponent, ReactiveFormsModule],
  template: `
    <app-ds-example heading="Empty and filled" note="The label sits in the field, and moves to its top edge once there is text or focus." [column]="true">
      <lib-input label="Email" type="email" [formControl]="empty" data-measure="Normal" data-part="input" />
      <lib-input label="Full name" [formControl]="filled" [required]="true" />
    </app-ds-example>
    <app-ds-example heading="Small" [column]="true">
      <lib-input label="Username" size="small" [formControl]="small" data-measure="Small" data-part="input" />
    </app-ds-example>
    <app-ds-example heading="Error and disabled" [column]="true">
      <lib-input label="Email" [formControl]="wrong" error="Enter an email address" />
      <lib-input label="Username" [formControl]="off" />
    </app-ds-example>
  `,
})
export class InputExamples {
  readonly empty = new FormControl('');
  readonly filled = new FormControl('Linh Tran');
  readonly small = new FormControl('linh');
  readonly wrong = new FormControl('linh@');
  readonly off = new FormControl({ value: 'linh', disabled: true });
}

@Component({
  imports: [ExampleComponent, TextareaComponent],
  template: `
    <app-ds-example heading="With a label" note="The box grows with its text, up to 15 lines, then scrolls." [column]="true">
      <lib-textarea label="Description" [value]="text()" (valueChange)="text.set($event)" data-measure="Normal" data-part="textarea" />
    </app-ds-example>
    <app-ds-example heading="With a placeholder only" [column]="true">
      <lib-textarea placeholder="Type your answer here..." ariaLabel="Your answer" />
    </app-ds-example>
    <app-ds-example heading="Small" [column]="true">
      <lib-textarea label="Comment for Linh" size="small" [minRows]="2" data-measure="Small, 2 rows" data-part="textarea" />
    </app-ds-example>
    <app-ds-example heading="Error and disabled" [column]="true">
      <lib-textarea label="Question text" [minRows]="1" [required]="true" error="Write the question first" />
      <lib-textarea label="Your answer" [minRows]="1" value="She wants to find her lost boat." [disabled]="true" />
    </app-ds-example>
  `,
})
export class TextareaExamples {
  readonly text = signal('Reading, writing and speaking for grade 6.');
}

@Component({
  imports: [ExampleComponent, OtpInputComponent, ReactiveFormsModule],
  template: `
    <app-ds-example heading="Six digits" note="Type or paste a code. Focus moves to the next box by itself." [column]="true">
      <lib-otp-input [formControl]="code" (completed)="sent.set($event)" data-measure="One box" data-part="input" />
      <p class="result text-body-medium" role="status">{{ sent() ? 'Completed: ' + sent() : 'Not complete yet' }}</p>
    </app-ds-example>
    <app-ds-example heading="Error and disabled" [column]="true">
      <lib-otp-input [formControl]="wrong" error="That code is not right" />
      <lib-otp-input [formControl]="off" />
    </app-ds-example>
  `,
  styles: '.result { margin: 0; text-align: center }',
})
export class OtpInputExamples {
  readonly code = new FormControl('');
  readonly wrong = new FormControl('123456');
  readonly off = new FormControl({ value: '4207', disabled: true });
  readonly sent = signal('');
}

@Component({
  imports: [ExampleComponent, SmallInputComponent],
  template: `
    <app-ds-example heading="Plain field" note="An attribute on a normal input. It has no label and no error text of its own." [column]="true">
      <input lib-small-input type="text" placeholder="Answer option" aria-label="Answer option" data-measure="Small input" />
      <input lib-small-input type="text" value="The old fisherman" aria-label="Answer option" />
      <input lib-small-input type="text" value="The village mayor" aria-label="Answer option" disabled />
    </app-ds-example>
  `,
})
export class SmallInputExamples {}
