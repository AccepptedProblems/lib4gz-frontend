import { Component, DestroyRef, ElementRef, HostListener, inject, input, output, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { QuestionView, shortText } from './fisher-question-form';

export type AddChoice = 'choice' | 'fill' | 'bank' | 'fast';

/** Under this width the list is a strip along the bottom of the screen. */
const NARROW = '(max-width: 768px)';

/**
 * The quiz's questions as small numbered cards. A click chooses one; a drag by the handle, or an
 * arrow key on it, moves one. Add opens a small menu of the three ways to add.
 */
@Component({
  selector: 'app-fisher-question-list',
  imports: [CdkDrag, CdkDragHandle, CdkDropList],
  templateUrl: './fisher-question-list.component.html',
  styleUrl: './fisher-question-list.component.scss',
})
export class FisherQuestionListComponent {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  views = input.required<QuestionView[]>();
  chosen = input<string | null>(null);
  atLimit = input(false);

  choose = output<string>();
  move = output<{ from: number; to: number }>();
  add = output<AddChoice>();

  menuOpen = signal(false);
  narrow = signal(typeof matchMedia === 'function' && matchMedia(NARROW).matches);

  constructor() {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(NARROW);
    const follow = (): void => this.narrow.set(query.matches);
    query.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', follow));
  }

  short(text: string): string {
    return shortText(text, 60);
  }

  dropped(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex !== event.currentIndex) this.move.emit({ from: event.previousIndex, to: event.currentIndex });
  }

  /** Arrow up or left moves a card back one place, down or right forward; focus stays on its handle. */
  moveByKey(event: KeyboardEvent, index: number): void {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const to = index + step;
    if (to < 0 || to >= this.views().length) return;
    const handle = event.target as HTMLElement;
    this.move.emit({ from: index, to });
    setTimeout(() => handle.focus());
  }

  toggleMenu(): void {
    if (!this.atLimit()) this.menuOpen.update(o => !o);
  }

  pick(what: AddChoice): void {
    this.menuOpen.set(false);
    this.add.emit(what);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.menuOpen() && !this.host.nativeElement.querySelector('.add__wrap')?.contains(event.target as Node)) this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    this.host.nativeElement.querySelector<HTMLElement>('.add__toggle')?.focus();
  }
}
