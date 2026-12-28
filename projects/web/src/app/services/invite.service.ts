import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  InviteLinkResponse,
  InvitePreviewResponse,
  InviteStandingResponse,
  InviteAcceptResponse
} from '../shared/models';
import { CourseCacheService } from './course-cache.service';

/** A course's invite link. The token comes from the page address, so it is encoded before it goes into a path. */
@Injectable({ providedIn: 'root' })
export class InviteService {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CourseCacheService);
  private readonly apiUrl = environment.apiUrl;

  /** The course's one link token, made or renewed by the server. Teacher only. */
  copyLink(courseId: string): Observable<InviteLinkResponse> {
    return this.http.post<InviteLinkResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/invite-link`,
      {}
    );
  }

  /** The course's title and teacher. Works without signing in. */
  preview(token: string): Observable<InvitePreviewResponse> {
    return this.http.get<InvitePreviewResponse>(`${this.apiUrl}/v1/invites/${encodeURIComponent(token)}`);
  }

  standing(token: string): Observable<InviteStandingResponse> {
    return this.http.get<InviteStandingResponse>(
      `${this.apiUrl}/v1/invites/${encodeURIComponent(token)}/standing`
    );
  }

  accept(token: string): Observable<InviteAcceptResponse> {
    return this.http.post<InviteAcceptResponse>(
      `${this.apiUrl}/v1/invites/${encodeURIComponent(token)}/accept`,
      {}
    ).pipe(tap(() => this.cache.bustFreshness()));
  }
}
