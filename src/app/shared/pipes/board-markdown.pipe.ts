import { Pipe, PipeTransform } from '@angular/core';
import type { BoardPerson } from '../models/board.model';
import { boardMarkdown } from '../utils/board-markdown';

/**
 * `<div [innerHTML]="note.content | boardMarkdown: note.mentions">`. A plain string, so Angular sanitises it.
 * Not in `index.ts`: from there `markdown-it` would load with every screen that uses `linkify`.
 */
@Pipe({
  name: 'boardMarkdown',
  standalone: true,
})
export class BoardMarkdownPipe implements PipeTransform {
  transform(text: string | null | undefined, mentions: readonly BoardPerson[] | null | undefined): string {
    return text ? boardMarkdown(text, mentions ?? []) : '';
  }
}
