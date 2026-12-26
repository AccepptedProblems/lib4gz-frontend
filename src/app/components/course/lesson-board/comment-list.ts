import { BoardCommentResponse } from '../../../shared/models';

/** Comments oldest first, and the cursor of those before them; null when there are none. */
export interface CommentList {
  items: BoardCommentResponse[];
  cursor: string | null;
}

/** A picture link is kept until it is about to run out, so a reload does not load every picture again. */
function keepLinks(now: BoardCommentResponse, was: BoardCommentResponse | undefined): BoardCommentResponse {
  const same = was
    && was.attachments.map(a => a.id).join() === now.attachments.map(a => a.id).join()
    && was.attachments.every(a => a.urlExpiresAt > Date.now() + 60_000);
  return same ? { ...now, attachments: was.attachments } : now;
}

/**
 * Lays the newest page, oldest first, over what is loaded. The page holds every comment from its
 * first one on, so a loaded one missing there was deleted; earlier ones stay as they are.
 * `keep` are those being edited: they stay whatever the page says.
 */
export function mergeNewest(loaded: CommentList, page: CommentList, keep: ReadonlySet<string> = new Set()): CommentList {
  const known = new Map(loaded.items.map(c => [c.id, c]));
  const fresh = new Set(page.items.map(c => c.id));
  // A reply that has just lost its original says which one is gone, however old it is.
  const deleted = new Set(page.items.filter(c => c.replyToDeleted).map(c => known.get(c.id)?.replyTo?.id));
  // With nothing in common and more before the page, there may be a gap: start again from the page.
  const joined = loaded.items.some(c => fresh.has(c.id));
  const items = loaded.items.filter(c => {
    if (fresh.has(c.id)) return false;
    if (keep.has(c.id)) return true;
    return !!page.cursor && joined && c.createdAt < page.items[0].createdAt && !deleted.has(c.id);
  });
  const earlier = !!page.cursor && items.some(c => c.createdAt < page.items[0].createdAt && !keep.has(c.id));
  return {
    items: [...items, ...page.items.map(c => keepLinks(c, known.get(c.id)))].sort((a, b) => a.createdAt - b.createdAt),
    cursor: earlier ? loaded.cursor : page.cursor,
  };
}

/** Takes a deleted comment out, and turns the quotes of it into "original message deleted". */
export function without(items: BoardCommentResponse[], id: string): BoardCommentResponse[] {
  return items
    .filter(c => c.id !== id)
    .map(c => (c.replyTo?.id === id ? { ...c, replyTo: null, replyToDeleted: true } : c));
}
