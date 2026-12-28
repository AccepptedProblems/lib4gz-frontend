export type NotificationKind = 'NOTIFICATION' | 'ANNOUNCEMENT';

export type NotificationType =
  | 'ENROLLMENT_REQUESTED'
  | 'ENROLLMENT_APPROVED'
  | 'SUBMISSION_HANDED_IN'
  | 'SUBMISSION_APPROVED'
  | 'REVISION_REQUESTED'
  | 'ANSWERS_REVIEWED'
  | 'LESSON_REVIEWED'
  | 'BILL_DUE'
  | 'BOARD_NOTE_COMMENTED'
  | 'BOARD_COMMENT_REPLIED'
  | 'BOARD_MENTIONED';

export interface NotificationActor {
  id: string;
  name: string;
}

export interface NotificationParams {
  courseTitle?: string;
  lessonTitle?: string;
  exerciseTitle?: string;
  /** A board line: the note, and the comment behind it unless a tag sits in the note's own text. */
  noteId?: string;
  commentId?: string;
}

/** One line of the bell: a stored notification (`ntf_…`) or a live announcement (`anc_…`). */
export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  /** Null for an announcement. */
  type: NotificationType | null;
  courseId: string | null;
  lessonId: string | null;
  /** At most 2, newest first. */
  actors: NotificationActor[];
  /** Distinct people behind the line; 0 means the app. */
  actorCount: number;
  params: NotificationParams;
  /** Announcement only, as are `body` and `link`. */
  title: string | null;
  body: string | null;
  link: string | null;
  /** Epoch milliseconds. */
  at: number;
  read: boolean;
}

export interface UnseenCount {
  count: number;
}
