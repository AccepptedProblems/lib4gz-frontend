import { notificationIcon, notificationLine } from './notification-text';
import { NotificationItem, NotificationType } from '../../../shared/models';

const people = (...names: string[]) => names.map((name, i) => ({ id: `usr_${i}`, name }));

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'ntf_1', kind: 'NOTIFICATION', type: 'SUBMISSION_HANDED_IN', courseId: 'crs_1', lessonId: 'les_1',
  actors: people('An'), actorCount: 1,
  params: { courseTitle: 'Course', lessonTitle: 'Lesson', exerciseTitle: 'Exercise' },
  title: null, body: null, link: null, at: 0, read: false, ...over,
});

describe('notificationLine', () => {
  const MINE = '/course/crs_1/lesson/les_1/exercises';
  const cases: [NotificationType, string, string | null][] = [
    ['ENROLLMENT_REQUESTED', 'An asked to join Course.', '/course/crs_1/manage/enrollment'],
    ['ENROLLMENT_APPROVED', 'You joined Course.', '/course/crs_1'],
    ['SUBMISSION_HANDED_IN', 'An handed in work for Lesson.', '/course/crs_1/manage/submissions/lesson/les_1'],
    ['SUBMISSION_APPROVED', 'Your work for Exercise was approved.', MINE],
    ['REVISION_REQUESTED', 'An asked you to revise Exercise.', MINE],
    ['ANSWERS_REVIEWED', 'An reviewed your answers in Lesson.', MINE],
    ['LESSON_REVIEWED', 'An wrote a review of your work in Lesson.', MINE],
    ['BILL_DUE', 'You have a new notification.', null],
  ];

  for (const [type, text, route] of cases) {
    it(`words and links ${type}`, () => {
      expect(notificationLine(item({ type }))).toEqual({ title: null, text, route, url: null });
    });
  }

  // Literal on purpose: the submissions tab shows a student nothing, the marks and the review are on this one.
  it('sends each of the four student lines to the exercises tab', () => {
    const types: NotificationType[] = ['SUBMISSION_APPROVED', 'REVISION_REQUESTED', 'ANSWERS_REVIEWED', 'LESSON_REVIEWED'];
    for (const type of types) {
      expect(notificationLine(item({ type })).route).withContext(type).toBe('/course/crs_1/lesson/les_1/exercises');
    }
  });

  it('words a type it does not know plainly, with nowhere to go', () => {
    expect(notificationLine(item({ type: 'SOMETHING_NEW' as NotificationType })))
      .toEqual({ title: null, text: 'You have a new notification.', route: null, url: null });
  });

  it('names one or two people and counts the rest', () => {
    const said = (actorCount: number, ...names: string[]) =>
      notificationLine(item({ actors: people(...names), actorCount })).text;
    expect(said(1, 'An')).toBe('An handed in work for Lesson.');
    expect(said(2, 'An', 'Binh')).toBe('An and Binh handed in work for Lesson.');
    expect(said(3, 'An', 'Binh')).toBe('An, Binh and 1 other handed in work for Lesson.');
    expect(said(30, 'An', 'Binh')).toBe('An, Binh and 28 others handed in work for Lesson.');
  });

  const lacking: [string, Partial<NotificationItem>][] = [
    ['a null courseId', { courseId: null }],
    ['a null lessonId on a type whose link needs it', { lessonId: null }],
    ['a missing title', { params: { courseTitle: 'Course' } }],
    ['no actors on a type that names people', { actors: [], actorCount: 0 }],
  ];

  for (const [what, over] of lacking) {
    it(`words ${what} plainly, with nowhere to go`, () => {
      expect(notificationLine(item(over)))
        .toEqual({ title: null, text: 'You have a new notification.', route: null, url: null });
    });
  }

  it('gives an announcement its own title, text and link', () => {
    const announcement = { kind: 'ANNOUNCEMENT', type: null, title: 'New', body: 'Text' } as const;
    expect(notificationLine(item({ ...announcement, link: 'https://example.test/notes' })))
      .toEqual({ title: 'New', text: 'Text', route: null, url: 'https://example.test/notes' });
    expect(notificationLine(item(announcement)).url).toBeNull();
  });

  it('gives each type its own icon, an announcement the megaphone and anything else the bell', () => {
    const types: NotificationType[] = ['ENROLLMENT_REQUESTED', 'ENROLLMENT_APPROVED', 'SUBMISSION_HANDED_IN',
      'SUBMISSION_APPROVED', 'REVISION_REQUESTED', 'ANSWERS_REVIEWED', 'LESSON_REVIEWED'];
    const icons = types.map(type => notificationIcon(item({ type })));
    expect(icons).toEqual(['person_add', 'how_to_reg', 'assignment_turned_in', 'task_alt', 'edit_note', 'fact_check',
      'rate_review']);
    expect(notificationIcon(item({ kind: 'ANNOUNCEMENT', type: null }))).toBe('campaign');
    expect(notificationIcon(item({ type: 'BILL_DUE' }))).toBe('notifications');
    expect(notificationIcon(item({ type: 'LATER_TYPE' as NotificationType }))).toBe('notifications');
  });
});
