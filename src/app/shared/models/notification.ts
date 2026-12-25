export type NotificationKind = 'NOTIFICATION' | 'ANNOUNCEMENT';

export type NotificationType =
  | 'ENROLLMENT_REQUESTED'
  | 'ENROLLMENT_APPROVED'
  | 'SUBMISSION_HANDED_IN'
  | 'SUBMISSION_APPROVED'
  | 'REVISION_REQUESTED'
  | 'ANSWERS_REVIEWED'
  | 'LESSON_REVIEWED'
  | 'BILL_DUE';

export interface NotificationActor {
  id: string;
  name: string;
}

export interface NotificationParams {
  courseTitle?: string;
  lessonTitle?: string;
  exerciseTitle?: string;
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
