import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CreateExerciseRequest,
  UpdateExerciseRequest,
  ExerciseResponse,
  ExerciseExpand
} from '../shared/models';
import { CourseCacheService } from './course-cache.service';

export interface ExerciseListOptions {
  expand?: ExerciseExpand[];
  /** When set (and no expand is used), the list is served through the freshness cache. */
  courseId?: string;
}

@Injectable({ providedIn: 'root' })
export class ExerciseService {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CourseCacheService);
  private readonly apiUrl = environment.apiUrl;

  create(lessonId: string, request: CreateExerciseRequest): Observable<ExerciseResponse> {
    return this.http.post<ExerciseResponse>(
      `${this.apiUrl}/v1/lessons/${lessonId}/exercises`,
      request
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  /**
   * `expand` asks for more in the same round-trip: Exercise Attempt for `questions` and
   * `mySubmission`, a student's Lesson Exercises tab for `myMarks` (counts over the caller's
   * handed-in answers).
   *
   * Only the plain (no-expand) shape is cached. An expanded payload carries the caller's own
   * work and stays network-only.
   */
  listByLesson(lessonId: string, options?: ExerciseListOptions): Observable<ExerciseResponse[]> {
    let params = new HttpParams();
    if (options?.expand?.length) {
      params = params.set('expand', options.expand.join(','));
    }
    const fetch$ = this.http.get<ExerciseResponse[]>(
      `${this.apiUrl}/v1/lessons/${lessonId}/exercises`,
      { params }
    );
    if (!options?.courseId || options.expand?.length) {
      return fetch$;
    }
    return this.cache.cachedGet({
      courseId: options.courseId,
      resourceType: 'EXERCISE',
      cacheKey: `exercises:${lessonId}`,
      fetch$,
    });
  }

  get(exerciseId: string, options?: ExerciseListOptions): Observable<ExerciseResponse> {
    let params = new HttpParams();
    if (options?.expand?.length) {
      params = params.set('expand', options.expand.join(','));
    }
    return this.http.get<ExerciseResponse>(
      `${this.apiUrl}/v1/exercises/${exerciseId}`,
      { params }
    );
  }

  update(exerciseId: string, request: UpdateExerciseRequest): Observable<ExerciseResponse> {
    return this.http.patch<ExerciseResponse>(
      `${this.apiUrl}/v1/exercises/${exerciseId}`,
      request
    ).pipe(tap(() => this.cache.bustFreshness()));
  }

  delete(exerciseId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/exercises/${exerciseId}`).pipe(
      tap(() => this.cache.bustFreshness())
    );
  }
}
