import { BoardCommentResponse } from '../../../shared/models';
import { mergeNewest, without } from './comment-list';

function comment(id: number, more: Partial<BoardCommentResponse> = {}): BoardCommentResponse {
  return {
    id: `bcm_${id}`, noteId: 'bnt_1', author: { id: 'usr_a', name: 'An', avatarUrl: null }, content: `c${id}`, mentions: [],
    attachments: [], reactions: [], replyTo: null, replyToDeleted: false, editedAt: null, createdAt: id, canEdit: false,
    canDelete: false, ...more,
  };
}
const ids = (items: BoardCommentResponse[]) => items.map(c => c.createdAt);

describe('comment list', () => {
  it('keeps the earlier ones, takes new ones and drops those the newest page no longer holds', () => {
    const loaded = { items: [1, 2, 3, 4].map(n => comment(n)), cursor: 'c0' };
    const merged = mergeNewest(loaded, { items: [comment(2), comment(4, { content: 'edited' }), comment(5)], cursor: 'c2' });
    expect(ids(merged.items)).toEqual([1, 2, 4, 5]);
    expect(merged.items[2].content).toBe('edited');
    expect(merged.cursor).toBe('c0');
  });

  it('takes a page with nothing before it as the whole list, but keeps the one being edited', () => {
    const loaded = { items: [1, 2, 3].map(n => comment(n)), cursor: null };
    expect(ids(mergeNewest(loaded, { items: [comment(3)], cursor: null }).items)).toEqual([3]);
    expect(ids(mergeNewest(loaded, { items: [comment(3)], cursor: null }, new Set(['bcm_2'])).items)).toEqual([2, 3]);
  });

  it('starts again when nothing loaded is in the page', () => {
    const merged = mergeNewest({ items: [comment(1)], cursor: null }, { items: [comment(90)], cursor: 'c90' });
    expect(ids(merged.items)).toEqual([90]);
    expect(merged.cursor).toBe('c90');
  });

  it('drops an earlier original that a reply says is deleted', () => {
    const reply = { id: 'bcm_1', author: comment(1).author, excerpt: 'c1' };
    const loaded = { items: [comment(1), comment(2), comment(3, { replyTo: reply })], cursor: null };
    const merged = mergeNewest(loaded, { items: [comment(2), comment(3, { replyToDeleted: true })], cursor: 'c2' });
    expect(ids(merged.items)).toEqual([2, 3]);
  });

  it('keeps a picture link until it is about to run out', () => {
    const picture = (url: string, urlExpiresAt: number) => ({ id: 'bat_1', url, urlExpiresAt } as never);
    const later = Date.now() + 3_600_000;
    const next = { items: [comment(1, { attachments: [picture('new', later)] })], cursor: null };
    const kept = (url: string, expires: number) =>
      mergeNewest({ items: [comment(1, { attachments: [picture(url, expires)] })], cursor: null }, next).items[0].attachments[0].url;
    expect(kept('old', later)).toBe('old');
    expect(kept('old', Date.now())).toBe('new');
  });

  it('turns the quotes of a deleted comment into the deleted line', () => {
    const reply = { id: 'bcm_1', author: comment(1).author, excerpt: 'c1' };
    const left = without([comment(1), comment(2, { replyTo: reply })], 'bcm_1');
    expect(left[0]).toEqual(jasmine.objectContaining({ replyTo: null, replyToDeleted: true }));
  });
});
