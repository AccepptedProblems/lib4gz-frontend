import { NotificationItem, NotificationType } from '../../../shared/models';

/** One line as the bell shows it. `route` is a screen of this app, `url` an announcement's own link. */
export interface NotificationLine {
  /** Announcements only. */
  title: string | null;
  text: string;
  route: string | null;
  url: string | null;
}

/** The people behind a line: the two newest by name, the rest counted. */
function who({ actors, actorCount }: NotificationItem): string {
  const names = actors.slice(0, 2).map(a => a.name);
  const rest = actorCount - names.length;
  if (rest > 0) names.push(`${rest} ${rest === 1 ? 'other' : 'others'}`);
  const last = names.pop()!;
  return names.length ? `${names.join(', ')} and ${last}` : last;
}

/** The one place that turns an item into its sentence and where pressing it goes. */
export function notificationLine(item: NotificationItem): NotificationLine {
  if (item.kind === 'ANNOUNCEMENT') {
    return { title: item.title, text: item.body ?? '', route: null, url: item.link || null };
  }

  const { courseTitle, lessonTitle, exerciseTitle, noteId, commentId } = item.params;
  const course = `/course/${item.courseId}`;
  const mine = `${course}/lesson/${item.lessonId}/exercises`;
  const plain: NotificationLine = { title: null, text: 'You have a new notification.', route: null, url: null };
  // `needs` is what the sentence or the route uses besides the course id, which every route has.
  const line = (text: string, route: string, ...needs: unknown[]): NotificationLine =>
    item.courseId && needs.every(Boolean) ? { title: null, text, route, url: null } : plain;
  const people = item.actors.length;
  const board = (did: string) => line(`${who(item)} ${did} in ${lessonTitle}.`,
    `${course}/lesson/${item.lessonId}/summary?note=${noteId}${commentId ? `&comment=${commentId}` : ''}`,
    people, lessonTitle, item.lessonId, noteId);

  switch (item.type) {
    case 'ENROLLMENT_REQUESTED':
      return line(`${who(item)} asked to join ${courseTitle}.`, `${course}/manage/enrollment`, people, courseTitle);
    case 'ENROLLMENT_APPROVED':
      return line(`You joined ${courseTitle}.`, course, courseTitle);
    case 'SUBMISSION_HANDED_IN':
      return line(`${who(item)} handed in work for ${lessonTitle}.`, `${course}/manage/submissions/lesson/${item.lessonId}`,
        people, lessonTitle, item.lessonId);
    case 'SUBMISSION_APPROVED':
      return line(`Your work for ${exerciseTitle} was approved.`, mine, exerciseTitle, item.lessonId);
    case 'REVISION_REQUESTED':
      return line(`${who(item)} asked you to revise ${exerciseTitle}.`, mine, people, exerciseTitle, item.lessonId);
    case 'ANSWERS_REVIEWED':
      return line(`${who(item)} reviewed your answers in ${lessonTitle}.`, mine, people, lessonTitle, item.lessonId);
    case 'LESSON_REVIEWED':
      return line(`${who(item)} wrote a review of your work in ${lessonTitle}.`, mine, people, lessonTitle, item.lessonId);
    case 'BOARD_NOTE_COMMENTED':
      return board('commented on your note');
    case 'BOARD_COMMENT_REPLIED':
      return board('replied to your comment');
    case 'BOARD_MENTIONED':
      return board('mentioned you');
    default:
      // BILL_DUE, and any type this build does not know yet.
      return plain;
  }
}

/** A Material Icons name per type, the outline one where the font has it. BILL_DUE has no sentence yet, so it keeps the bell. */
const ICONS: Partial<Record<NotificationType, string>> = {
  ENROLLMENT_REQUESTED: 'person_add_alt',
  ENROLLMENT_APPROVED: 'how_to_reg',
  SUBMISSION_HANDED_IN: 'assignment_turned_in',
  SUBMISSION_APPROVED: 'task_alt',
  REVISION_REQUESTED: 'edit_note',
  ANSWERS_REVIEWED: 'fact_check',
  LESSON_REVIEWED: 'rate_review',
  BOARD_NOTE_COMMENTED: 'chat_bubble_outline',
  BOARD_COMMENT_REPLIED: 'reply',
  BOARD_MENTIONED: 'alternate_email',
};

/** The icon beside a line: the type's own, a megaphone for an announcement, the bell for anything else. */
export function notificationIcon(item: NotificationItem): string {
  if (item.kind === 'ANNOUNCEMENT') return 'campaign';
  return (item.type && ICONS[item.type]) || 'notifications_none';
}
