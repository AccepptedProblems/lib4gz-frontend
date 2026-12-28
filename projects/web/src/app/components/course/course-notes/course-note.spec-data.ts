import { BoardNoteResponse, CourseNote } from '../../../shared/models';

export function courseNote(id: string, more: Partial<BoardNoteResponse> = {}): CourseNote {
  return {
    lessonTitle: 'Triangles',
    note: {
      id, x: 0, y: 0, tilt: 0, color: 'PINK', author: { id: 'usr_an', name: 'An', avatarUrl: null }, reactionCount: 0,
      commentCount: 0, createdAt: Date.now() - 120_000, lessonId: 'les_1', content: 'Short', mentions: [], attachments: [],
      reactions: [], editedAt: null, canEdit: false, canDelete: false, canMove: false, ...more,
    },
  };
}
