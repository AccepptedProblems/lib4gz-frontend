import { Component, DestroyRef, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { BoardEmoji } from '../../../shared/models';
import { ReactionPresses } from '../lesson-board/reaction-presses';

const HOVER_MS = 400;
const LEAVE_MS = 300;
const HOLD_MS = 450;

/**
 * The bar under a post: the thumb with the number of all reactions, what the host puts beside it, and the
 * faces used most. The six reactions open over the thumb by resting the mouse on it, by holding a finger
 * on it, and by a button that only the keyboard and a screen reader meet.
 */
@Component({
  selector: 'app-feed-reactions',
  templateUrl: './feed-reactions.component.html',
  styleUrl: './feed-reactions.component.scss',
})
export class FeedReactionsComponent extends ReactionPresses {
  protected readonly open = signal(false);
  protected readonly total = computed(() => this.shown().reduce((sum, r) => sum + r.count, 0));
  protected readonly liked = computed(() => this.shown().find(r => r.emoji === 'LIKE')!.mine);
  protected readonly faces = computed(() =>
    this.shown().filter(r => r.count).sort((a, b) => b.count - a.count).slice(0, 3));

  private readonly likes = viewChild.required<ElementRef<HTMLElement>>('likes');
  private readonly more = viewChild.required<ElementRef<HTMLButtonElement>>('more');
  private timer?: ReturnType<typeof setTimeout>;
  /** The finger opened the row, so the click that ends the hold is not a like. */
  private held = false;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  onEnter(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.later(true, HOVER_MS);
  }

  onLeave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.later(false, LEAVE_MS);
  }

  onThumbDown(event: PointerEvent): void {
    this.held = false;
    if (event.pointerType === 'mouse') return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.held = true;
      this.open.set(true);
    }, HOLD_MS);
  }

  /** The finger is up, or the browser took the touch for a scroll. */
  onThumbUp(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') clearTimeout(this.timer);
  }

  /** A held finger must not bring up the browser's own menu. */
  onContextMenu(event: Event): void {
    if (this.held) event.preventDefault();
  }

  onThumb(): void {
    if (this.held) {
      this.held = false;
      return;
    }
    this.close();
    this.toggle('LIKE');
  }

  /** The keyboard's way in: the focus goes to the first reaction once the row is drawn. */
  openByKey(): void {
    this.open.set(true);
    setTimeout(() => this.likes().nativeElement.querySelector<HTMLElement>('.pick__one')?.focus());
  }

  choose(emoji: BoardEmoji, event: MouseEvent): void {
    this.toggle(emoji);
    // Pressed by a key: the button that has the focus goes with the row.
    if (event.detail === 0) this.more().nativeElement.focus({ preventScroll: true });
    this.close();
  }

  onEscape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.close();
    this.more().nativeElement.focus({ preventScroll: true });
  }

  close(): void {
    clearTimeout(this.timer);
    this.open.set(false);
  }

  onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.likes().nativeElement.contains(next)) this.close();
  }

  /** Esc with the focus elsewhere, as when the mouse opened the row: the focus stays where it is. */
  @HostListener('document:keydown.escape')
  onEscapeAnywhere(): void {
    if (this.open()) this.close();
  }

  @HostListener('document:pointerdown', ['$event.target'])
  onPressAnywhere(target: Node): void {
    if (this.open() && !this.likes().nativeElement.contains(target)) this.close();
  }

  private later(open: boolean, ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open.set(open), ms);
  }
}
