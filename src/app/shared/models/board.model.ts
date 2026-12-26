import { AttachmentResponse } from './attachment.model';

export type BoardColor = 'YELLOW' | 'PINK' | 'BLUE' | 'GREEN' | 'ORANGE';
export type BoardEmoji = 'LIKE' | 'LOVE' | 'LAUGH' | 'WOW' | 'SAD' | 'THINK';

/** A person on the board. Never a `UserSummary`: a classmate's email stays on the server. */
export interface BoardPerson {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** What a note shows on the board. `x` and `y` are its centre, in board points. */
export interface BoardNoteFace {
  id: string;
  x: number;
  y: number;
  tilt: number;
  color: BoardColor;
  author: BoardPerson;
  reactionCount: number;
  commentCount: number;
  createdAt: number;
}

export interface BoardResponse {
  width: number;
  height: number;
  noteSize: number;
  gap: number;
  maxNotes: number;
  maxNotesPerPerson: number;
  myNoteCount: number;
  notes: BoardNoteFace[];
}

export interface BoardReaction {
  emoji: BoardEmoji;
  count: number;
  mine: boolean;
  /** At most 20. */
  people: BoardPerson[];
}

export interface BoardNoteResponse extends BoardNoteFace {
  lessonId: string;
  content: string;
  mentions: BoardPerson[];
  attachments: AttachmentResponse[];
  reactions: BoardReaction[];
  editedAt: number | null;
  canEdit: boolean;
  canDelete: boolean;
  canMove: boolean;
}

export interface CreateBoardNoteRequest {
  x: number;
  y: number;
  color: BoardColor;
  content: string;
  attachmentIds: string[];
}

export interface MoveBoardNoteRequest {
  x: number;
  y: number;
}

export interface UpdateBoardNoteRequest {
  content: string;
  color: BoardColor;
  attachmentIds: string[];
}

/** `excerpt` is the first 80 characters of the stored text, tokens and all. */
export interface BoardReplyTo {
  id: string;
  author: BoardPerson;
  excerpt: string;
}

export interface BoardCommentResponse {
  id: string;
  noteId: string;
  author: BoardPerson;
  content: string;
  /** Also the people named in the quoted excerpt. */
  mentions: BoardPerson[];
  attachments: AttachmentResponse[];
  reactions: BoardReaction[];
  replyTo: BoardReplyTo | null;
  replyToDeleted: boolean;
  editedAt: number | null;
  createdAt: number;
  canEdit: boolean;
  canDelete: boolean;
}

export interface CreateBoardCommentRequest {
  content: string;
  replyToId: string | null;
  attachmentIds: string[];
}

export interface UpdateBoardCommentRequest {
  content: string;
  attachmentIds: string[];
}

/** One note in a course's Hall of notes. */
export interface CourseNote {
  note: BoardNoteResponse;
  lessonTitle: string;
}
