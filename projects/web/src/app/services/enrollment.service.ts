import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  EnrollmentRequest,
  UpdateEnrollmentRequest,
  EnrollmentResponse,
  EnrollmentStatus,
  CursorPage
} from '../shared/models';
import { CourseCacheService } from './course-cache.service';

@Injectable({ providedIn: 'root' })
export class EnrollmentService {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CourseCacheService);
  private readonly apiUrl = environment.apiUrl;

  enroll(courseId: string, request?: EnrollmentRequest): Observable<EnrollmentResponse> {
    return this.http.post<EnrollmentResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/enroll`,
      request ?? {}
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  /** One page of a course's enrollments. `status` omitted or empty means all; `q` omitted or blank means no search. Teacher only. */
  page(
    courseId: string,
    opts: { limit: number; cursor?: string | null; status?: EnrollmentStatus[] | null; q?: string | null }
  ): Observable<CursorPage<EnrollmentResponse>> {
    let params = new HttpParams().set('limit', opts.limit);
    if (opts.cursor) params = params.set('cursor', opts.cursor);
    if (opts.status?.length) params = params.set('status', opts.status.join(','));
    if (opts.q?.trim()) params = params.set('q', opts.q.trim());
    return this.http.get<CursorPage<EnrollmentResponse>>(
      `${this.apiUrl}/v1/courses/${courseId}/enrollments`,
      { params }
    );
  }

  getMyEnrollment(courseId: string): Observable<EnrollmentResponse> {
    return this.http.get<EnrollmentResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/my-enrollment`
    );
  }

  update(enrollmentId: string, request: UpdateEnrollmentRequest): Observable<EnrollmentResponse> {
    return this.http.put<EnrollmentResponse>(
      `${this.apiUrl}/v1/enrollments/${enrollmentId}`,
      request
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  approve(enrollmentId: string): Observable<EnrollmentResponse> {
    return this.http.post<EnrollmentResponse>(
      `${this.apiUrl}/v1/enrollments/${enrollmentId}/approve`,
      {}
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  reject(enrollmentId: string): Observable<EnrollmentResponse> {
    return this.http.post<EnrollmentResponse>(
      `${this.apiUrl}/v1/enrollments/${enrollmentId}/reject`,
      {}
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  delete(enrollmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/enrollments/${enrollmentId}`).pipe(
      tap(() => this.cache.bustFreshness())
    );
  }
}
