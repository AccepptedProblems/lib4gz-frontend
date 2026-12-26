import { BoardPerson } from '../../../shared/models';
import { boardMarkdown } from '../../../shared/utils/board-markdown';
import { toDisplay } from '../lesson-board/mention-text';

const SHORT = 130;

/** Whether a note's text is short and plain enough to be shown large on a panel of its colour. */
export function isShortText(content: string, mentions: readonly BoardPerson[]): boolean {
  const text = toDisplay(content, mentions).trim();
  return [...text].length <= SHORT
    && text.split('\n').length <= 2
    && !/<(ul|ol|blockquote|pre|code)\b/.test(boardMarkdown(content, mentions));
}
