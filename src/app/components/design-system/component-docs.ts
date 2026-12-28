import {
  AvatarComponent, BadgeComponent, BreadcrumbComponent, ButtonComponent, CardComponent, CheckboxComponent, ChipComponent, DialogComponent, EmptyStateComponent,
  IconButtonComponent, InputComponent, OtpInputComponent, PageColumnComponent, PhotoViewerComponent, ProgressBarComponent, SelectComponent, SideSheetComponent,
  SidebarToggleComponent, SkeletonComponent, SmallInputComponent, SpinnerComponent, TabsComponent, TextareaComponent, ToastComponent,
} from '../../shared/components';
import { ComponentDoc } from './doc-types';
import { ButtonExamples, IconButtonExamples } from './examples/actions';
import { BadgeExamples, EmptyStateExamples, ProgressBarExamples, SkeletonExamples, SpinnerExamples, ToastExamples } from './examples/communication';
import { CardExamples, DialogExamples, SideSheetExamples } from './examples/containment';
import { AvatarExamples, PageColumnExamples, PhotoViewerExamples } from './examples/media-and-layout';
import { BreadcrumbExamples, SidebarToggleExamples, TabsExamples } from './examples/navigation';
import { CheckboxExamples, ChipExamples, SelectExamples } from './examples/selection';
import { InputExamples, OtpInputExamples, SmallInputExamples, TextareaExamples } from './examples/text-input';

export const COMPONENT_DOCS: ComponentDoc[] = [
  {
    slug: 'button', name: 'Button', group: 'Actions', type: ButtonComponent, examples: ButtonExamples,
    summary: 'Starts an action, such as saving or deleting.',
    usage: `<lib-button variant="primary" size="md" [isLoading]="saving()" (buttonClick)="save()">
  Save
</lib-button>`,
    inputs: [
      { name: 'variant', type: `'primary' | 'secondary' | 'destructive' | 'tertiary'`, default: `'primary'`, use: 'How strong the button looks.' },
      { name: 'size', type: `'sm' | 'md' | 'lg'`, default: `'md'`, use: 'Its height and text size.' },
      { name: 'isLoading', type: 'boolean', default: 'false', use: 'Shows a spinner and ignores presses.' },
      { name: 'disabled', type: 'boolean', default: 'false', use: 'Turns the button off.' },
      { name: 'type', type: `'button' | 'submit' | 'reset'`, default: `'button'`, use: 'Set submit to send a form.' },
      { name: 'routerLink', type: 'string | any[] | null', default: 'null', use: 'An address to go to when pressed.' },
      { name: 'routerState', type: 'Record<string, any> | null', default: 'null', use: 'State passed along with that address.' },
      { name: 'ariaLabel', type: 'string | null', default: 'null', use: 'The name a screen reader says, for a button with only an icon.' },
    ],
    outputs: [{ name: 'buttonClick', type: 'MouseEvent', use: 'It is pressed and is neither off nor loading.' }],
    states: ['Pointer over it: lifts 2 px and darkens. Tertiary gets a tint and does not lift.', 'Focus: the double ring.', 'Disabled: gray and see-through.', 'Loading: gray too, with a spinner in place of the label and the same width.'],
    tokens: ['--button-bg-color', '--button-bg-color-hover', '--button-text-color', '--button-secondary-border-color', '--button-destructive-bg-color', '--button-disabled-bg-color', '--control-height-sm', '--control-height-md', '--control-height-lg', '--control-radius'],
    use: ['One primary button for the main action of a page, sheet or dialog.', 'Secondary beside it, for Cancel, Retry and Load more.', 'Small in rows and toolbars, large on sign-in and invite screens.', 'Set isLoading while the server answers, so a second press does nothing.'],
    avoid: ['For a plain link inside text, use a link.', 'For choosing one of several views, use Tabs.', 'For filtering a list, use Chip.', 'For an icon with no words, use Icon button.'],
    today: ['Secondary is the most used variant, then primary. Tertiary appears for quiet actions such as Mark all as read.', 'Destructive appears once outside dialogs, on the Enrollment page.'],
    keys: [['Enter or Space', 'Presses the button']],
    accessibility: ['It is a native button.', 'aria-busy is true while it loads.', 'With routerLink it is still a button, not a link, so it cannot be opened in a new tab.'],
  },
  {
    slug: 'icon-button', name: 'Icon button', group: 'Actions', type: IconButtonComponent, examples: IconButtonExamples,
    summary: 'A button that is only an icon, for rows and toolbars.',
    usage: `<button lib-icon-button icon="delete" variant="danger"
  [label]="'Delete quiz: ' + quiz.title" (click)="askDelete(quiz)"></button>`,
    inputs: [
      { name: 'icon', type: 'string', use: 'A Material Icons name.' },
      { name: 'label', type: 'string', use: 'What a screen reader says. Name the thing it acts on.' },
      { name: 'variant', type: `'default' | 'danger'`, default: `'default'`, use: 'Danger turns red under the pointer.' },
      { name: 'size', type: `'sm' | 'md' | 'lg'`, default: `'md'`, use: 'Its width and height.' },
    ],
    states: ['Pointer over it: gray, or light red for danger.', 'Focus: the double ring.', 'Disabled: see-through.', 'On a phone every size is 44 px, so a finger can hit it.'],
    tokens: ['--control-height-sm', '--control-height-md', '--control-height-lg', '--control-radius', '--text-secondary-color', '--surface-hover', '--surface-error-subtle', '--error-text-color'],
    use: ['For edit, delete, close and back beside the thing they act on.', 'Add a title too, when the icon alone may not be clear.'],
    avoid: ['For the main action of a page, use Button with words.'],
    today: ['Used in the rows of every teacher list and editor.'],
    keys: [['Enter or Space', 'Presses the button']],
    accessibility: ['It is an attribute on a native button, so click, disabled and title work as usual.', 'The label is required, and the icon\'s own name is hidden from screen readers.'],
  },
  {
    slug: 'input', name: 'Input', group: 'Text input', type: InputComponent, examples: InputExamples,
    summary: 'One line of text, with a label that stays visible.',
    usage: `<lib-input label="Email" type="email" formControlName="email" [error]="emailError()" />`,
    inputs: [
      { name: 'label', type: 'string', use: 'The name of the field.' },
      { name: 'type', type: `'text' | 'email' | 'password' | 'number' | 'tel' | 'url'`, default: `'text'`, use: 'What is typed. A phone picks its keyboard from it.' },
      { name: 'size', type: `'normal' | 'small'`, default: `'normal'`, use: 'Its height.' },
      { name: 'error', type: 'string | null', default: 'null', use: 'Text under the field, and a red edge.' },
      { name: 'required', type: 'boolean', default: 'false', use: 'Adds a star to the label.' },
      { name: 'disabled', type: 'boolean', default: 'false', use: 'Turns the field off.' },
    ],
    states: ['Empty: the label sits inside.', 'Focused or filled: the label moves to the top edge.', 'Error: red edge, red label, text below.', 'Disabled: see-through.'],
    tokens: ['--input-border-color', '--primary-color', '--error-color', '--neutral-color-7', '--opacity-disabled'],
    use: ['In a form built with Angular forms: it works with formControl and formControlName.', 'When the reader needs to see the field\'s name after typing.'],
    avoid: ['For more than one line, use Textarea.', 'For a one-time code, use OTP input.', 'In a tight row with no label, use Small input.'],
    today: ['Used on sign-in, registration, Profile and the Create Course sheet.'],
    accessibility: ['The label is tied to the field.', 'The error is read out when it appears, and the field points to it.', 'A value is set through Angular forms only. There is no value input.'],
  },
  {
    slug: 'textarea', name: 'Textarea', group: 'Text input', type: TextareaComponent, examples: TextareaExamples,
    summary: 'Several lines of text, in a box that grows with them.',
    usage: `<lib-textarea label="Description" [minRows]="3"
  [value]="text()" (valueChange)="text.set($event)" />`,
    inputs: [
      { name: 'label', type: 'string', default: `''`, use: 'The name of the field.' },
      { name: 'placeholder', type: 'string', default: `''`, use: 'A hint. With a label it shows only once the label has moved up.' },
      { name: 'value', type: 'string', default: `''`, use: 'The text, when Angular forms are not used.' },
      { name: 'size', type: `'normal' | 'small'`, default: `'normal'`, use: 'Its padding and least height.' },
      { name: 'minRows', type: 'number', default: '3', use: 'Lines shown when empty.' },
      { name: 'maxRows', type: 'number', default: '15', use: 'Lines before it scrolls.' },
      { name: 'error', type: 'string | null', default: 'null', use: 'Text under the box, and a red edge.' },
      { name: 'required', type: 'boolean', default: 'false', use: 'Adds a star to the label.' },
      { name: 'disabled', type: 'boolean', default: 'false', use: 'Turns the box off.' },
      { name: 'ariaLabel', type: 'string', default: `''`, use: 'A name for a box with no visible label.' },
    ],
    outputs: [{ name: 'valueChange', type: 'string', use: 'The text changes.' }],
    states: ['Empty, focused, filled, error and disabled look as they do on Input.', 'Past maxRows a scroll bar appears.'],
    tokens: ['--input-border-color', '--primary-color', '--error-color', '--neutral-color-7', '--opacity-disabled'],
    use: ['For an answer, a comment, a description or a pasted list.', 'With value and valueChange, or with Angular forms.'],
    avoid: ['For one short line, use Input.', 'For a note with bold text and pictures, use the note box of the whiteboard.'],
    today: ['The most used text field: answers, comments, questions, summaries and every Fast Create box.', 'With minRows set to 1 it also serves as a title field that can wrap, in the exercise editor.'],
    accessibility: ['Give it a label or an ariaLabel. With neither it has no name.', 'The error is read out when it appears, and the box points to it.'],
  },
  {
    slug: 'otp-input', name: 'OTP input', group: 'Text input', type: OtpInputComponent, examples: OtpInputExamples,
    summary: 'Six boxes for a code sent by email.',
    usage: `<lib-otp-input [formControl]="code" [error]="error()" (completed)="submit()" />`,
    inputs: [
      { name: 'error', type: 'string | null', default: 'null', use: 'Text under the boxes, and red edges.' },
      { name: 'disabled', type: 'boolean', default: 'false', use: 'Turns the boxes off.' },
    ],
    outputs: [{ name: 'completed', type: 'string', use: 'All six boxes hold a digit.' }],
    states: ['Focus: the double ring on one box.', 'Error: red edges and text below.', 'Disabled: gray.'],
    tokens: ['--input-border-color', '--input-border-color-focus', '--error-color', '--radius-md', '--focus-ring-color'],
    use: ['For a six-digit code that someone copies from an email.'],
    avoid: ['For a code with letters or another length: it takes six digits and nothing else.'],
    today: ['Used once, in the dialog that checks an email address.'],
    keys: [['Digit', 'Fills the box and moves on'], ['Backspace', 'Clears the box, or the one before it'], ['Left, Right', 'Moves between boxes'], ['Paste', 'Spreads the code over the boxes']],
    accessibility: ['The boxes form a group named One-time code, and each says which digit it is.', 'A phone can offer the code from a message.'],
  },
  {
    slug: 'small-input', name: 'Small input', group: 'Text input', type: SmallInputComponent, examples: SmallInputExamples,
    summary: 'A plain, short field for a tight row.',
    usage: `<input lib-small-input type="text" placeholder="Answer option" aria-label="Answer option" />`,
    states: ['Focus: dark edge, and the double ring.', 'Disabled: see-through.'],
    tokens: ['--control-height-md', '--control-radius', '--input-border-color', '--input-border-color-focus', '--focus-ring-color'],
    use: ['In a row of answers or settings, where a floating label has no room.', 'Beside a medium button: the two are the same height.'],
    avoid: ['In a normal form, use Input: it brings a label and an error.'],
    today: ['Used for answer options, quiz titles and seconds in the teacher\'s editors, and to rename modules and lessons.'],
    accessibility: ['It is an attribute on a native input.', 'It has no label of its own. Add a label element or an aria-label.'],
  },
  {
    slug: 'chip', name: 'Chip', group: 'Selection', type: ChipComponent, examples: ChipExamples,
    summary: 'Narrows a list to one status.',
    usage: `<div role="listbox" aria-label="Filter by status">
  <lib-chip label="Pending" value="PENDING" variant="warning" [count]="3"
    [selected]="filter() === 'PENDING'" (chipClick)="filter.set($event)" />
</div>`,
    inputs: [
      { name: 'label', type: 'string', use: 'The words on the chip.' },
      { name: 'value', type: 'string', use: 'What chipClick sends.' },
      { name: 'selected', type: 'boolean', default: 'false', use: 'Whether it is chosen.' },
      { name: 'variant', type: `'default' | 'success' | 'warning' | 'error' | 'neutral'`, default: `'default'`, use: 'Its color once chosen.' },
      { name: 'count', type: 'number | null', default: 'null', use: 'A number after the label. Zero is not shown.' },
    ],
    outputs: [{ name: 'chipClick', type: 'string', use: 'It is pressed.' }],
    states: ['Not chosen: white, with an edge.', 'Chosen: filled with its variant\'s color.', 'Pointer over it: gray.'],
    tokens: ['--primary-color-100', '--primary-color-700', '--success-text-color', '--warning-text-color', '--surface-hover', '--radius-full'],
    use: ['For a handful of filters over one list.', 'Give a chip the same color as the badge of that status.'],
    avoid: ['For a status that cannot be pressed, use Badge.', 'For switching between two views, use Tabs.'],
    today: ['Used once, to filter members on the Enrollment page.'],
    keys: [['Enter or Space', 'Chooses the chip']],
    accessibility: ['Each chip is an option, so the row around it needs role="listbox" and a name.', 'Arrow keys do not move between chips. Tab does.'],
  },
  {
    slug: 'checkbox', name: 'Checkbox', group: 'Selection', type: CheckboxComponent, examples: CheckboxExamples,
    summary: 'Turns one setting on or off.',
    usage: `<label>
  <input type="checkbox" lib-checkbox [checked]="allowed()" (change)="toggle()" />
  Students can attach photos
</label>`,
    states: ['Off: white with an edge.', 'On: filled with the brand color, and a white tick.', 'Pointer over it: the edge takes the brand color.', 'Focus: the double ring.', 'Disabled: see-through.'],
    tokens: ['--input-border-color', '--primary-color-700', '--radius-sm', '--focus-ring-color', '--opacity-disabled'],
    use: ['For a setting that is on or off by itself.', 'For picking several rows of a list.'],
    avoid: ['For choosing exactly one of several, use radio buttons or Select.'],
    today: ['Used in the exercise editor, and to pick questions in the quiz editor.'],
    keys: [['Space', 'Turns it on or off']],
    accessibility: ['It is an attribute on a native checkbox. Put it inside its label, so pressing the words works too.'],
  },
  {
    slug: 'select', name: 'Select', group: 'Selection', type: SelectComponent, examples: SelectExamples,
    summary: 'Picks one item from a list.',
    usage: `<select lib-select size="small" aria-label="Module" (change)="pick($event)">
  @for (m of modules(); track m.id) {
    <option [value]="m.id" [selected]="m.id === moduleId()">{{ m.title }}</option>
  }
</select>`,
    inputs: [{ name: 'size', type: `'normal' | 'small'`, default: `'normal'`, use: 'Its height, the same as Input\'s.' }],
    states: ['Closed and open. The open list is drawn by the browser.', 'Focus: dark edge, and the double ring.', 'Disabled: see-through.'],
    tokens: ['--control-height-md', '--control-height-lg', '--control-radius', '--surface-default', '--input-border-color', '--input-border-color-focus', '--focus-ring-color'],
    use: ['For one choice out of about five or more.', 'Set selected on the option, not value on the select: the select is bound before its options exist.'],
    avoid: ['For two or three choices that should all be seen, use Tabs, Chip or radio buttons.'],
    today: ['Used in the exercise editor, Game questions, the quiz editor and the Create Course sheet.'],
    keys: [['Space', 'Opens the list'], ['Up, Down', 'Moves through it'], ['A letter', 'Jumps to an item']],
    accessibility: ['It is an attribute on a native select. Give it a label element or an aria-label.'],
  },
  {
    slug: 'badge', name: 'Badge', group: 'Communication', type: BadgeComponent, examples: BadgeExamples,
    summary: 'A short status, in a word or two.',
    usage: `<lib-badge variant="success">Approved</lib-badge>`,
    inputs: [
      { name: 'variant', type: `'primary' | 'success' | 'warning' | 'error' | 'neutral'`, default: `'neutral'`, use: 'Its color.' },
      { name: 'ariaLabel', type: 'string | null', default: 'null', use: 'Words for a screen reader, when the text alone is unclear.' },
    ],
    states: ['None. It cannot be pressed.'],
    tokens: ['--primary-color-700', '--success-text-color', '--warning-text-color', '--neutral-color-7', '--radius-full'],
    use: ['Beside the thing it describes: a hand-in, a member, a question.', 'Keep one color per meaning, on every screen.'],
    avoid: ['For something that can be pressed, use Chip.', 'For a whole sentence, use text.'],
    today: ['Hand-ins: Draft is neutral, Submitted is primary, Approved is success, Needs revision is warning.', 'Members: a teacher is primary, a student is neutral.'],
    accessibility: ['The words carry the meaning. Never leave it to the color alone.'],
  },
  {
    slug: 'empty-state', name: 'Empty state', group: 'Communication', type: EmptyStateComponent, examples: EmptyStateExamples,
    summary: 'Fills a place with nothing to show, and says why.',
    usage: `<lib-empty-state icon="error_outline" tone="error" role="alert" [message]="error()">
  <lib-button variant="secondary" (buttonClick)="load()">Retry</lib-button>
</lib-empty-state>`,
    inputs: [
      { name: 'icon', type: 'string', default: `''`, use: 'A Material Icons name.' },
      { name: 'title', type: 'string', default: `''`, use: 'What is missing.' },
      { name: 'message', type: 'string', default: `''`, use: 'Why, or what to do next.' },
      { name: 'tone', type: `'default' | 'error'`, default: `'default'`, use: 'Error turns the icon red.' },
      { name: 'role', type: 'string | null', default: 'null', use: 'Set alert for an error, so it is read out.' },
      { name: 'ariaLive', type: `'polite' | 'assertive' | null`, default: 'null', use: 'When a change is read out.' },
    ],
    states: ['Default and error.'],
    tokens: ['--spacing-2xl', '--neutral-color-5', '--error-color', '--text-primary-color', '--text-secondary-color'],
    use: ['For an empty list, a failed load, or a page someone may not see.', 'Put the next step inside it as a button, when there is one.'],
    avoid: ['While data is still loading, use Skeleton.', 'For the result of an action, use Toast.'],
    today: ['Failed loads use error_outline, the error tone and a Retry button.', 'Retry is primary on some screens and secondary on others.'],
    accessibility: ['Set role="alert" when it replaces content after a failure.', 'The icon is hidden from screen readers.'],
  },
  {
    slug: 'progress-bar', name: 'Progress bar', group: 'Communication', type: ProgressBarComponent, examples: ProgressBarExamples,
    summary: 'How much of a course is done.',
    usage: `<lib-progress-bar [value]="percent()" [showLabel]="true" />`,
    inputs: [
      { name: 'value', type: 'number', default: '0', use: 'From 0 to 100. Anything outside is brought back in.' },
      { name: 'showLabel', type: 'boolean', default: 'false', use: 'Shows the number at the end.' },
      { name: 'variant', type: `'primary' | 'success'`, default: `'primary'`, use: 'The color of the filled part.' },
    ],
    states: ['The filled part slides to a new value.'],
    tokens: ['--primary-color-600', '--success-color', '--neutral-color-2', '--duration-slow', '--radius-full'],
    use: ['For progress that is known and moves slowly, such as lessons completed.'],
    avoid: ['For a wait of unknown length, use Spinner or Skeleton.'],
    today: ['Used on the dashboard\'s course cards and in the course sidebar, always with the number.', 'No screen uses the success variant yet.'],
    accessibility: ['It is a progressbar with its value.', 'It has no name of its own today, so the text beside it must say what it measures.'],
  },
  {
    slug: 'skeleton', name: 'Skeleton', group: 'Communication', type: SkeletonComponent, examples: SkeletonExamples,
    summary: 'Gray shapes where content is about to appear.',
    usage: `<lib-skeleton width="60%" height="20px" />
<lib-skeleton variant="rect" height="80px" />`,
    inputs: [
      { name: 'variant', type: `'text' | 'rect' | 'circle'`, default: `'text'`, use: 'How round the corners are.' },
      { name: 'width', type: 'string', default: `'100%'`, use: 'Any CSS width.' },
      { name: 'height', type: 'string', default: `'16px'`, use: 'Any CSS height.' },
    ],
    states: ['A light band passes over it every 1.5 seconds. With reduced motion it stands still.'],
    tokens: ['--neutral-color-2', '--neutral-color-3', '--radius-sm', '--radius-md', '--radius-full'],
    use: ['While a page or list loads for the first time.', 'In the shape and size of what comes, so nothing jumps.'],
    avoid: ['For a wait inside a button, use the button\'s isLoading.', 'When the layout is not known, use Spinner.'],
    today: ['The usual loading look: dashboard, course frame, lessons, notes and submissions.'],
    accessibility: ['A screen reader gets nothing from it. Put role="status" and an aria-label on the box around the skeletons.'],
  },
  {
    slug: 'spinner', name: 'Spinner', group: 'Communication', type: SpinnerComponent, examples: SpinnerExamples,
    summary: 'Shows that something is happening, for an unknown time.',
    usage: `<lib-spinner [diameter]="24" label="Loading notifications" />`,
    inputs: [
      { name: 'type', type: `'inline' | 'screen' | 'overlay'`, default: `'inline'`, use: 'In the flow, the height of a page, or over the window.' },
      { name: 'diameter', type: 'number', default: '40', use: 'Its size in px.' },
      { name: 'strokeWidth', type: 'number', default: '4', use: 'How thick the line is.' },
      { name: 'color', type: `'primary' | 'inherit'`, default: `'primary'`, use: 'Inherit takes the color of the text around it.' },
      { name: 'label', type: 'string', default: `'Loading'`, use: 'What a screen reader says.' },
    ],
    states: ['It turns until it is removed.'],
    tokens: ['--primary-color', '--z-index-modal'],
    use: ['In a small place: a panel, the foot of a list.', 'Overlay, when nothing on the page may be pressed.'],
    avoid: ['For a page whose shape is known, use Skeleton.', 'In a button, use its isLoading.'],
    today: ['Used on Profile, the invite page, the notification panel and Enrollment.', 'No screen uses overlay yet.'],
    accessibility: ['It is a status with a name. Say what is loading in label.'],
  },
  {
    slug: 'toast', name: 'Toast', group: 'Communication', type: ToastComponent, examples: ToastExamples,
    summary: 'A short message about what just happened.',
    usage: `private readonly toast = inject(ToastService);

this.toast.success('Lesson updated');
this.toast.success('Request rejected', { label: 'Undo', run: () => this.undo() });`,
    methods: [
      { name: 'success', type: 'text, action?', use: 'It worked. Leaves after 4 seconds, or 6 with an action.' },
      { name: 'error', type: 'text, action?', use: 'It failed. Stays until dismissed.' },
      { name: 'info', type: 'text, action?', use: 'Something to know. Leaves by itself.' },
      { name: 'warning', type: 'text, action?', use: 'Something to watch. Leaves by itself.' },
      { name: 'dismiss', type: 'id', use: 'Removes one message.' },
    ],
    states: ['Slides in from the right. New messages go below older ones.', 'Pressing anywhere on it dismisses it.'],
    tokens: ['--surface-primary-subtle', '--surface-success-subtle', '--surface-warning-subtle', '--surface-error-subtle', '--success-text-color', '--warning-text-color', '--error-text-color', '--shadow-md', '--radius-md', '--z-index-toast'],
    use: ['For the result of an action, in the past tense: "Lesson updated".', 'With an action, when it can be undone.'],
    avoid: ['For a wrong field in a form, use that field\'s error.', 'For a page that failed to load, use Empty state.', 'For a question, use Dialog.'],
    today: ['The app draws lib-toast once, in its root. Screens only call ToastService.', 'Errors start with "Could not" on newer screens and "Failed to" on older ones.'],
    accessibility: ['An error is an alert and is read at once. The others wait their turn.', 'The message sits in a live region, so focus stays where it was.'],
  },
  {
    slug: 'card', name: 'Card', group: 'Containment', type: CardComponent, examples: CardExamples,
    summary: 'A surface that holds one subject.',
    usage: `<lib-card variant="outlined" padding="md" [hoverable]="true">...</lib-card>`,
    inputs: [
      { name: 'variant', type: `'elevated' | 'outlined' | 'flat'`, default: `'elevated'`, use: 'Shadow, border, or neither.' },
      { name: 'padding', type: `'none' | 'sm' | 'md' | 'lg'`, default: `'md'`, use: 'The space inside.' },
      { name: 'hoverable', type: 'boolean', default: 'false', use: 'Lifts under the pointer.' },
    ],
    states: ['Pointer over a hoverable card: lifts 2 px with a shadow.', 'Focus: the double ring, if the card can take focus.'],
    tokens: ['--neutral-color-0', '--neutral-color-3', '--shadow-md', '--radius-lg', '--spacing-sm', '--spacing-md', '--spacing-lg'],
    use: ['To group what belongs to one course, game or review.'],
    avoid: ['For a plain list of rows, use lines between them.', 'Never put a card inside a card.'],
    today: ['Used on Games, a lesson\'s exercises and the dashboard while it loads.', 'Screens disagree here. Course cards and notes draw their own surface.'],
    accessibility: ['It is a plain box. A card that can be pressed needs a real link or button inside it.'],
  },
  {
    slug: 'dialog', name: 'Dialog', group: 'Containment', type: DialogComponent, examples: DialogExamples,
    summary: 'Asks a question that must be answered first.',
    usage: `<lib-dialog title="Delete this quiz?" icon="warning" iconClass="warning"
  confirmLabel="Delete" confirmVariant="destructive"
  [open]="asking()" [loading]="deleting()" (confirm)="remove()" (cancel)="asking.set(false)">
  Its 12 questions go with it. This cannot be undone.
</lib-dialog>`,
    inputs: [
      { name: 'open', type: 'boolean', default: 'false', use: 'Whether it shows. The screen owns it.' },
      { name: 'title', type: 'string', default: `''`, use: 'The question.' },
      { name: 'icon', type: 'string', default: `''`, use: 'A Material Icons name before the title.' },
      { name: 'iconClass', type: 'string', default: `''`, use: 'warning or error colors the icon.' },
      { name: 'width', type: 'string', default: `''`, use: 'Another width than 440 px. Never wider than the window.' },
      { name: 'confirmLabel', type: 'string', default: `'Confirm'`, use: 'What the main button says.' },
      { name: 'cancelLabel', type: 'string', default: `'Cancel'`, use: 'What the other button says.' },
      { name: 'confirmVariant', type: `'primary' | 'destructive'`, default: `'primary'`, use: 'Destructive when something is lost.' },
      { name: 'loading', type: 'boolean', default: 'false', use: 'A spinner in the main button.' },
      { name: 'confirmDisabled', type: 'boolean', default: 'false', use: 'Turns the main button off.' },
    ],
    outputs: [
      { name: 'confirm', type: 'void', use: 'The main button is pressed.' },
      { name: 'cancel', type: 'void', use: 'Cancel, Escape, or a press beside the dialog.' },
    ],
    states: ['Opens by sliding up a little. The page behind it goes dark.', 'Loading: the main button waits, Cancel still works.'],
    tokens: ['--neutral-color-0', '--opacity-backdrop', '--shadow-lg', '--radius-md', '--z-index-modal', '--duration-slow'],
    use: ['Before work is lost: delete, leave, discard.', 'Name the action on the button: Delete, Leave, Submit. Never OK.', 'Give the safe answer its own words when they help: Stay, Keep editing.'],
    avoid: ['For a form or a long text, use Side sheet.', 'For news that needs no answer, use Toast.'],
    today: ['Used before deleting something and before leaving unsaved work.', 'Titles come in two styles: "Delete this quiz?" on newer screens, "Delete Exercise" on older ones.'],
    keys: [['Tab', 'Stays inside the dialog'], ['Escape', 'Cancels']],
    accessibility: ['It is a modal dialog named by its title.', 'Focus moves into it when it opens, and back when it closes.'],
  },
  {
    slug: 'side-sheet', name: 'Side sheet', group: 'Containment', type: SideSheetComponent, examples: SideSheetExamples,
    summary: 'A panel from the edge, for a form or details.',
    usage: `<lib-side-sheet title="Create Course" size="md" [open]="creating()" (close)="cancel()">
  ...
  <div sideSheetFooter>
    <lib-button variant="secondary" (buttonClick)="cancel()">Cancel</lib-button>
    <lib-button (buttonClick)="create()">Create</lib-button>
  </div>
</lib-side-sheet>`,
    inputs: [
      { name: 'open', type: 'boolean', default: 'false', use: 'Whether it shows. The screen owns it.' },
      { name: 'title', type: 'string', default: `''`, use: 'Its heading and its name.' },
      { name: 'size', type: `'sm' | 'md' | 'lg'`, default: `'md'`, use: 'Its width. Never more than 92% of the window.' },
      { name: 'position', type: `'start' | 'end'`, default: `'end'`, use: 'The left or the right edge.' },
      { name: 'closeOnBackdrop', type: 'boolean', default: 'true', use: 'Whether a press beside it closes it.' },
    ],
    outputs: [{ name: 'close', type: 'void', use: 'The X, Escape, or a press beside it.' }],
    states: ['Slides in from its edge. The page behind it goes dark.', 'The body scrolls. The heading and footer stay.'],
    tokens: ['--side-sheet-sm', '--side-sheet-md', '--side-sheet-lg', '--surface-page', '--shadow-lg', '--z-index-drawer', '--duration-slow'],
    use: ['For a form, a pasted list or details, when the page behind should stay.', 'Put the buttons in the footer, with the main one last.'],
    avoid: ['For a yes or no question, use Dialog.', 'For work that takes minutes, use a page of its own.'],
    today: ['Used for Create Course, Fast Create, editing a game question and a student\'s hand-ins.', 'On a phone it also holds the list of questions to review.'],
    keys: [['Tab', 'Stays inside the sheet'], ['Escape', 'Closes it']],
    accessibility: ['It is a modal dialog named by its title.', 'Closing does not ask about unsaved work. The screen has to.'],
  },
  {
    slug: 'tabs', name: 'Tabs', group: 'Navigation', type: TabsComponent, examples: TabsExamples,
    summary: 'Switches between views of the same thing.',
    usage: `<lib-tabs ariaLabel="How to review" [tabs]="tabs"
  [activeTab]="view()" (tabChange)="view.set($event)" />
<div role="tabpanel" [id]="'tabpanel-' + view()"
  [attr.aria-labelledby]="'tab-' + view()">...</div>`,
    inputs: [
      { name: 'tabs', type: 'TabItem[]', use: 'Each has an id and a label, and may have an icon, a count, or a link to an address.' },
      { name: 'activeTab', type: 'string', use: 'The id of the chosen tab.' },
      { name: 'ariaLabel', type: 'string', default: `'Tab navigation'`, use: 'What a screen reader calls the row.' },
    ],
    outputs: [{ name: 'tabChange', type: 'string', use: 'A tab is pressed. Sends its id.' }],
    states: ['Chosen: brand color, bolder, a 3 px line below.', 'Pointer over it: gray.'],
    tokens: ['--primary-color', '--primary-color-700', '--text-secondary-color', '--surface-hover'],
    use: ['For two to four views of one lesson or course.', 'Keep the chosen tab in the address, so a reload stays on it.'],
    avoid: ['For filtering one list, use Chip.', 'For moving between pages of the app, use the sidebar.'],
    today: ['Used on the dashboard, a lesson, the exercise attempt, and to review by student or by question.', 'A lesson gives each tab a link, so it can be opened in a new tab.'],
    keys: [['Tab', 'Moves to the chosen tab, then on into the page'], ['Left, Right', 'Moves between tabs'], ['Home, End', 'Moves to the first or last tab'], ['Enter or Space', 'Chooses the tab']],
    accessibility: ['The panel must carry the matching id and label, as in the example.', 'Arrow keys do not move between tabs, which many screen reader users expect.'],
  },
  {
    slug: 'breadcrumb', name: 'Breadcrumb', group: 'Navigation', type: BreadcrumbComponent, examples: BreadcrumbExamples,
    summary: 'Shows where a page sits, and the way back up.',
    usage: `<lib-breadcrumb [items]="[
  { label: 'Reading a story', routerLink: ['/course', id, 'manage', 'material'] },
  { label: 'Edit exercise' },
]" />`,
    inputs: [{ name: 'items', type: 'BreadcrumbItem[]', use: 'Each has a label, and a routerLink and queryParams if it can be opened.' }],
    states: ['Pointer over a link: brand color and underlined.', 'A long name is cut with dots.'],
    tokens: ['--text-secondary-color', '--text-primary-color', '--primary-color-700', '--neutral-color-5'],
    use: ['On a page two or more levels deep that has no sidebar.'],
    avoid: ['Beside a sidebar that already shows the place.'],
    today: ['Used once, above the exercise editor.'],
    accessibility: ['It is a nav named Breadcrumb, and the last step is marked as the current page.'],
  },
  {
    slug: 'sidebar-toggle', name: 'Sidebar toggle', group: 'Navigation', type: SidebarToggleComponent, examples: SidebarToggleExamples,
    summary: 'Opens the sidebar on a small screen.',
    usage: `<lib-sidebar-toggle (pressed)="toggleSidebar()" />
<main class="page-scroll">...</main>`,
    outputs: [{ name: 'pressed', type: 'void', use: 'The button is pressed.' }],
    states: ['Above 768 px it is not there at all.'],
    tokens: ['--text-secondary-color', '--surface-hover', '--radius-md'],
    use: ['In a frame whose sidebar hides on a phone.'],
    avoid: ['For any other menu.'],
    today: ['Used by the course frame, the teacher\'s frame and this design system.'],
    keys: [['Enter or Space', 'Opens the sidebar']],
    accessibility: ['It is named Toggle sidebar.', 'It does not say whether the sidebar is open.'],
  },
  {
    slug: 'avatar', name: 'Avatar', group: 'Media', type: AvatarComponent, examples: AvatarExamples,
    summary: 'A person\'s picture, or their initials.',
    usage: `<lib-avatar size="sm" [src]="user.avatarUrl" [name]="user.name" />`,
    inputs: [
      { name: 'src', type: 'string | null', default: 'null', use: 'The address of the picture.' },
      { name: 'name', type: 'string', default: `''`, use: 'For the initials and the picture\'s text.' },
      { name: 'size', type: `'sm' | 'md' | 'lg'`, default: `'md'`, use: 'How large it is.' },
    ],
    states: ['With a picture, with initials, or with a question mark.'],
    tokens: ['--primary-color-100', '--primary-color-800', '--radius-full'],
    use: ['Beside a person\'s name: small in a line of text, medium in a list, large on their own page.'],
    avoid: ['For a course or a group: it is for people.'],
    today: ['Used in reviews, notes, comments and Profile.'],
    accessibility: ['A picture carries the name as its text.', 'Initials are read as letters, so keep the full name beside them.', 'A picture that fails to load does not fall back to initials.'],
  },
  {
    slug: 'photo-viewer', name: 'Photo viewer', group: 'Media', type: PhotoViewerComponent, examples: PhotoViewerExamples,
    summary: 'One photo at a time, over the whole window.',
    usage: `<lib-photo-viewer [photos]="photos()" [index]="index()" [open]="open()"
  (indexChange)="index.set($event)" (close)="open.set(false)" />`,
    inputs: [
      { name: 'photos', type: 'ViewerPhoto[]', default: '[]', use: 'Each has a url and an alt text.' },
      { name: 'index', type: 'number', default: '0', use: 'Which photo shows. The screen owns it.' },
      { name: 'open', type: 'boolean', default: 'false', use: 'Whether it shows. The screen owns it.' },
    ],
    outputs: [
      { name: 'indexChange', type: 'number', use: 'Another photo is asked for.' },
      { name: 'close', type: 'void', use: 'The X or Escape.' },
    ],
    states: ['With one photo there are no arrows.', 'After the last photo comes the first.'],
    tokens: ['--neutral-color-9', '--neutral-color-0', '--z-index-modal', '--icon-btn-size-lg'],
    use: ['For photos in a hand-in, a note or a comment.'],
    avoid: ['For one decorative picture: show it on the page.'],
    today: ['Used for answers under review, notes, comments and the Hall of notes.'],
    keys: [['Left, Right', 'Moves between photos'], ['Tab', 'Stays inside the viewer'], ['Escape', 'Closes it, and nothing behind it']],
    accessibility: ['It is a modal dialog named Photo viewer.', 'Give every photo an alt text that says what it shows.'],
  },
  {
    slug: 'page-column', name: 'Page column', group: 'Layout', type: PageColumnComponent, examples: PageColumnExamples,
    summary: 'Keeps every page in the middle, at one of four widths.',
    usage: `// in a frame
<lib-page-column><router-outlet /></lib-page-column>

// on a route
{ path: 'profile', data: { pageWidth: 'form' }, ... }`,
    inputs: [{ name: 'bar', type: 'boolean', default: 'false', use: 'Makes it a line of controls above the page, on the same edges.' }],
    states: ['The width comes from the route\'s pageWidth: form, feed, reading, wide or none. A route that names nothing gets wide.', 'pageFill on the route gives the page the full height of its frame.'],
    tokens: ['--page-width-form', '--page-width-feed', '--page-width-reading', '--page-width-wide', '--page-gutter'],
    use: ['Once, in a frame, around its router outlet.', 'Pick a width for a new page on its route.'],
    avoid: ['Inside a page: the frame already has one.'],
    today: ['Used by the bare frame, the course frame and the teacher\'s frame.', 'The design system pages set their own columns, to make room for the list on the right.'],
    accessibility: ['It is a plain box and adds nothing for a screen reader.'],
  },
];
