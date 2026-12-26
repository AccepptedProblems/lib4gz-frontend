import { AfterViewInit, Component, ElementRef, HostListener, effect, inject, input, model, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, debounce, of, switchMap, timer } from 'rxjs';
import { BoardService } from '../../../services';
import { AvatarComponent, TextareaComponent } from '../../../shared/components';
import { BoardPerson } from '../../../shared/models';
import { mayStartTag } from './mention-text';

const ASK_AFTER_MS = 200;
/** An `@`, then what is typed of the name up to the caret. Names hold spaces. */
const TYPED = /@((?:[^\s@][^@\n]{0,30})?)$/;
let boxes = 0;

/** A text box where `@` lists the people of the course. It shows names; see `mention-text.ts`. */
@Component({
  selector: 'app-board-text-box',
  imports: [AvatarComponent, TextareaComponent],
  template: `
    <div class="box" (input)="follow($event)" (click)="follow($event)" (keydown)="onKey($event)">
      <lib-textarea
        [value]="value()"
        (valueChange)="value.set($event)"
        [placeholder]="placeholder()"
        [ariaLabel]="ariaLabel()"
        [minRows]="minRows()"
        [maxRows]="8"
      />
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
  lessonId = input.required<string>();
  placeholder = input('');
  ariaLabel = input('');
  minRows = input(3);

  protected readonly listId = `board-people-${boxes++}`;
  protected readonly matches = signal<BoardPerson[]>([]);
  protected readonly active = signal(0);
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
        this.answered = query;
        this.active.set(0);
        this.matches.set(people);
      });
    effect(() => this.list()?.nativeElement.scrollIntoView({ block: 'nearest' }));
    effect(() => this.describe(this.matches().length, this.active()));
  }

  ngAfterViewInit(): void {
    this.describe(this.matches().length, this.active());
  }

  /** The textarea is `lib-textarea`'s own, so what it says of the list is set on it here. */
  private describe(count: number, active: number): void {
    const area = this.host.nativeElement.querySelector('textarea');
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
    this.host.nativeElement.querySelector('textarea')?.focus();
  }

  /** Reads what stands before the caret after a keystroke or a click in the text. */
  protected follow(event: Event): void {
    const area = event.target as HTMLTextAreaElement;
    if (area.tagName !== 'TEXTAREA') return;
    const before = area.value.slice(0, area.selectionStart);
    let match = TYPED.exec(before);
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
    if (event.isComposing || !this.typed || !this.matches().length) return;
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
    const area = this.host.nativeElement.querySelector('textarea')!;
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
