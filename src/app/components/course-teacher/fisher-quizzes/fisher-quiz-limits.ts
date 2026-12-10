/**
 * Hand-kept copies of the backend's limits, in `fisher/service/FisherQuizService.kt`
 * (`MAX_TITLE_LENGTH`, `MAX_TEXT_LENGTH`, `MAX_OPTION_LENGTH`, `MAX_ACCEPTED_LENGTH`, `MIN_CHOICE_OPTIONS`, `MAX_CHOICE_OPTIONS`,
 * `MAX_ACCEPTED`, `MAX_QUESTIONS`, `MIN_SECONDS`, `MAX_SECONDS`, `DEFAULT_SECONDS`). A change to one
 * needs the same change to the other. Lengths are counted after trimming, as the server does.
 * Both quiz pages use these, so they sit here and not in one page.
 */
export const MAX_TITLE_LENGTH = 100;
export const MAX_TEXT_LENGTH = 1000;
export const MAX_OPTION_LENGTH = 200;
export const MAX_ACCEPTED_LENGTH = 200;
export const MIN_CHOICE_OPTIONS = 2;
export const MAX_CHOICE_OPTIONS = 4;
export const MAX_ACCEPTED = 10;
export const MAX_QUESTIONS = 50;
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 120;
export const DEFAULT_SECONDS = 20;

/** The server's sentence for a title it would refuse, or null. */
export function titleFault(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return 'A quiz needs a title.';
  if (trimmed.length > MAX_TITLE_LENGTH) return `A quiz title is at most ${MAX_TITLE_LENGTH} characters.`;
  return null;
}
