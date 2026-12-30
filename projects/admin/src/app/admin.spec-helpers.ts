import { EnrollmentRole, EnrollmentStatus, UserRole, Visibility } from '@shared/models';
import { Overview, Person, PersonDetail } from './admin-api.service';

export function overviewOf(over: Partial<Overview> = {}): Overview {
  const daily = Array.from({ length: 30 }, (_, i) => ({
    day: new Date(Date.UTC(2026, 10, 29 + i)).toISOString().slice(0, 10), active: i, joined: 1,
  }));
  return {
    users: { total: 1200, active7: 340, active30: 800, new7: 12, new30: 45, blocked: 1 },
    teachers: { total: 20, active7: 9, active30: 14, withCourse: 17 },
    courses: 31, daily, recordedFrom: '2026-12-26', ...over,
  };
}

export function personOf(over: Partial<Person> = {}): Person {
  return {
    id: 'usr_b', name: 'Bình', username: 'binh', email: 'binh@x.com', avatarUrl: null, roles: [UserRole.USER], blocked: false,
    joinedAt: Date.UTC(2026, 10, 2, 5), lastActiveDay: '2026-12-27', coursesJoined: 3, coursesCreated: 0, students: 0, lastCourseAt: null, ...over,
  };
}

export function detailOf(over: Partial<Person> = {}): PersonDetail {
  return {
    user: personOf(over), emailVerified: true, googleConnected: false, activeDays: ['2026-12-26', '2026-12-27'],
    created: [{ id: 'c1', title: 'Physics', visibility: Visibility.PRIVATE, students: 4, lessons: 6, createdAt: 1 }],
    joined: [{ id: 'c2', title: 'English', role: EnrollmentRole.LEARNER, status: EnrollmentStatus.PENDING, requestedAt: 1, lastVisitedAt: null }],
  };
}
