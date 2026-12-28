import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CursorPage,
  FisherFinishedGame,
  FisherOpenRoom,
  FisherQuestion,
  FisherQuestionDraft,
  FisherQuiz,
  FisherQuizSummary,
  FisherRanking,
  FisherRoom,
} from '../shared/models';

function pageParams(limit: number, cursor?: string | null): HttpParams {
  let params = new HttpParams().set('limit', limit);
  if (cursor) params = params.set('cursor', cursor);
  return params;
}

/** Tangerine Fisher's REST calls: quizzes, rooms and rankings. The live game itself runs on a WebSocket, not here. Nothing is cached. */
@Injectable({ providedIn: 'root' })
export class FisherService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  private base(courseId: string): string {
    return `${this.apiUrl}/v1/courses/${courseId}/games/tangerine-fisher`;
  }

  /** One page of the course's quizzes, latest change first. Teacher only. */
  quizPage(courseId: string, limit: number, cursor?: string | null): Observable<CursorPage<FisherQuizSummary>> {
    return this.http.get<CursorPage<FisherQuizSummary>>(`${this.base(courseId)}/quizzes`, { params: pageParams(limit, cursor) });
  }

  createQuiz(courseId: string, title: string): Observable<FisherQuiz> {
    return this.http.post<FisherQuiz>(`${this.base(courseId)}/quizzes`, { title });
  }

  /** A quiz with its questions and their keys. Teacher only. */
  getQuiz(courseId: string, quizId: string): Observable<FisherQuiz> {
    return this.http.get<FisherQuiz>(`${this.base(courseId)}/quizzes/${quizId}`);
  }

  renameQuiz(courseId: string, quizId: string, title: string): Observable<FisherQuiz> {
    return this.http.put<FisherQuiz>(`${this.base(courseId)}/quizzes/${quizId}`, { title });
  }

  /** 204. A 409 means the quiz has an unfinished game. */
  deleteQuiz(courseId: string, quizId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(courseId)}/quizzes/${quizId}`);
  }

  /** Adds a question, placed last. */
  addQuestion(courseId: string, quizId: string, draft: FisherQuestionDraft): Observable<FisherQuestion> {
    return this.http.post<FisherQuestion>(`${this.base(courseId)}/quizzes/${quizId}/questions`, draft);
  }

  /** Changes a question; its kind may change. */
  updateQuestion(courseId: string, quizId: string, questionId: string, draft: FisherQuestionDraft): Observable<FisherQuestion> {
    return this.http.put<FisherQuestion>(`${this.base(courseId)}/quizzes/${quizId}/questions/${questionId}`, draft);
  }

  deleteQuestion(courseId: string, quizId: string, questionId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(courseId)}/quizzes/${quizId}/questions/${questionId}`);
  }

  /** `ids` is every question of the quiz, once, in the new order. */
  reorderQuestions(courseId: string, quizId: string, ids: string[]): Observable<FisherQuiz> {
    return this.http.put<FisherQuiz>(`${this.base(courseId)}/quizzes/${quizId}/questions/order`, { ids });
  }

  /** Copies bank questions into the quiz, placed last in the order given. All or none. */
  copyQuestions(courseId: string, quizId: string, bankQuestionIds: string[]): Observable<FisherQuestion[]> {
    return this.http.post<FisherQuestion[]>(`${this.base(courseId)}/quizzes/${quizId}/questions:copy`, { bankQuestionIds });
  }

  /** Opens a room on a quiz. Teacher only. A 409 means the course already has one. */
  openRoom(courseId: string, quizId: string): Observable<FisherRoom> {
    return this.http.post<FisherRoom>(`${this.base(courseId)}/rooms`, { quizId });
  }

  /** The course's unfinished room, or `{ room: null }`. */
  openRoomOf(courseId: string): Observable<FisherOpenRoom> {
    return this.http.get<FisherOpenRoom>(`${this.base(courseId)}/rooms/open`);
  }

  /** Closes a room (204). Its host only. */
  closeRoom(courseId: string, roomId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(courseId)}/rooms/${roomId}`);
  }

  /** One page of the course's finished games, newest first. Teacher only. */
  finishedPage(courseId: string, limit: number, cursor?: string | null): Observable<CursorPage<FisherFinishedGame>> {
    return this.http.get<CursorPage<FisherFinishedGame>>(`${this.base(courseId)}/rooms/finished`, { params: pageParams(limit, cursor) });
  }

  /** A finished game's ranking. Teacher only. */
  ranking(courseId: string, roomId: string): Observable<FisherRanking> {
    return this.http.get<FisherRanking>(`${this.base(courseId)}/rooms/${roomId}/ranking`);
  }
}
