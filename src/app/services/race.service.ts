import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AddGameQuestionsRequest,
  FinishRaceRequest,
  LeaderboardResponse,
  RaceAnswerRequest,
  RaceAppearance,
  RaceAnswerResponse,
  RaceDrawRequest,
  RaceDrawResponse,
  RaceQuestionResponse,
  RaceResultResponse,
  RaceWalletResponse,
  StartRaceRequest,
  StartRaceResponse,
  UpdateGameQuestionRequest,
} from '../shared/models';

/** Lightning Kart: the course's game question bank, a race's deal, answers and finish, and the leaderboard. Nothing here is cached. */
@Injectable({ providedIn: 'root' })
export class RaceService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  /** The course's game questions. A student gets no options and no key: enough to count a scope's questions. */
  listQuestions(courseId: string): Observable<RaceQuestionResponse[]> {
    return this.http.get<RaceQuestionResponse[]>(
      `${this.apiUrl}/v1/courses/${courseId}/game-questions`
    );
  }

  /** Adds the questions to one module; returns the ones it made. */
  addQuestions(courseId: string, request: AddGameQuestionsRequest): Observable<RaceQuestionResponse[]> {
    return this.http.post<RaceQuestionResponse[]>(
      `${this.apiUrl}/v1/courses/${courseId}/game-questions`,
      request
    );
  }

  /** Changes one question; it keeps its id. A 404 means it is gone. */
  updateQuestion(courseId: string, questionId: string, request: UpdateGameQuestionRequest): Observable<RaceQuestionResponse> {
    return this.http.put<RaceQuestionResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/game-questions/${questionId}`,
      request
    );
  }

  /** Deletes one question (204). A 404 means it is gone already. */
  deleteQuestion(courseId: string, questionId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/v1/courses/${courseId}/game-questions/${questionId}`
    );
  }

  /** Deals a new race; every call is a new race. */
  startRace(courseId: string, request: StartRaceRequest): Observable<StartRaceResponse> {
    return this.http.post<StartRaceResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/races`,
      request
    );
  }

  answerRace(courseId: string, raceId: string, request: RaceAnswerRequest): Observable<RaceAnswerResponse> {
    return this.http.post<RaceAnswerResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/races/${raceId}/answers`,
      request
    );
  }

  /** Saves the result from the server's own counts. A second finish of one race is a 409. */
  finishRace(courseId: string, raceId: string, request: FinishRaceRequest): Observable<RaceResultResponse> {
    return this.http.post<RaceResultResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/races/${raceId}/finish`,
      request
    );
  }

  /** The caller's gold and saved look in the course; a null look is the default look. */
  wallet(courseId: string): Observable<RaceWalletResponse> {
    return this.http.get<RaceWalletResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/wallet`
    );
  }

  /** Saves the caller's look in the course; returns it as the server now holds it. */
  saveLook(courseId: string, look: RaceAppearance): Observable<RaceAppearance> {
    return this.http.put<RaceAppearance>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/look`,
      look
    );
  }

  /**
   * One Lucky Draw. The server draws and charges every call it gets, so a call is never sent
   * twice by itself: no retry, no resend.
   */
  draw(courseId: string, request: RaceDrawRequest): Observable<RaceDrawResponse> {
    return this.http.post<RaceDrawResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/draws`,
      request
    );
  }

  /** Omit `moduleId` for the whole course. */
  leaderboard(courseId: string, moduleId?: string): Observable<LeaderboardResponse> {
    let params = new HttpParams();
    if (moduleId) params = params.set('moduleId', moduleId);
    return this.http.get<LeaderboardResponse>(
      `${this.apiUrl}/v1/courses/${courseId}/games/lightning-kart/leaderboard`,
      { params }
    );
  }
}
