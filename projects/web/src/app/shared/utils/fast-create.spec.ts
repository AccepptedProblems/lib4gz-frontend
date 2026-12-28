import { ExerciseType } from '@shared/models/enums';
import { parseFastCreate, splitAnswers, splitNumbered, unreadLines } from './fast-create';

describe('splitNumbered', () => {
  it('returns nothing for blank text', () => {
    expect(splitNumbered('   \n')).toEqual([]);
  });

  it('splits on 1. and 1) and strips the number', () => {
    expect(splitNumbered('1. one\n2) two')).toEqual(['one', 'two']);
  });

  it('attaches continuation lines to the item above', () => {
    expect(splitNumbered('1. first\nmore\n2. second')).toEqual(['first\nmore', 'second']);
  });

  it('drops text before the first numbered line', () => {
    expect(splitNumbered('Here are your answers:\n1. a\n2. b')).toEqual(['a', 'b']);
  });

  it('strips code fences', () => {
    expect(splitNumbered('```\n1. a\n2. b\n```')).toEqual(['a', 'b']);
  });
});

describe('splitNumbered forms', () => {
  const accepted = [
    '1.', '1)', 'Câu 1:', 'Câu 1.', 'Câu 1)', 'câu 2:', 'CÂU 3:', 'Cau 4:',
    'Câu 5:', 'Question 6:', 'question 7.', 'Q8.', 'Q 9)', 'q10:', 'Bài 11:', 'Bai 12.',
    'Bài 13:', '  Câu 14:', '   1.', 'Question 12)',
  ];

  it('reads a digit straight after `)` or `:` as the question\'s text: only a dot makes a decimal', () => {
    expect(splitNumbered('1)2+2=?')).toEqual(['2+2=?']);
    expect(splitNumbered('Câu 1:5+3=?')).toEqual(['5+3=?']);
    expect(splitNumbered('Câu 1 :2 x')).toEqual(['2 x']);
    expect(splitNumbered('Q2)7')).toEqual(['7']);
  });
  for (const prefix of accepted) {
    it(`starts a question on "${prefix}" and strips it`, () => {
      expect(splitNumbered(`${prefix} x\nmore`)).toEqual(['x\nmore']);
      expect(splitNumbered(`${prefix}x`)).toEqual(['x']);
    });
  }

  const refused = [
    '1: x', '3.14 is pi', '1.5 m', 'Câu 1.5 x', '3 .14', 'Q1 .5', 'Câu: x', 'Câux 1: x', 'Quest 1: x',
    'Because 1. x', 'see Câu 1: x', 'a 1. x', 'Quiz 1. x', 'Queen 2) x', 'Qua 3: x', 'q. x',
    'Cauliflower 1. x', 'Questions 1-5:', 'Q1 2020 revenue',
  ];
  for (const line of refused) {
    it(`does not start a question on "${line}"`, () => {
      expect(splitNumbered(line)).toEqual([]);
      expect(splitNumbered(`1. q\n${line}`)).toEqual([`q\n${line}`]);
    });
  }

  it('keeps 3.14 is pi as a continuation line', () => {
    expect(splitNumbered('Câu 1: What is\n3.14 is pi\nCâu 2: next')).toEqual(['What is\n3.14 is pi', 'next']);
  });

  it('treats unreadLines by the same rule', () => {
    expect(unreadLines('intro\n3.14 is pi\nCâu 1: a\nmore')).toEqual(['intro', '3.14 is pi']);
    expect(unreadLines('Câu 1: a')).toEqual([]);
  });
});

describe('splitAnswers', () => {
  it('keeps the student reading: 1.5 is answer 5, Câu 1: is nothing', () => {
    expect(splitAnswers('1.5')).toEqual(['5']);
    expect(splitAnswers('Câu 1: x')).toEqual([]);
    expect(splitAnswers('1. one\n2) two\nmore')).toEqual(['one', 'two\nmore']);
    expect(splitAnswers('Here:\n1. a\n```\n2. b')).toEqual(['a', 'b']);
    expect(splitAnswers('   \n')).toEqual([]);
  });
});

describe('splitNumbered against splitAnswers', () => {
  it('agrees on 1,000 seeded texts that hold none of the new forms', () => {
    let seed = 12345;
    const next = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const shapes: ((i: number) => string)[] = [
      i => `${i}. text ${i}`,
      i => `${i}) text`,
      i => `  ${i} .  spaced`,
      i => `${i}\t) tab`,
      () => 'a) option',
      () => '*B. correct option',
      () => 'c. another',
      () => '',
      () => '   ',
      () => 'free text line',
      () => '    indented text',
      () => '```',
      () => '```js',
      () => 'it costs 3 dollars, see 2. above',
      () => 'x = 5) maybe',
      () => 'Here are your answers:',
    ];
    for (let t = 0; t < 1000; t++) {
      const lines: string[] = [];
      const n = 1 + next(12);
      for (let k = 0; k < n; k++) lines.push(shapes[next(shapes.length)](1 + next(30)));
      const text = lines.join('\n');
      expect(splitNumbered(text)).withContext(`splitNumbered vs splitAnswers on ${JSON.stringify(text)}`).toEqual(splitAnswers(text));
    }
  });
});

describe('unreadLines', () => {
  it('gives what splitNumbered drops, as typed: the lines before the first number, then the fences', () => {
    expect(unreadLines('\nHere:\n\n  indented\n```js\n1. a\nmore\n```\n2. b\n')).toEqual(['Here:', '', '  indented', '```js', '```']);
    expect(unreadLines('1. a\n2. b')).toEqual([]);
    expect(unreadLines('')).toEqual([]);
  });
});

describe('parseFastCreate', () => {
  const mc = (text: string) => parseFastCreate(ExerciseType.MULTIPLE_CHOICE, text);

  it('keeps written-answer blocks as plain content', () => {
    const [q] = parseFastCreate(ExerciseType.TEXT_ANSWER, '1. Explain\nmore');
    expect(q).toEqual({ content: 'Explain\nmore', meta: {}, warnings: [] });
  });

  it('reads options and the starred correct answer', () => {
    const [q] = mc('1. Capital of France?\na) Berlin\n*b) Paris\nc) Rome');
    expect(q.content).toBe('Capital of France?');
    expect(q.meta['options']).toEqual([
      { text: 'Berlin', isCorrect: false },
      { text: 'Paris', isCorrect: true },
      { text: 'Rome', isCorrect: false },
    ]);
    expect(q.warnings).toEqual([]);
  });

  it('accepts a) a. A) A. as option markers', () => {
    const [q] = mc('1. Q\na) one\nb. two\nC) three\nD. four');
    expect(q.meta['options'].map((o: any) => o.text)).toEqual(['one', 'two', 'three', 'four']);
  });

  it('keeps multi-line question text before the first option', () => {
    const [q] = mc('1. Line one\nline two\na) x\nb) y');
    expect(q.content).toBe('Line one\nline two');
  });

  it('warns and marks nothing when no option is starred', () => {
    const [q] = mc('1. Q\na) x\nb) y');
    expect(q.meta['options'].some((o: any) => o.isCorrect)).toBeFalse();
    expect(q.warnings).toContain('No correct answer marked');
  });

  it('tops up to two options when fewer are given', () => {
    const [q] = mc('1. Q\n*a) only');
    expect(q.meta['options']).toEqual([
      { text: 'only', isCorrect: true },
      { text: '', isCorrect: false },
    ]);
    expect(q.warnings).toEqual(['Fewer than 2 options']);
  });

  it('keeps only the first six options', () => {
    const [q] = mc('1. Q\n*a) 1\nb) 2\nc) 3\nd) 4\ne) 5\nf) 6\na) 7');
    expect(q.meta['options'].length).toBe(6);
    expect(q.warnings).toEqual(['Only the first 6 options are kept']);
  });

  it('parses several questions separated by blank lines', () => {
    const qs = mc('1. A\n*a) x\nb) y\n\n2. B\na) p\n*b) q');
    expect(qs.map(q => q.content)).toEqual(['A', 'B']);
    expect(qs[1].meta['options'][1].isCorrect).toBeTrue();
  });
});
