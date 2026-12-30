import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env';
import { EnrollmentRole, EnrollmentStatus, UserRole, Visibility } from '@shared/models';

/** A calendar day in Vietnam, `2026-12-28`. */
export type Day = string;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DayCount {
  day: Day;
  active: number;
  joined: number;
}

export interface Overview {
  users: { total: number; active7: number; active30: number; new7: number; new30: number; blocked: number };
  teachers: { total: number; active7: number; active30: number; withCourse: number };
  courses: number;
  daily: DayCount[];
  /** Days before this one were rebuilt from older data and miss people. Null while no day is recorded yet. */
  recordedFrom: Day | null;
}

export interface Person {
  id: string;
  name: string;
  username: string;
  email: string | null;
  avatarUrl: string | null;
  roles: UserRole[];
  blocked: boolean;
  joinedAt: number;
  lastActiveDay: Day | null;
  coursesJoined: number;
  coursesCreated: number;
  students: number;
  lastCourseAt: number | null;
}

export interface PersonDetail {
  user: Person;
  emailVerified: boolean;
  googleConnected: boolean;
  /** Of the last 30 days. */
  activeDays: Day[];
  created: { id: string; title: string; visibility: Visibility; students: number; lessons: number; createdAt: number }[];
  joined: {
    id: string;
    title: string;
    role: EnrollmentRole;
    status: EnrollmentStatus;
    requestedAt: number;
    lastVisitedAt: number | null;
  }[];
}

export type PeopleFilter = 'ALL' | 'ACTIVE_7' | 'ACTIVE_30' | 'INACTIVE_30' | 'BLOCKED' | 'NO_COURSE';

export type AdminActionKind =
  | 'TEACHER_GRANTED'
  | 'TEACHER_REMOVED'
  | 'USER_BLOCKED'
  | 'USER_UNBLOCKED'
  | 'ANNOUNCEMENT_CREATED'
  | 'ANNOUNCEMENT_ENDED';

export interface AdminAction {
  id: string;
  action: AdminActionKind;
  adminId: string;
  adminName: string;
  targetUserId: string | null;
  targetName: string | null;
  detail: string | null;
  at: number;
}

export type Audience = 'ALL' | 'TEACHERS';

export interface NewAnnouncement {
  audience: Audience;
  title: string;
  body: string;
  link: string | null;
  publishAt: number | null;
  expiresAt: number | null;
}

export interface Announcement {
  id: string;
  audience: Audience;
  title: string;
  body: string;
  link: string | null;
  publishAt: number;
  expiresAt: number | null;
  state: 'SCHEDULED' | 'LIVE' | 'ENDED';
}

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/v1/admin`;

  overview(): Observable<Overview> {
    return this.http.get<Overview>(`${this.url}/overview`);
  }

  people(ask: { teachers: boolean; filter: PeopleFilter; q: string }, cursor: string | null): Observable<Page<Person>> {
    let params = this.pageParams(cursor);
    if (ask.teachers) params = params.set('role', 'TEACHER');
    if (ask.filter !== 'ALL') params = params.set('filter', ask.filter);
    if (ask.q) params = params.set('q', ask.q);
    return this.http.get<Page<Person>>(`${this.url}/users`, { params });
  }

  person(id: string): Observable<PersonDetail> {
    return this.http.get<PersonDetail>(this.personUrl(id));
  }

  setTeacher(id: string, teacher: boolean): Observable<PersonDetail> {
    return this.http.request<PersonDetail>(teacher ? 'PUT' : 'DELETE', `${this.personUrl(id)}/teacher`);
  }

  setBlocked(id: string, blocked: boolean): Observable<PersonDetail> {
    return this.http.request<PersonDetail>(blocked ? 'PUT' : 'DELETE', `${this.personUrl(id)}/block`);
  }

  actions(cursor: string | null): Observable<Page<AdminAction>> {
    return this.http.get<Page<AdminAction>>(`${this.url}/actions`, { params: this.pageParams(cursor) });
  }

  announcements(cursor: string | null): Observable<Page<Announcement>> {
    return this.http.get<Page<Announcement>>(`${this.url}/announcements`, { params: this.pageParams(cursor) });
  }

  announce(announcement: NewAnnouncement): Observable<Announcement> {
    return this.http.post<Announcement>(`${this.url}/announcements`, announcement);
  }

  endAnnouncement(id: string): Observable<Announcement> {
    return this.http.post<Announcement>(`${this.url}/announcements/${encodeURIComponent(id)}/end`, null);
  }

  private personUrl(id: string): string {
    return `${this.url}/users/${encodeURIComponent(id)}`;
  }

  private pageParams(cursor: string | null): HttpParams {
    const params = new HttpParams().set('limit', 30);
    return cursor ? params.set('cursor', cursor) : params;
  }
}
