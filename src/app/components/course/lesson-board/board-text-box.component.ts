import { AfterViewInit, Component, ElementRef, HostListener, effect, inject, input, model, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, debounce, of, switchMap, timer } from 'rxjs';
import { BoardService } from '../../../services';
import { AvatarComponent, TextareaComponent } from '../../../shared/components';
import { BoardPerson } from '../../../shared/models';
import { ATTACHMENT_MESSAGES } from '../../../shared/utils/attachment-limits';
import { mayStartTag } from './mention-text';
import { PictureDraft } from './picture-draft';
import { TextFormat, hasFormat, toggleFormat } from './text-format';
import { placeOf } from './selection-place';

const ASK_AFTER_MS = 200;
/** An `@`, then what is typed of the name up to the caret. Names hold spaces. */
const TYPED = /@((?:[^\s@][^@\n]{0,30})?)$/;
let boxes = 0;

/** On a Mac, Ctrl+B moves the caret. */
const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);
const shortcut = (key: string) => (MAC ? ` (⌘${key})` : ` (Ctrl+${key})`);
const TOOLS: { format: TextFormat; icon: string; label: string; keys?: string }[] = [
  { format: 'bold', icon: 'format_bold', label: 'Bold', keys: 'B' },
  { format: 'italic', icon: 'format_italic', label: 'Italic', keys: 'I' },
  { format: 'strike', icon: 'format_strikethrough', label: 'Strikethrough' },
  { format: 'quote', icon: 'format_quote', label: 'Quote' },
  { format: 'code', icon: 'code', label: 'Code' },
];

/** The height of the bar, with a mouse and on touch: its styles. */
const BAR_HEIGHT = 46;
const BAR_HEIGHT_TOUCH = 54;

/** The formatting bar: where it stands in the field, and the formats of the text selected. */
interface Toolbar {
  x: number;
  y: number;
  on: TextFormat[];
}

/**
 * A text box where `@` lists the people of the course, a selection brings the formatting bar, and an icon
 * adds pictures. It shows names; see `mention-text.ts`.
 */
@Component({
  selector: 'app-board-text-box',
  imports: [AvatarComponent, TextareaComponent],
  template: `
    <div class="box" (input)="follow($event)" (click)="follow($event)" (keydown)="onKey($event)">
      <div
        #field
        class="field"
        (pointerdown)="onPress($event)"
        (compositionstart)="composing = true; toolbar.set(null)"
        (compositionend)="composing = false"
        (focusin)="placeToolbar()"
        (focusout)="onLeave($event)"
      >
        <lib-textarea
          [value]="value()"
          (valueChange)="value.set($event)"
          [placeholder]="placeholder()"
          [ariaLabel]="ariaLabel()"
          [minRows]="minRows()"
          [maxRows]="8"
        />
        @if (toolbar(); as bar) {
          <div
            class="tools"
            role="toolbar"
            aria-label="Text format"
            [style.--x.px]="bar.x"
            [style.top.px]="bar.y"
          >
            @for (tool of tools; track tool.format) {
              <button
                type="button"
                class="tool"
                [attr.data-format]="tool.format"
                [attr.aria-label]="tool.label"
                [attr.aria-pressed]="bar.on.includes(tool.format)"
                [title]="tool.title"
                (pointerdown)="$event.preventDefault()"
                (click)="format(tool.format)"
              >
                <span class="material-icons" aria-hidden="true">{{ tool.icon }}</span>
              </button>
            }
          </div>
        }
        <!-- Not disabled at the limit: the button must still say why. -->
        <button
          type="button"
          class="add-pictures"
          aria-label="Add pictures"
          [attr.aria-disabled]="pictures().full()"
          [attr.aria-description]="pictures().full() ? limit : null"
          [title]="pictures().full() ? limit : 'Add pictures'"
          [disabled]="saving()"
          (pointerdown)="$event.preventDefault()"
          (click)="pictures().full() || picker.click()"
        >
          <span class="material-icons" aria-hidden="true">add_a_photo</span>
        </button>
        <input
          #picker
          class="picker"
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          (change)="onPicked($event)"
          (cancel)="focus()"
        />
      </div>
      @if (matches().length) {
        <ul #list class="people" role="listbox" aria-label="People to tag" [id]="listId">
          @for (person of matches(); track person.id; let i = $index) {
            <li
              class="people__item"
              role="option"
              [id]="listId + '-' + i"
              [class.people__item--active]="active() === i"
              [attr.aria-selected]="active() === i"
              (pointerdown)="$event.preventDefault()"
              (click)="pick(person); $event.stopPropagation()"
            >
              <lib-avatar size="sm" [src]="person.avatarUrl" [name]="person.name" />
              <span class="text-body-medium">{{ person.name }}</span>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .field {
      position: relative;
      /* Room for the picture button. */
      --textarea-padding-end: 56px;
    }

    /* A wide scrollbar would run under the picture button. */
    .field ::ng-deep textarea { scrollbar-width: thin }

    .add-pictures {
      position: absolute;
      right: 12px;
      bottom: 8px;
      width: 36px;
      height: 36px;
      min-height: 0;
      padding: 0;
      border-radius: var(--radius-full);
      background: none;
      color: var(--text-secondary-color);

      &:hover:not(:disabled) { background: var(--surface-hover); transform: none }

      &[aria-disabled='true'],
      &[aria-disabled='true']:hover { background: none; opacity: var(--opacity-disabled); cursor: not-allowed }

      .material-icons { font-size: 22px }
    }

    .picker { display: none }

    .tools {
      --tool: 36px;
      --width: calc(5 * var(--tool) + 2 * var(--spacing-xs) + 2px);
      position: absolute;
      z-index: 2;
      left: clamp(0px, calc(var(--x) - var(--width) / 2), calc(100% - var(--width)));
      display: flex;
      box-sizing: border-box;
      width: var(--width);
      padding: var(--spacing-xs);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--neutral-color-0);
      box-shadow: var(--shadow-lg);
    }

    .tool {
      width: var(--tool);
      height: var(--tool);
      min-height: 0;
      padding: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-primary-color);

      &:hover:not(:disabled) { background: var(--surface-hover); transform: none }

      &[aria-pressed='true'],
      &[aria-pressed='true']:hover:not(:disabled) { background: var(--primary-color-100); color: var(--primary-color-800) }

      .material-icons { font-size: 20px }
    }

    @media (hover: none) {
      .add-pictures { right: 6px; bottom: 6px; width: 44px; height: 44px }
      .tools { --tool: 44px }
    }

    .people {
      margin: var(--spacing-xs) 0 0;
      padding: var(--spacing-xs);
      list-style: none;
      max-height: 232px;
      overflow-y: auto;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--neutral-color-0);
      box-shadow: var(--shadow-lg);
    }

    .people__item {
      display: flex;
      align-items: center;
      gap: var(--spacing-sm);
      min-height: 40px;
      padding: var(--spacing-xs) var(--spacing-sm);
      border-radius: var(--radius-sm);
      overflow-wrap: anywhere;
      cursor: pointer;

      &:hover, &--active { background: var(--surface-hover) }
    }
  `,
})
export class BoardTextBoxComponent implements AfterViewInit {
  private readonly boardService = inject(BoardService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** As shown: `@Name`, never a token. */
  value = model.required<string>();
  /** The people picked, whose `@Name` becomes a token on save. */
  people = model<BoardPerson[]>([]);
  /** Where the picture button puts what is picked; `app-board-pictures` shows them. */
  pictures = input.required<PictureDraft>();
  lessonId = input.required<string>();
  /** The text is on its way to the server: no picture may be added. */
  saving = input(false);
  placeholder = input('');
  ariaLabel = input('');
  minRows = input(3);

  protected readonly listId = `board-people-${boxes++}`;
  protected readonly matches = signal<BoardPerson[]>([]);
  protected readonly active = signal(0);
  protected readonly limit = ATTACHMENT_MESSAGES.tooManyBoard;
  protected readonly tools = TOOLS.map(tool => ({ ...tool, title: tool.label + (tool.keys ? shortcut(tool.keys) : '') }));
  protected readonly toolbar = signal<Toolbar | null>(null);
  protected composing = false;
  /** A press in the text may still be selecting. */
  private pressing = false;
  /** The selection whose bar was closed with Esc. */
  private refused = '';
  /** The change under way is a format, not typing: it asks for no people. */
  private formatting = false;
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** The `@` the caret is after, and what was typed behind it. */
  private typed: { at: number; query: string } | null = null;
  /** What `matches` answers; a key picks only while it is still what is typed. */
  private answered = '';
  /** The `@` whose list was closed with Esc. */
  private dismissed = -1;
  private readonly ask$ = new Subject<string | null>();

  constructor() {
    // `null` drops the question waiting and the answer on its way.
    this.ask$
      .pipe(
        debounce(query => (query === null ? of(0) : timer(ASK_AFTER_MS))),
        switchMap(query => query === null ? EMPTY : this.boardService.people(this.lessonId(), query).pipe(
          catchError(() => EMPTY),
          switchMap(people => of({ query, people })),
        )),
        takeUntilDestroyed(),
      )
      .subscribe(({ query, people }) => {
        // The keyboard left the box before the answer came.
        if (!this.host.nativeElement.contains(document.activeElement)) return;
        // Meanwhile text was selected: the list belongs to a caret.
        const area = this.area()!;
        if (area.selectionStart !== area.selectionEnd) return;
        this.answered = query;
        this.active.set(0);
        this.matches.set(people);
      });
    effect(() => this.list()?.nativeElement.scrollIntoView({ block: 'nearest' }));
    effect(() => this.describe(this.matches().length, this.active()));
  }

  ngAfterViewInit(): void {
    this.describe(this.matches().length, this.active());
    // A scroll does not bubble to the field.
    this.area()?.addEventListener('scroll', () => this.placeToolbar());
  }

  private names(): string[] {
    return this.people().map(person => person.name);
  }

  private area(): HTMLTextAreaElement | null {
    return this.host.nativeElement.querySelector('textarea');
  }

  /** The textarea is `lib-textarea`'s own, so what it says of the list is set on it here. */
  private describe(count: number, active: number): void {
    const area = this.area();
    if (!area) return;
    area.setAttribute('aria-autocomplete', 'list');
    area.setAttribute('aria-expanded', String(count > 0));
    if (count) {
      area.setAttribute('aria-controls', this.listId);
      area.setAttribute('aria-activedescendant', `${this.listId}-${active}`);
    } else {
      area.removeAttribute('aria-controls');
      area.removeAttribute('aria-activedescendant');
    }
  }

  focus(): void {
    this.area()?.focus();
  }

  focusAtEnd(): void {
    const area = this.area();
    area?.setSelectionRange(area.value.length, area.value.length);
    area?.focus();
  }

  /** Reads the file box, then clears it so the same file can be picked again. */
  protected onPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.pictures().add(this.lessonId(), files);
    this.focus();
  }

  protected onPress(event: Event): void {
    if (event.target !== this.area()) return;
    this.pressing = true;
    this.toolbar.set(null);
  }

  @HostListener('document:pointerup')
  @HostListener('document:pointercancel')
  onRelease(): void {
    if (!this.pressing) return;
    this.pressing = false;
    this.placeToolbar();
  }

  protected onLeave(event: FocusEvent): void {
    const to = event.relatedTarget as HTMLElement | null;
    if (!to?.closest('.tools') || !this.field().nativeElement.contains(to)) this.toolbar.set(null);
  }

  /** Shows the formatting bar at the text selected, or takes it away. */
  @HostListener('document:selectionchange')
  @HostListener('window:resize')
  placeToolbar(): void {
    const area = this.area();
    const field = this.field().nativeElement;
    // The bar's own buttons hold the focus while it is used by key.
    const here = !!area && (document.activeElement === area || !!document.activeElement?.closest('.tools') && field.contains(document.activeElement));
    const selection = here ? `${area.selectionStart} ${area.selectionEnd} ${area.value}` : '';
    if (selection !== this.refused) this.refused = '';
    if (!here || this.pressing || this.composing || this.formatting || this.refused
      || !area.value.slice(area.selectionStart, area.selectionEnd).trim()) {
      if (this.toolbar()) this.toolbar.set(null);
      return;
    }
    // The list of people belongs to a caret.
    if (this.typed) this.close();
    const selected = { text: area.value, start: area.selectionStart, end: area.selectionEnd };
    const touch = matchMedia('(hover: none)').matches;
    this.toolbar.set({
      ...placeOf(area, field, touch ? BAR_HEIGHT_TOUCH : BAR_HEIGHT, touch),
      on: TOOLS.map(tool => tool.format).filter(format => hasFormat(selected, format, this.names())),
    });
  }

  /** Changes only what differs, as typing does, so the browser can undo it. */
  protected format(format: TextFormat): void {
    const area = this.area()!;
    const text = area.value;
    const next = toggleFormat({ text, start: area.selectionStart, end: area.selectionEnd }, format, this.names());
    if (next.text === text) return;
    this.close();
    let from = 0;
    while (from < text.length && text[from] === next.text[from]) from++;
    let kept = 0;
    while (kept < Math.min(text.length, next.text.length) - from && text.at(-1 - kept) === next.text.at(-1 - kept)) kept++;
    const added = next.text.slice(from, next.text.length - kept);

    this.formatting = true;
    area.focus({ preventScroll: true });
    area.setSelectionRange(from, text.length - kept);
    // Deprecated, and still the one way that keeps undo in a textarea. It fires `input` itself.
    document.execCommand(added ? 'insertText' : 'delete', false, added);
    if (area.value !== next.text) {
      area.setRangeText(next.text, 0, area.value.length, 'end');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    area.setSelectionRange(next.start, next.end);
    this.formatting = false;
    this.placeToolbar();
  }

  /** Reads what stands before the caret after a keystroke or a click in the text. */
  protected follow(event: Event): void {
    const area = event.target as HTMLTextAreaElement;
    if (area.tagName !== 'TEXTAREA' || this.formatting) return;
    const before = area.value.slice(0, area.selectionStart);
    let match = area.selectionStart === area.selectionEnd ? TYPED.exec(before) : null;
    const at = match ? before.length - match[1].length - 1 : -1;
    if (match && !mayStartTag(area.value, at)) match = null;
    // A name already picked and typed past is done.
    const done = !!match && this.people().some(p => match[1].startsWith(`${p.name} `));
    if (at !== this.dismissed) this.dismissed = -1;
    const typed = match && !done && at !== this.dismissed ? { at, query: match[1] } : null;
    if (typed?.query === this.typed?.query && typed?.at === this.typed?.at) return;
    this.typed = typed;
    this.ask$.next(null);
    if (typed) this.ask$.next(typed.query);
    else this.matches.set([]);
  }

  protected onKey(event: KeyboardEvent): void {
    const fresh = this.answered === this.typed?.query;
    // Shift+Tab leaves the box backwards, and Tab while a newer answer is awaited picks nobody: the
    // list goes, or the focus would land on it.
    if (event.key === 'Tab' && (event.shiftKey || !fresh)) this.close();
    // A key of an input method (Vietnamese, Japanese...) is the method's own.
    if (event.isComposing) return;
    if (event.key === 'Escape' && this.toolbar()) {
      const area = this.area()!;
      this.refused = `${area.selectionStart} ${area.selectionEnd} ${area.value}`;
      this.toolbar.set(null);
      this.focus();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const tool = (MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey && !event.shiftKey
      ? TOOLS.find(t => t.keys === event.key.toUpperCase()) : undefined;
    if (tool) {
      event.preventDefault();
      this.format(tool.format);
      return;
    }
    if (!this.typed || !this.matches().length) return;
    const count = this.matches().length;
    if (event.key === 'Escape') {
      this.dismissed = this.typed.at;
      this.close();
    } else if (event.key === 'ArrowDown') {
      this.move(1);
    } else if (event.key === 'ArrowUp') {
      this.move(-1);
    } else if ((event.key === 'Enter' || event.key === 'Tab') && fresh) {
      this.pick(this.matches()[this.active()]);
    } else {
      return;
    }
    // Esc closes the list only: the post and the dialog around it must not hear it.
    event.preventDefault();
    event.stopPropagation();
  }

  private move(step: 1 | -1): void {
    const count = this.matches().length;
    this.active.set((this.active() + step + count) % count);
    this.host.nativeElement.querySelectorAll('.people__item')[this.active()].scrollIntoView({ block: 'nearest' });
  }

  protected pick(person: BoardPerson): void {
    const area = this.area()!;
    const typed = this.typed;
    if (!typed) return;
    const tag = `@${person.name} `;
    const end = typed.at + 1 + typed.query.length;
    area.value = area.value.slice(0, typed.at) + tag + area.value.slice(end);
    area.focus();
    area.setSelectionRange(typed.at + tag.length, typed.at + tag.length);
    if (!this.people().some(p => p.id === person.id)) this.people.update(all => [...all, person]);
    this.value.set(area.value);
    // lib-textarea learns the text from the input event.
    area.dispatchEvent(new Event('input', { bubbles: true }));
    this.close();
  }

  /**
   * Not on blur: the list takes room, and closing it before the click lands would move the button
   * pressed out from under the pointer.
   */
  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: Node): void {
    if (this.typed && !this.host.nativeElement.contains(target)) this.close();
  }

  private close(): void {
    this.typed = null;
    this.ask$.next(null);
    this.matches.set([]);
  }
}
