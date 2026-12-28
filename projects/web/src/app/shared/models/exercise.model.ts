import { ExerciseType, SubmissionStatus } from '@shared/models/enums';
import { CreateQuestionItem, QuestionResponse } from './question.model';
import { SubmissionResponse } from './submission.model';

export interface CreateExerciseRequest {
  title: string;
  type: ExerciseType;
  settings?: Record<string, any>;
  orderIndex?: number | null;
  questions?: CreateQuestionItem[];
}

export interface UpdateExerciseRequest {
  title?: string | null;
  type?: ExerciseType | null;
  settings?: Record<string, any> | null;
  orderIndex?: number | null;
}

export interface ExerciseResponse {
  id: string;
  lessonId: string;
  title: string;
  type: ExerciseType;
  settings: Record<string, any>;
  orderIndex: number;
  questionCount?: number | null;
  createdAt: number;
  updatedAt: number;
  // Denormalized status of caller's submission (null when none).
  mySubmissionStatus?: SubmissionStatus | null;
  mySubmissionId?: string | null;
  // Returned when listed with `?expand=questions`
  questions?: QuestionResponse[] | null;
  // Returned when listed with `?expand=mySubmission`
  mySubmission?: SubmissionResponse | null;
  // Returned when GET /exercises/{id}?expand=submissionCount and the caller teaches the course:
  // student submissions, drafts included.
  submissionCount?: number | null;
  // Returned when listed with `?expand=myMarks`: counts over the caller's handed-in answers.
  myRightCount?: number | null;
  myMarkedCount?: number | null;
  myCommentCount?: number | null;
}

/**
 * Tokens accepted by `GET /lessons/{id}/exercises?expand=` and `GET /exercises/{id}?expand=`.
 * `submissionCount` works on the single exercise read only.
 */
export type ExerciseExpand = 'questions' | 'mySubmission' | 'submissionCount' | 'myMarks';
