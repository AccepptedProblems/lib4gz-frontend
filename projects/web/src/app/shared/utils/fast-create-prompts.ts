import { ExerciseType } from '@shared/models/enums';

/**
 * The prompt a teacher copies into any AI chat. The reply pastes straight into Fast Create.
 * Keep each prompt in step with the parser in `fast-create.ts`.
 */

const COMMON_HEAD = `You turn a teacher's material into a list of exercise questions. Reply with the questions only: no introduction, no explanation, no code fences.`;

const SOURCE_RULES = `- If the material already contains questions or exercise items, copy each one word for word, in order. Do not reword it, do not merge a section heading or shared instruction into each item, and do not add, drop or renumber items.
- Only write new questions when the teacher's instructions below ask for that.`;

const COMMON_TAIL = `${SOURCE_RULES}
- Write in the same language as the material below.

Material and instructions from the teacher:
`;

const TEXT_ANSWER_PROMPT = `${COMMON_HEAD}

Use exactly this format, one question per numbered item:

1. First question text. It may run over several lines.
2. Second question text.

Rules:
- Number the questions 1., 2., 3. in order.
- Each question is a written-answer question; do not add options.
${COMMON_TAIL}`;

const MULTIPLE_CHOICE_PROMPT = `${COMMON_HEAD}

Use exactly this format, one block per question:

1. Question text. It may run over several lines.
a) option
b) option
*c) option
d) option

Rules:
- Number the questions 1., 2., 3. in order.
- Options use the letters a) to f), two to six per question.
- Put * in front of the correct option. Leave it out if the question has no single right answer.
- A blank line between questions.
${COMMON_TAIL}`;

/** For the Game Questions bank: every question has a right answer and two to four options. */
const GAME_QUESTIONS_PROMPT = MULTIPLE_CHOICE_PROMPT
  .replace('a) to f), two to six per question', 'a) to d), two to four per question')
  .replace('- Put * in front of the correct option. Leave it out if the question has no single right answer.', '- Put * in front of the one correct option. Every question needs exactly one.');

const TEXT_ANSWER_PLACEHOLDER = '1. First question\n2. Second question\n3. Third question';

const MULTIPLE_CHOICE_PLACEHOLDER =
  '1. Capital of France?\na) Berlin\n*b) Paris\nc) Rome\n\n2. Second question\na) option\n*b) option';

export function fastCreatePrompt(type: ExerciseType): string {
  return type === ExerciseType.MULTIPLE_CHOICE ? MULTIPLE_CHOICE_PROMPT : TEXT_ANSWER_PROMPT;
}

export function fastCreatePlaceholder(type: ExerciseType): string {
  return type === ExerciseType.MULTIPLE_CHOICE ? MULTIPLE_CHOICE_PLACEHOLDER : TEXT_ANSWER_PLACEHOLDER;
}

/** The multiple-choice prompt for the Game Questions bank, which takes two to four options and one marked right. */
export function gameQuestionsPrompt(): string {
  return GAME_QUESTIONS_PROMPT;
}

/** For a Tangerine Fisher quiz: choice questions with two to four options and one marked right, and fill-in-the-blank questions. */
const FISHER_QUIZ_PROMPT = `${COMMON_HEAD}

Use exactly this format, one block per question. A question is either a choice question or a fill-in-the-blank question:

1. Which planet is known as the red planet?
a) Venus
b) Jupiter
*c) Mars
d) Mercury

2. The capital of Vietnam is ___.
= Hà Nội | Ha Noi

Rules:
- Number the questions 1., 2., 3. in order.
- A choice question has two to four options, a) to d). Put * in front of the one correct option.
- A fill-in-the-blank question writes ___ (three underscores) where the answer goes, then a line that starts with = and lists every answer to accept, one to ten, separated by |. It has no lettered options.
- A blank line between questions.
- Write nothing after the last question: no closing note, no summary, no offer of more.
${COMMON_TAIL}`;

const FISHER_QUIZ_PLACEHOLDER =
  '1. Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid\n\n2. The capital of Vietnam is ___.\n= Hà Nội | Ha Noi';

/** The prompt for a Tangerine Fisher quiz's Fast Create, read by the quiz editor's `fisher-quiz-paste.ts`. */
export function fisherQuizPrompt(): string {
  return FISHER_QUIZ_PROMPT;
}

export function fisherQuizPlaceholder(): string {
  return FISHER_QUIZ_PLACEHOLDER;
}

/** For Fast Create on the Course Material tab, read by `course-outline.ts`: modules and the titles of their lessons. */
const OUTLINE_PROMPT = `You turn a teacher's material into the outline of a course: modules, and the lessons inside each module. Reply with the outline only: no introduction, no explanation, no code fences, no bold.

Use exactly this format:

1. First module title
- First lesson title
- Second lesson title

2. Second module title
- First lesson title

Rules:
- A module is a number, a dot and its title: 1., 2., 3. in order.
- A lesson is a dash and its title, on one line, under its module.
- Only these two levels. Do not put anything below a lesson.
- Titles only: no descriptions, dates, durations or page numbers.
- Do not number the lessons, and do not write "Module 1" in a title. The website adds the numbers.
- If the material already has chapters, units, weeks or lessons, keep their titles word for word and in order. Do not add, drop or merge any.
- Only invent modules or lessons when the teacher's instructions below ask for that.
- Every module has a different title. Every title is under 200 characters.
- A blank line between modules.
- Write nothing after the last lesson.
- Write in the same language as the material below.

Material and instructions from the teacher:
`;

const OUTLINE_PLACEHOLDER =
  '1. Present tenses\n- Present simple\n- Present continuous\n\n2. Past tenses\n- Past simple';

export function outlinePrompt(): string {
  return OUTLINE_PROMPT;
}

export function outlinePlaceholder(): string {
  return OUTLINE_PLACEHOLDER;
}
