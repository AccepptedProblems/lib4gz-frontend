import { hasAnswer } from './has-answer';
import { AttachmentResponse, ExerciseType, StudentAnswerResponse } from '../../../shared/models';

const row = (answer: string | null) => ({ answer }) as StudentAnswerResponse;
const photos = [{ id: 'a1' }] as AttachmentResponse[];

describe('hasAnswer', () => {
  it('is false with no answer row, even with a photo', () => {
    expect(hasAnswer(ExerciseType.OPEN_ANSWER, null, photos)).toBeFalse();
  });

  it('is true for text and false for blank text', () => {
    expect(hasAnswer(ExerciseType.TEXT_ANSWER, row('Hi'), [])).toBeTrue();
    for (const blank of [null, '', ' \n ', '\u00a0']) {
      expect(hasAnswer(ExerciseType.TEXT_ANSWER, row(blank), undefined)).withContext(JSON.stringify(blank)).toBeFalse();
    }
  });

  it('counts a photo for an open answer only', () => {
    expect(hasAnswer(ExerciseType.OPEN_ANSWER, row(null), photos)).toBeTrue();
    expect(hasAnswer(ExerciseType.OPEN_ANSWER, row(null), [])).toBeFalse();
    expect(hasAnswer(ExerciseType.OPEN_ANSWER, row(null), null)).toBeFalse();
    expect(hasAnswer(ExerciseType.TEXT_ANSWER, row(null), photos)).toBeFalse();
  });
});
