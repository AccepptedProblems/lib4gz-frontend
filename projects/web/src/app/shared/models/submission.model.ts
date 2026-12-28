import { SubmissionStatus } from '@shared/models/enums';
import { UserSummary } from './common.model';
import { AttachmentResponse } from './attachment.model';
import { AnswerMark, MarkSource } from './review.model';

export interface AnswerRequest {
  questionId: string;
  answer: string | null;
}

export interface CreateSubmissionRequest {
  answers?: AnswerRequest[];
}

export interface UpdateSubmissionRequest {
  answers: AnswerRequest[];
}

export interface CommentRequest {
  comment: string;
}

export interface RevisionRequest {
  feedback?: string | null;
}

export interface StudentAnswerResponse {
  id: string;
  questionId: string;
  questionContent: string;
  answer: string | null;
  teacherComment: string | null;
  mark: AnswerMark | null;
  markSource: MarkSource | null;
  /** When the text or photos last changed. */
  /** 0 or below: the answer does not wait for a mark. Below 0, the time it was answered with a minus sign. */
  answeredAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface SubmissionResponse {
  id: string;
  exerciseId: string;
  user: UserSummary;
  status: SubmissionStatus;
  answers?: StudentAnswerResponse[] | null;
  /** Ready photos only, oldest first; present wherever `answers` is. */
  attachments?: AttachmentResponse[] | null;
  createdAt: number;
  updatedAt: number;
  submittedAt: number | null;
  approvedAt: number | null;
}
