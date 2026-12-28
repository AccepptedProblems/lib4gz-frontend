import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpEventType } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AttachmentUploadResponse } from '../shared/models';
import { CourseCacheService } from './course-cache.service';

@Injectable({ providedIn: 'root' })
export class AttachmentService {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CourseCacheService);
  private readonly apiUrl = environment.apiUrl;

  /**
   * Uploads one photo to the caller's submission of the exercise (created as a draft when
   * none exists). `jpeg` is what `shrinkImage` made; `originalName` is the name of the file
   * the student picked, which the server checks by the same name rule. Emits the upload's
   * progress events, then the response.
   */
  upload(exerciseId: string, jpeg: Blob, originalName: string): Observable<HttpEvent<AttachmentUploadResponse>> {
    const form = new FormData();
    form.append('file', jpeg, originalName);
    return this.http.post<AttachmentUploadResponse>(
      `${this.apiUrl}/v1/exercises/${exerciseId}/attachments`,
      form,
      { observe: 'events', reportProgress: true }
    ).pipe(tap(event => {
      if (event.type === HttpEventType.Response) this.cache.bustFreshness();
    }));
  }

  /** Deletes the photo for good. */
  remove(attachmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/attachments/${attachmentId}`)
      .pipe(tap(() => this.cache.bustFreshness()));
  }
}
