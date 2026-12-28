import { AttachmentResponse, ExerciseType, StudentAnswerResponse } from '../../../shared/models';

/** An answer a teacher can mark: text, or an open answer's photo. The server refuses a mark on any other. */
export function hasAnswer(
  type: ExerciseType,
  answer: StudentAnswerResponse | null,
  photos: readonly AttachmentResponse[] | null | undefined,
): answer is StudentAnswerResponse {
  if (!answer) return false;
  return !!answer.answer?.trim() || (type === ExerciseType.OPEN_ANSWER && !!photos?.length);
}
