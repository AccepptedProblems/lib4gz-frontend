import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AttachmentResponse,
  BoardCommentResponse,
  BoardEmoji,
  BoardNoteFace,
  BoardNoteResponse,
  BoardPerson,
  BoardResponse,
  CourseNote,
  CreateBoardCommentRequest,
  CreateBoardNoteRequest,
  CursorPage,
  MoveBoardNoteRequest,
  UpdateBoardCommentRequest,
  UpdateBoardNoteRequest,
} from '../shared/models';

/** A lesson's whiteboard. Never cached: others write to it, so every read goes to the server. */
@Injectable({ providedIn: 'root' })
export class BoardService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  get(lessonId: string): Observable<BoardResponse> {
    return this.http.get<BoardResponse>(`${this.apiUrl}/v1/lessons/${lessonId}/board`);
  }

  /** The notes of every board of a course, newest first, ten at a time. */
  courseNotes(courseId: string, cursor: string | null): Observable<CursorPage<CourseNote>> {
    return this.http.get<CursorPage<CourseNote>>(`${this.apiUrl}/v1/courses/${courseId}/board-notes`, {
      params: cursor ? { limit: 10, cursor } : { limit: 10 },
    });
  }

  pin(lessonId: string, request: CreateBoardNoteRequest): Observable<BoardNoteResponse> {
    return this.http.post<BoardNoteResponse>(`${this.apiUrl}/v1/lessons/${lessonId}/board/notes`, request);
  }

  move(noteId: string, request: MoveBoardNoteRequest): Observable<BoardNoteFace> {
    return this.http.put<BoardNoteFace>(`${this.apiUrl}/v1/board-notes/${noteId}/position`, request);
  }

  getNote(noteId: string): Observable<BoardNoteResponse> {
    return this.http.get<BoardNoteResponse>(`${this.apiUrl}/v1/board-notes/${noteId}`);
  }

  updateNote(noteId: string, request: UpdateBoardNoteRequest): Observable<BoardNoteResponse> {
    return this.http.patch<BoardNoteResponse>(`${this.apiUrl}/v1/board-notes/${noteId}`, request);
  }

  removeNote(noteId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/board-notes/${noteId}`);
  }

  /** Safe to repeat, as `unreact` is. */
  react(noteId: string, emoji: BoardEmoji): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/v1/board-notes/${noteId}/reactions/${emoji}`, null);
  }

  unreact(noteId: string, emoji: BoardEmoji): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/board-notes/${noteId}/reactions/${emoji}`);
  }

  /** A page of 50, newest first. */
  comments(noteId: string, cursor?: string): Observable<CursorPage<BoardCommentResponse>> {
    const params: Record<string, string | number> = { limit: 50 };
    if (cursor) params['cursor'] = cursor;
    return this.http.get<CursorPage<BoardCommentResponse>>(`${this.apiUrl}/v1/board-notes/${noteId}/comments`, { params });
  }

  addComment(noteId: string, request: CreateBoardCommentRequest): Observable<BoardCommentResponse> {
    return this.http.post<BoardCommentResponse>(`${this.apiUrl}/v1/board-notes/${noteId}/comments`, request);
  }

  updateComment(commentId: string, request: UpdateBoardCommentRequest): Observable<BoardCommentResponse> {
    return this.http.patch<BoardCommentResponse>(`${this.apiUrl}/v1/board-comments/${commentId}`, request);
  }

  removeComment(commentId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/board-comments/${commentId}`);
  }

  reactComment(commentId: string, emoji: BoardEmoji): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/v1/board-comments/${commentId}/reactions/${emoji}`, null);
  }

  unreactComment(commentId: string, emoji: BoardEmoji): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/board-comments/${commentId}/reactions/${emoji}`);
  }

  /** The people of the course that `@` may name. */
  people(lessonId: string, q: string): Observable<BoardPerson[]> {
    return this.http.get<BoardPerson[]>(`${this.apiUrl}/v1/lessons/${lessonId}/board/people`, { params: { q, limit: 8 } });
  }

  /** One picture, waiting for the note or comment write that names it. Emits progress, then the response. */
  upload(lessonId: string, jpeg: Blob, originalName: string): Observable<HttpEvent<AttachmentResponse>> {
    const form = new FormData();
    form.append('file', jpeg, originalName);
    return this.http.post<AttachmentResponse>(
      `${this.apiUrl}/v1/lessons/${lessonId}/board/attachments`,
      form,
      { observe: 'events', reportProgress: true }
    );
  }

  removeAttachment(attachmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/v1/board-attachments/${attachmentId}`);
  }
}
