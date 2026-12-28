import { UserSummary } from './common.model';
import { ExerciseType } from '@shared/models/enums';
import { QuestionResponse } from './question.model';
import { AttachmentResponse } from './attachment.model';
import { StudentAnswerResponse, SubmissionResponse } from './submission.model';

export type AnswerMark = 'RIGHT' | 'WRONG';
export type MarkSource = 'TEACHER' | 'KEY';

export interface LessonReviewResponse {
  lessonId: string;
  userId: string;
  content: string;
  writtenBy: UserSummary;
  updatedAt: number;
}

export interface ReviewLessonsResponse {
  /** The lessons' `toReview` added up: a student waiting in 3 lessons counts 3. */
  toReview: number;
  /** All three counts are of students. */
  lessons: {
    lessonId: string;
    lessonTitle: string;
    moduleTitle: string;
    handedIn: number;
    toReview: number;
    notHandedIn: number;
  }[];
}

export interface ReviewStudentRow {
  user: UserSummary;
  exercisesHandedIn: number;
  exerciseCount: number;
  toMark: number;
  right: number;
  wrong: number;
  comments: number;
}

export interface StudentReviewResponse {
  user: UserSummary;
  /** Left in this lesson. */
  toReview: number;
  /** Neighbours in "To review". */
  previousUserId: string | null;
  nextUserId: string | null;
  review: LessonReviewResponse | null;
  exercises: {
    id: string;
    title: string;
    type: ExerciseType;
    orderIndex: number;
    questions: QuestionResponse[];
    submission: SubmissionResponse | null;
  }[];
}

export interface ReviewQuestionsResponse {
  exercises: {
    id: string;
    title: string;
    type: ExerciseType;
    orderIndex: number;
    questions: {
      question: QuestionResponse;
      answers: number;
      toMark: number;
      comments: number;
      tally: { text: string; count: number }[] | null;
    }[];
  }[];
}

export interface ReviewAnswerRow {
  user: UserSummary;
  submissionId: string;
  answer: StudentAnswerResponse;
  attachments: AttachmentResponse[];
}
