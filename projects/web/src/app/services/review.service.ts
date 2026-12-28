import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AnswerMark,
  CursorPage,
  LessonReviewResponse,
  ReviewAnswerRow,
  ReviewLessonsResponse,
  ReviewQuestionsResponse,
  ReviewStudentRow,
  StudentAnswerResponse,
  StudentReviewResponse,
  SubmissionResponse
} from '../shared/models';
import { CourseCacheService } from './course-cache.service';

/** Marking and reviewing hand-ins. No read here is cached. */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CourseCacheService);
  private readonly apiUrl = environment.apiUrl;

  /** Students left "To review" with no change of screen: a count of them drawn elsewhere is old. */
  readonly allReviewed = new Subject<void>();

  /** `mark` null clears it. `answeredAt` is the answer's own; a 409 means the answer changed since. Teacher only. */
  mark(answerId: string, mark: AnswerMark | null, answeredAt: number): Observable<StudentAnswerResponse> {
    return this.http.put<StudentAnswerResponse>(
      `${this.apiUrl}/v1/answers/${answerId}/mark`,
      { mark, answeredAt }
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  /** A blank comment removes it. Teacher only. */
  comment(answerId: string, comment: string): Observable<SubmissionResponse> {
    return this.http.post<SubmissionResponse>(
      `${this.apiUrl}/v1/answers/${answerId}/comment`,
      { comment }
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  /** Blank content removes the review and answers null. Teacher only. */
  saveReview(lessonId: string, userId: string, content: string): Observable<LessonReviewResponse | null> {
    return this.http.put<LessonReviewResponse | null>(
      `${this.apiUrl}/v1/lessons/${lessonId}/reviews/${userId}`,
      { content }
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  /** The caller's review of a lesson, or null. */
  myReview(lessonId: string): Observable<LessonReviewResponse | null> {
    return this.http.get<LessonReviewResponse | null>(`${this.apiUrl}/v1/lessons/${lessonId}/reviews/me`);
  }

  /**
   * Moves every student of the lesson who waits to "Reviewed". Their unmarked answers get no mark. Answers how
   * many moved. Teacher only.
   */
  markAllReviewed(lessonId: string): Observable<{ students: number }> {
    return this.http.post<{ students: number }>(
      `${this.apiUrl}/v1/lessons/${lessonId}/review/mark-all-reviewed`,
      {}
    ).pipe(tap(() => {
      this.cache.bustFreshness();
      this.allReviewed.next();
    }));
  }

  lessons(courseId: string): Observable<ReviewLessonsResponse> {
    return this.http.get<ReviewLessonsResponse>(`${this.apiUrl}/v1/courses/${courseId}/review/lessons`);
  }

  students(
    lessonId: string,
    opts: { list: 'toReview' | 'reviewed'; limit: number; cursor?: string | null }
  ): Observable<CursorPage<ReviewStudentRow>> {
    let params = new HttpParams().set('list', opts.list).set('limit', opts.limit);
    if (opts.cursor) params = params.set('cursor', opts.cursor);
    return this.http.get<CursorPage<ReviewStudentRow>>(
      `${this.apiUrl}/v1/lessons/${lessonId}/review/students`,
      { params }
    );
  }

  student(lessonId: string, userId: string): Observable<StudentReviewResponse> {
    return this.http.get<StudentReviewResponse>(
      `${this.apiUrl}/v1/lessons/${lessonId}/review/students/${userId}`
    );
  }

  questions(lessonId: string): Observable<ReviewQuestionsResponse> {
    return this.http.get<ReviewQuestionsResponse>(`${this.apiUrl}/v1/lessons/${lessonId}/review/questions`);
  }

  answers(
    questionId: string,
    opts: { limit: number; cursor?: string | null }
  ): Observable<CursorPage<ReviewAnswerRow>> {
    let params = new HttpParams().set('limit', opts.limit);
    if (opts.cursor) params = params.set('cursor', opts.cursor);
    return this.http.get<CursorPage<ReviewAnswerRow>>(
      `${this.apiUrl}/v1/questions/${questionId}/review/answers`,
      { params }
    );
  }
}
