import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { BoardService } from '../../../services';
import { AvatarComponent, PhotoViewerComponent } from '../../../shared/components';
import { BoardEmoji, BoardReaction, CourseNote } from '../../../shared/models';
// From its own file, not the pipes barrel: `markdown-it` stays in the board's chunk.
import { BoardMarkdownPipe } from '../../../shared/pipes/board-markdown.pipe';
import { FeedReactionsComponent } from './feed-reactions.component';
import { feedTime } from './feed-time';
import { isShortText } from './short-text';

/** One note of the Hall of notes, as a post. */
@Component({
  selector: 'app-feed-post',
  imports: [
    DatePipe, RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, AvatarComponent, PhotoViewerComponent, BoardMarkdownPipe,
    FeedReactionsComponent,
  ],
  templateUrl: './feed-post.component.html',
  styleUrl: './feed-post.component.scss',
})
export class FeedPostComponent {
  private readonly boardService = inject(BoardService);

  item = input.required<CourseNote>();
  courseId = input.required<string>();
  /** "1.2", or empty when the course's outline does not name the lesson. */
  lessonNumber = input('');

  /** The note's window with its comments. */
  opened = output<void>();
  edit = output<void>();
  delete = output<void>();
  reacted = output<BoardReaction>();
  reactionFailed = output<HttpErrorResponse>();
  /** A picture did not load: its link may have run out. */
  pictureFailed = output<void>();

  protected readonly note = computed(() => this.item().note);
  protected readonly time = computed(() => feedTime(this.note().createdAt, Date.now()));
  protected readonly panel = computed(() => {
    const { attachments, content, mentions, color } = this.note();
    return !attachments.length && isShortText(content, mentions) ? `var(--board-panel-${color.toLowerCase()})` : null;
  });
  protected readonly photos = computed(() =>
    this.note().attachments.map((a, i) => ({ url: a.url, alt: `Picture ${i + 1}` })));
  protected readonly viewer = signal<number | null>(null);
  protected readonly expanded = signal(false);
  protected readonly cut = signal(false);

  private readonly text = viewChild<ElementRef<HTMLElement>>('text');

  protected readonly send = (emoji: BoardEmoji, mine: boolean) =>
    mine ? this.boardService.react(this.note().id, emoji) : this.boardService.unreact(this.note().id, emoji);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Whether five lines are enough depends on the width, and on the text after an edit.
    afterNextRender(() => {
      const element = this.text()?.nativeElement;
      if (!element) return;
      const measure = () => this.cut.set(!this.expanded() && element.scrollHeight > element.clientHeight + 1);
      const sizes = new ResizeObserver(measure);
      const words = new MutationObserver(measure);
      sizes.observe(element);
      words.observe(element, { childList: true, subtree: true, characterData: true });
      destroyRef.onDestroy(() => {
        sizes.disconnect();
        words.disconnect();
      });
      measure();
    });
  }

  /** The button goes, so the focus moves to the text it opened. */
  expand(): void {
    this.expanded.set(true);
    this.cut.set(false);
    this.text()?.nativeElement.focus({ preventScroll: true });
  }
}
