import { readQuizPaste } from './fisher-quiz-paste';
import { fisherQuizPlaceholder, fisherQuizPrompt, gameQuestionsPrompt } from '../../../shared/utils/fast-create-prompts';

const CHOICE = '1. Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid';
const FILL = '2. The capital of Vietnam is ___.\n= Hà Nội | Ha Noi';

/** Reads one question numbered 1 with 50 places, and returns why it stayed, or '' when it was added. */
function why(block: string): string {
  const r = readQuizPaste(block, 50);
  if (r.added.length === 1) {
    expect(r.kept).toBe('');
    return '';
  }
  expect(r.kept).toBe(`1. ${block.replace(/^\d+\.\s*/, '').trim()}`);
  return r.warnings.join(' | ');
}

describe('readQuizPaste', () => {
  it('reads both kinds from one paste, in order, with the default time', () => {
    const r = readQuizPaste(`${CHOICE}\n\n${FILL}`, 50);
    expect(r.warnings).toEqual([]);
    expect(r.kept).toBe('');
    expect(r.added).toEqual([
      { kind: 'choice', text: 'Capital of France?', options: ['Berlin', 'Paris', 'Rome', 'Madrid'], correctIndex: 1, accepted: [''], seconds: '20' },
      { kind: 'fill', text: 'The capital of Vietnam is ___.', options: ['', '', '', ''], correctIndex: null, accepted: ['Hà Nội', 'Ha Noi'], seconds: '20' },
    ]);
  });

  it("parses the prompt's own example and the placeholder clean", () => {
    const prompt = fisherQuizPrompt();
    const example = prompt.slice(prompt.indexOf('\n1. '), prompt.indexOf('\nRules:'));
    const fromPrompt = readQuizPaste(example, 50);
    expect(fromPrompt.warnings).toEqual([]);
    expect(fromPrompt.kept).toBe('');
    expect(fromPrompt.added.map(f => f.kind)).toEqual(['choice', 'fill']);
    expect(fromPrompt.added[0].correctIndex).toBe(2);
    expect(fromPrompt.added[1].accepted).toEqual(['Hà Nội', 'Ha Noi']);
    const fromPlaceholder = readQuizPaste(fisherQuizPlaceholder(), 50);
    expect(fromPlaceholder.warnings).toEqual([]);
    expect(fromPlaceholder.added.length).toBe(2);
  });

  it('describes exactly this format in the prompt', () => {
    const prompt = fisherQuizPrompt();
    expect(prompt).toContain('two to four options, a) to d)');
    expect(prompt).toContain('Put * in front of the one correct option');
    expect(prompt).toContain('starts with = and lists every answer to accept, one to ten, separated by |');
    // Chat after the last question would join that question: the quiz's own prompt forbids it, the shared head does not.
    expect(prompt).toContain('- Write nothing after the last question: no closing note, no summary, no offer of more.');
    expect(gameQuestionsPrompt()).not.toContain('Write nothing after the last question');
  });

  it('refuses a choice question with no text, no mark, two marks, one option, an empty option, the same option twice', () => {
    expect(why('1. \na) w\n*b) x\nc) y\nd) z')).toBe('Question 1 in the box: It has no question text before its options.');
    expect(why('1. \n*A. w\nB. x')).toBe('Question 1 in the box: It has no question text before its options.');
    expect(why('1. Q?\na) w\nb) x\nc) y\nd) z')).toBe('Question 1 in the box: It has no right answer marked with *.');
    expect(why('1. Q?\n*a) w\n*b) x\nc) y\nd) z')).toBe('Question 1 in the box: It has more than one answer marked with *. Mark one.');
    expect(why('1. Q?\na) w\n*b) x\nc) y')).toBe('');
    expect(why('1. Q?\n*a) w')).toBe('Question 1 in the box: It has 1 option. A choice question needs between 2 and 4.');
    expect(why('1. Q?\na) w\n*b) x\nc) \nd) z')).toBe('Question 1 in the box: This question has an empty option.');
    expect(why('1. Q?\na) w\n*b) x\nc)  x \nd) z')).toBe('Question 1 in the box: This question has the same option twice.');
  });

  it('adds a choice question of two or three options as written, and a real question whose text starts like an option', () => {
    const two = readQuizPaste('1. Q?\na) w\n*b) x', 50);
    expect(two.warnings).toEqual([]);
    expect(two.added.length).toBe(1);
    expect(two.added[0].options).toEqual(['w', 'x']);
    expect(two.added[0].correctIndex).toBe(1);
    const three = readQuizPaste('1. Q?\n*a) w\nb) x\nc) y', 50);
    expect(three.warnings).toEqual([]);
    expect(three.added[0].options).toEqual(['w', 'x', 'y']);
    expect(three.added[0].correctIndex).toBe(0);
    const lookalike = readQuizPaste('1. A. Fleming found what?\na) w\n*b) x', 50);
    expect(lookalike.warnings).toEqual([]);
    expect(lookalike.kept).toBe('');
    expect(lookalike.added.length).toBe(1);
    expect(lookalike.added[0].text).toBe('A. Fleming found what?');
    expect(lookalike.added[0].options).toEqual(['w', 'x']);
    expect(lookalike.added[0].correctIndex).toBe(1);
  });

  it('refuses a mark after the fourth option, and cuts a longer one with its mark inside to four, with a warning', () => {
    expect(why('1. Q?\na) w\nb) x\nc) y\nd) z\n*e) v')).toBe(
      'Question 1 in the box: It marks an option after the fourth as right. Move the right answer into the first 4.');
    const r = readQuizPaste('1. Q?\na) w\n*b) x\nc) y\nd) z\ne) v\nf) u', 50);
    expect(r.added[0].options).toEqual(['w', 'x', 'y', 'z']);
    expect(r.added[0].correctIndex).toBe(1);
    expect(r.warnings).toEqual(['1 question had more than 4 options; only the first 4 are kept.']);
  });

  it('refuses a fill question with no blank, no = line, no answer after it, more than 10 answers', () => {
    expect(why('1. Name a planet.\n= Mars')).toBe('Question 1 in the box: It has no ___ for the blank, and no lettered options for a choice question.');
    expect(why('1. A ___ planet.')).toBe('Question 1 in the box: It has no line starting with = for its accepted answers.');
    expect(why('1. A ___ planet.\n= | ')).toBe('Question 1 in the box: It lists no accepted answer after the =.');
    const eleven = Array.from({ length: 11 }, (_, i) => `a${i}`).join(' | ');
    expect(why(`1. A ___ planet.\n= ${eleven}`)).toBe('Question 1 in the box: This question needs between 1 and 10 accepted answers; it has 11.');
    const ten = Array.from({ length: 10 }, (_, i) => `a${i}`).join(' | ');
    expect(why(`1. A ___ planet.\n= ${ten}`)).toBe('');
  });

  it('refuses text over the limits, in the server sentence, and takes it at the limit', () => {
    expect(why(`1. ${'x'.repeat(1001)}\na) w\n*b) x\nc) y\nd) z`)).toBe('Question 1 in the box: This question is longer than 1,000 characters.');
    expect(why(`1. ${'x'.repeat(1000)}\na) w\n*b) x\nc) y\nd) z`)).toBe('');
    expect(why(`1. Q?\na) ${'o'.repeat(201)}\n*b) x\nc) y\nd) z`)).toBe('Question 1 in the box: This question has an option longer than 200 characters.');
    expect(why(`1. A ___.\n= ${'a'.repeat(201)}`)).toBe('Question 1 in the box: This question has an accepted answer longer than 200 characters.');
    expect(why(`1. A ___.\n= ${'a'.repeat(200)}`)).toBe('');
  });

  it('keeps refused questions in the box, renumbered from 1, each warning naming its new number', () => {
    const paste = [CHOICE, '2. No mark?\na) w\nb) x\nc) y\nd) z', FILL.replace('2.', '3.'), '4. Name a planet.\n= Mars'].join('\n\n');
    const r = readQuizPaste(paste, 50);
    expect(r.added.length).toBe(2);
    expect(r.kept).toBe('1. No mark?\na) w\nb) x\nc) y\nd) z\n\n2. Name a planet.\n= Mars');
    expect(r.warnings).toEqual([
      'Question 1 in the box: It has no right answer marked with *.',
      'Question 2 in the box: It has no ___ for the blank, and no lettered options for a choice question.',
    ]);
  });

  it('adds what fits under the limit and leaves the rest in the box, saying how many places were left', () => {
    const paste = [1, 2, 3].map(n => `${n}. Q${n} ___\n= a`).join('\n\n');
    const r = readQuizPaste(paste, 2);
    expect(r.added.map(f => f.text)).toEqual(['Q1 ___', 'Q2 ___']);
    expect(r.kept).toBe('1. Q3 ___\n= a');
    expect(r.warnings).toEqual(['A quiz holds 50 questions and this one had 2 places left, so 1 question stays in the box.']);
    expect(readQuizPaste(paste, 0).warnings).toEqual(['A quiz holds 50 questions and this one had 0 places left, so 3 questions stay in the box.']);
  });

  it('reads nothing from an empty or unnumbered paste, and says it read no question', () => {
    expect(readQuizPaste('', 50)).toEqual({ added: [], kept: '', warnings: [], read: 0 });
    // Nothing read, nothing warned: the page says how to number. The box keeps it all.
    expect(readQuizPaste('Thủ đô của Việt Nam là ___.\n= Hà Nội', 50))
      .toEqual({ added: [], kept: 'Thủ đô của Việt Nam là ___.\n= Hà Nội', warnings: [], read: 0 });
    // "Câu 1:" numbers a question as "1." does.
    const cau = readQuizPaste('Câu 1: Thủ đô của Việt Nam là ___.\n= Hà Nội', 50);
    expect([cau.read, cau.added.length, cau.kept, cau.warnings]).toEqual([1, 1, '', []]);
    expect(readQuizPaste('1. A ___\n= a\n\n2. no blank\n= b', 50).read).toBe(2);
  });

  it('reads a block\'s first line as its text, even when it starts like an option', () => {
    const fill = readQuizPaste('1. B. Obama was the ___ president.\n= 44th', 50);
    expect(fill.added.map(f => [f.kind, f.text, f.accepted])).toEqual([['fill', 'B. Obama was the ___ president.', ['44th']]]);
    expect(fill.warnings).toEqual([]);
    const choice = readQuizPaste('1. A. Lincoln was which president?\na) 1st\nb) 3rd\n*c) 16th\nd) 44th', 50);
    expect(choice.added.map(f => [f.kind, f.text, f.options, f.correctIndex])).toEqual([['choice', 'A. Lincoln was which president?', ['1st', '3rd', '16th', '44th'], 2]]);
    // A first line that starts with = is the text too, not an accepted answer.
    expect(readQuizPaste('1. = sign: 2 + 2 ___ 4\n= =', 50).added.map(f => [f.text, f.accepted])).toEqual([['= sign: 2 + 2 ___ 4', ['=']]]);
  });

  it('reads the prompt\'s example in Windows line endings and inside a code fence, and refuses (a) options with a reason', () => {
    const p = fisherQuizPrompt();
    const example = p.slice(p.indexOf('1. Which planet'), p.indexOf('\n\nRules:'));
    const crlf = readQuizPaste(example.replace(/\n/g, '\r\n'), 50);
    expect(crlf.added.length).toBe(2);
    expect(JSON.stringify(crlf.added)).not.toContain('\\r');
    const fenced = readQuizPaste('Here you go:\n```text\n' + example + '\n```\n', 50);
    expect(fenced.added.length).toBe(2);
    expect(fenced.kept).toBe('Here you go:\n```text\n```');
    const paren = readQuizPaste('1. Q?\n(a) w\n*(b) x\n(c) y\n(d) z', 50);
    expect(paren.added).toEqual([]);
    expect(paren.kept).toBe('1. Q?\n(a) w\n*(b) x\n(c) y\n(d) z');
    expect(paren.warnings).toEqual(['Question 1 in the box: It has no ___ for the blank, and no lettered options for a choice question.']);
  });

  it('keeps the text before the first number at the top of the box, exactly as typed, with how to number it', () => {
    const r = readQuizPaste('Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid\n\n2. The sea is ___.\n= salty', 50);
    expect(r.added.map(f => f.text)).toEqual(['The sea is ___.']);
    expect(r.kept).toBe('Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid');
    expect(r.warnings).toEqual(['The text before the first number was not read; it stays at the top of the box. '
      + 'To add a question, start it with its number: 1. then its text.']);
    // Ahead of the refused ones, its own blank lines kept, and code fences said apart.
    const ai = readQuizPaste('Sure! Here are your questions.\n\nEnjoy:\n```\n1. No mark?\na) w\nb) x\nc) y\nd) z\n\n2. A ___.\n= a\n```', 50);
    expect(ai.added.map(f => f.text)).toEqual(['A ___.']);
    expect(ai.kept).toBe('Sure! Here are your questions.\n\nEnjoy:\n```\n```\n\n1. No mark?\na) w\nb) x\nc) y\nd) z');
    expect(ai.warnings).toEqual([
      'Question 1 in the box: It has no right answer marked with *.',
      'The text before the first number was not read; it stays at the top of the box. To add a question, start it with its number: 1. then its text.',
      'Lines starting with ``` were not read; they stay at the top of the box. Delete them when they are not needed.',
    ]);
  });

  it('after an Add, every non-blank line of the paste is in a question added or still in the box', () => {
    // A line's words, without its number or option letter: how both the box and a question hold it.
    const words = (line: string): string => line.trim().replace(/^\d+\s*[.)]\s*/, '').replace(/^\*?\s*[a-fA-F]\s*[.)]\s*/, '').trim();
    const lost = (paste: string, places: number): string[] => {
      const r = readQuizPaste(paste, places);
      const held = new Set([
        ...r.kept.split('\n'),
        ...r.added.flatMap(f => [...f.text.split('\n'), ...f.options.flatMap(o => o.split('\n')), ...f.accepted]),
      ].map(words));
      return paste.split('\n').filter(line => {
        const w = words(line);
        // A bare number holds no words.
        if (!w) return false;
        if (held.has(w)) return false;
        // An = line went into the accepted answers, one by one.
        return !(w.startsWith('=') && w.slice(1).split('|').map(a => a.trim()).filter(a => a).every(a => held.has(a)));
      });
    };
    const pastes: [string, number][] = [
      ['Capital of France?\na) Berlin\n*b) Paris\nc) Rome\nd) Madrid\n\n2. The sea is ___.\n= salty', 50],
      ['Sure! Here you go.\n```markdown\n1. Q?\na) w\n*b) x\nc) y\nd) z\n2. No mark?\na) w\nb) x\nc) y\nd) z\n3.\n4. A ___.\n= a | b\nHope this helps!\n```', 50],
      ['Intro\r\n1. One ___\r\n= a\r\n\r\n2. Two ___\r\n= b\r\n\r\n3. Three ___\r\n= c', 1],
      ['5. No blank here\n= x\n\n7. (a) style?\n(a) w\n*(b) x\n(c) y\n(d) z\n\n9. Two marks\n*a) w\n*b) x\nc) y\nd) z', 50],
      ['Notes first\n\n\nmore notes\n1. Fine ___\n= ok', 0],
    ];
    for (const [paste, places] of pastes) {
      expect(readQuizPaste(paste, places).warnings.join(' ')).not.toContain('options; only the first');
      expect(lost(paste, places)).withContext(paste).toEqual([]);
    }
    // The one exception, said in its own warning: options past the fourth of a question cut to four.
  });
});
