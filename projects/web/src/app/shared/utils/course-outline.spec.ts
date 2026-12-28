import { CurrentModule, outlineCount, parseOutline, previewOutline, titleKey } from './course-outline';
import { outlinePlaceholder, outlinePrompt } from './fast-create-prompts';

const m = (title: string, ...lessons: string[]) => ({ title, lessons });
const current = (title: string, ...lessons: string[]): CurrentModule => ({ title, lessons: lessons.map(t => ({ title: t })) });

describe('parseOutline', () => {
  it('reads a number as a module and a dash as a lesson in it', () => {
    expect(parseOutline('1. Present tenses\n- Present simple\n- Present continuous\n\n2. Past tenses\n- Past simple')).toEqual({
      modules: [m('Present tenses', 'Present simple', 'Present continuous'), m('Past tenses', 'Past simple')],
      unread: [],
    });
  });

  it('reads the example inside the AI prompt, and the one inside the empty box, with nothing left over', () => {
    const prompt = outlinePrompt();
    const example = prompt.slice(prompt.indexOf('1. First'), prompt.indexOf('Rules:'));
    expect(parseOutline(example)).toEqual({
      modules: [m('First module title', 'First lesson title', 'Second lesson title'), m('Second module title', 'First lesson title')],
      unread: [],
    });
    expect(parseOutline(outlinePlaceholder()).modules.length).toBe(2);
    expect(parseOutline(outlinePlaceholder()).unread).toEqual([]);
  });

  it('ends the prompt where the teacher\'s material goes', () => {
    expect(outlinePrompt().endsWith('Material and instructions from the teacher:\n')).toBeTrue();
  });

  for (const line of [
    '1. Tenses', '1) Tenses', ' 1.Tenses', 'Module 1: Tenses', 'module 1. Tenses', 'MODULE 1 - Tenses', 'Module 1 – Tenses', 'Module I: Tenses', 'Chương 1: Tenses',
    'Chương 1: Tenses'.normalize('NFD'), 'Chuong 1) Tenses', '1. Module 1: Tenses', '1. Chương 1: Tenses', '**1. Tenses**', '1. **Tenses**',
    '**Module 1:** Tenses', '## 1. Tenses', '### Module 1: Tenses', '1.   Tenses  ',
  ]) {
    it(`starts a module on "${line}"`, () => {
      expect(parseOutline(`${line}\n- a`)).toEqual({ modules: [m('Tenses', 'a')], unread: [] });
    });
  }

  for (const line of ['- Verbs', '* Verbs', '• Verbs', '– Verbs', '   - Verbs', '-Verbs', '1.1 Verbs', '1.1. Verbs', '  1.1) Verbs', '- 1.1 Verbs',
    '1.1: Verbs', '1.1 - Verbs', '+ Verbs', '▪ Verbs', '\uf0b7\tVerbs', 'o\tVerbs', 'a) Verbs',
    '   1. Verbs', '\t1. Verbs', '- **Verbs**', '**1.1 Verbs**']) {
    it(`reads "${line}" as a lesson`, () => {
      expect(parseOutline(`1. Tenses\n${line}`)).toEqual({ modules: [m('Tenses', 'Verbs')], unread: [] });
    });
  }

  it('reads plain numbers as lessons when the modules are written "Module 1:"', () => {
    expect(parseOutline('Module 1: A\n1. one\n2. two\nModule 2: B\n1. three').modules).toEqual([m('A', 'one', 'two'), m('B', 'three')]);
  });

  for (const [name, text, modules] of [
    ['Chương and Bài', 'Chương 1: Hàm số\nBài 1: Khái niệm\nBài 2: Đồ thị\nChương 2: Giới hạn\nBài 3: Dãy số',
      [m('Hàm số', 'Bài 1: Khái niệm', 'Bài 2: Đồ thị'), m('Giới hạn', 'Bài 3: Dãy số')]],
    ['headings', '# Toán 11\n## Chương I: Hàm số\n### Bài 1: Khái niệm', [m('Hàm số', 'Bài 1: Khái niệm')]],
    ['Unit and numbers', 'Unit 1: Hello\n1. Greeting\n2. Names\nUnit 2: Family\n1. Mum',
      [m('Unit 1: Hello', 'Greeting', 'Names'), m('Unit 2: Family', 'Mum')]],
    ['Roman and plain numbers', 'I. Hàm số\n1. Khái niệm\n2. Đồ thị\nII. Giới hạn\n1. Dãy số',
      [m('Hàm số', 'Khái niệm', 'Đồ thị'), m('Giới hạn', 'Dãy số')]],
    ['Roman and 2.1', 'I. A\n1.1 one\nII. B\n2.1 two', [m('A', 'one'), m('B', 'two')]],
    ['Bài as the outer level', 'Bài 1: Chào hỏi\n- Từ vựng\n- Ngữ pháp\nBài 2: Gia đình\n- Từ vựng',
      [m('Bài 1: Chào hỏi', 'Từ vựng', 'Ngữ pháp'), m('Bài 2: Gia đình', 'Từ vựng')]],
    ['a week with no title', 'Week 1\n- a\nWeek 2\n- b', [m('Week 1', 'a'), m('Week 2', 'b')]],
    ['several chapters at once', 'Chương 1-2: Ôn tập\n- a', [m('Chương 1-2: Ôn tập', 'a')]],
    ['a dash before a number', 'Module 1 - 5 senses\n- a', [m('5 senses', 'a')]],
  ] as [string, string, ReturnType<typeof m>[]][]) {
    it(`reads a document with ${name}`, () => {
      expect(parseOutline(text).modules).toEqual(modules);
      expect(parseOutline(text.normalize('NFD')).modules.map(x => x.lessons.length)).toEqual(modules.map(x => x.lessons.length));
    });
  }

  it('takes a sentence that starts with a module\'s name for a sentence', () => {
    for (const note of ['Module 2 also covers irregular verbs, as you asked.', 'Chương 2 được giữ nguyên theo tài liệu.', 'Module 1 and 2 keep your titles.']) {
      const outline = '1. A\n- a\n2. B\n- b';
      const modules = [m('A', 'a'), m('B', 'b')];
      expect(parseOutline(`${outline}\n${note}`)).toEqual({ modules, unread: [note] });
      expect(parseOutline(`${note}\n${outline}`)).toEqual({ modules, unread: [note] });
    }
  });

  it('gives back the lessons under a heading it does not know, never the module above', () => {
    for (const heading of ['Final review', '## Final review', '**Final review**']) {
      expect(parseOutline(`1. A\n- a\n${heading}\n- Mock test\n2. B\n- b`)).toEqual({
        modules: [m('A', 'a'), m('B', 'b')], unread: [heading, '- Mock test'],
      });
    }
    // a sentence, or a line before the first lesson, is no such heading
    expect(parseOutline('1. A\nIn this module\n- a\nWe practise it.\n- b').modules).toEqual([m('A', 'a', 'b')]);
    expect(parseOutline('Chương 1: A\nBài 1: a\nMục tiêu\nBài 2: b').modules).toEqual([m('A', 'Bài 1: a', 'Bài 2: b')]);
  });

  it('gives back what stands below a lesson', () => {
    expect(parseOutline('1. A\n- a\n    - deep\n- b')).toEqual({ modules: [m('A', 'a', 'b')], unread: ['- deep'] });
    expect(parseOutline('Chương 1: A\n- Mục tiêu\nBài 1: a\n- Định nghĩa\nBài 2: b')).toEqual({
      modules: [m('A', 'Bài 1: a', 'Bài 2: b')], unread: ['- Mục tiêu', '- Định nghĩa'],
    });
  });

  it('drops the numbers of lessons only when all of them count', () => {
    expect(parseOutline('1. A\n- 1.1 one\n- 1.2 two').modules).toEqual([m('A', 'one', 'two')]);
    expect(parseOutline('1. A\n- one\n- two\n- 1.3 litres of water').modules).toEqual([m('A', 'one', 'two', '1.3 litres of water')]);
  });

  it('reads an outline that is indented as a whole', () => {
    expect(parseOutline('  1. A\n  - one\n  2. B').modules).toEqual([m('A', 'one'), m('B')]);
  });

  it('keeps numbers and signs that belong to a title', () => {
    expect(parseOutline([
      '1. 5 senses', '- 3.14 and circles', '- 2**3 and 4**2', '- The __init__ method', '- Lesson 1: Hello', '- Well-being',
      '2. 100% ready', '3. Module 5 of the exam', '4. Chapter 1: Hello',
    ].join('\n'))).toEqual({
      modules: [
        m('5 senses', '3.14 and circles', '2**3 and 4**2', 'The __init__ method', 'Lesson 1: Hello', 'Well-being'),
        m('100% ready'), m('Module 5 of the exam'), m('Chapter 1: Hello'),
      ],
      unread: [],
    });
  });

  it('names the lines it does not read, as typed, and never reads a lesson with no module', () => {
    expect(parseOutline('Here is your outline:\n- lost\n1. A\n- one\n   Some note  \n3.14 is pi\n1.1.1 Deep')).toEqual({
      modules: [m('A', 'one')],
      unread: ['Here is your outline:', '- lost', 'Some note', '3.14 is pi', '1.1.1 Deep'],
    });
  });

  it('passes over fences, drawn lines and blank lines without a word', () => {
    expect(parseOutline('```text\r\n1. A\r\n\r\n---\r\n- one\r\n* * *\r\n```\r\n')).toEqual({ modules: [m('A', 'one')], unread: [] });
  });

  it('keeps a module whose title is missing, so its lessons do not land in the one above', () => {
    expect(parseOutline('1. A\n- one\nModule 2\n- two').modules).toEqual([m('A', 'one'), m('', 'two')]);
    expect(parseOutline('1.\n- one').modules).toEqual([m('', 'one')]);
  });

  it('reads nothing from an empty box', () => {
    expect(parseOutline(' \n ')).toEqual({ modules: [], unread: [] });
  });
});

describe('titleKey', () => {
  it('passes over capitals, spaces and the Unicode form, and keeps accents apart', () => {
    expect(titleKey('  Thì  HIỆN\u00a0Tại '.normalize('NFD'))).toBe(titleKey('thì hiện tại'));
    expect(titleKey('thi hien tai')).not.toBe(titleKey('thì hiện tại'));
  });
});

describe('previewOutline', () => {
  it('counts new modules and their lessons', () => {
    const preview = previewOutline([m('A', 'one', 'two'), m('B')], []);
    expect([preview.addedModules, preview.addedLessons, preview.blocked]).toEqual([2, 2, '']);
    expect(preview.modules.map(x => x.into)).toEqual([null, null]);
    expect(preview.request).toEqual([m('A', 'one', 'two'), m('B')]);
  });

  it('puts lessons in the module of the course with that title and skips those it has', () => {
    const preview = previewOutline([m('present  TENSES', 'Present simple', 'Present perfect')], [
      current('Intro'), current('Present tenses', 'present simple'), current('Present tenses', 'Present perfect'),
    ]);
    expect(preview.modules[0].into).toBe(2);
    expect(preview.modules[0].lessons.map(l => l.state)).toEqual(['there', 'new']);
    expect([preview.addedModules, preview.addedLessons]).toEqual([0, 1]);
  });

  it('joins a module written twice and sends a repeated lesson once', () => {
    const preview = previewOutline([m('A', 'one'), m('B'), m('a', 'One', 'two')], []);
    expect(preview.modules.map(x => x.title)).toEqual(['A', 'B']);
    expect(preview.modules[0].lessons.map(l => l.state)).toEqual(['new', 'twice', 'new']);
    expect(preview.request).toEqual([m('A', 'one', 'two'), m('B')]);
    expect([preview.addedModules, preview.addedLessons]).toEqual([2, 2]);
  });

  it('says what blocks it: a missing title, a long one, too many modules or lessons', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
    expect(previewOutline([m('', 'one'), m('', 'two')], []).modules.length).toBe(2);
    expect(previewOutline([m('', 'one')], []).blocked).toContain('no title');
    expect(previewOutline([m('A', 'x'.repeat(501))], []).blocked).toContain('over 500');
    expect(previewOutline([m('A', 'x'.repeat(500))], []).blocked).toBe('');
    expect(previewOutline(many(101).map(t => m(t)), []).blocked).toContain('at most 100 modules');
    expect(previewOutline(many(100).map(t => m(t)), []).blocked).toBe('');
    expect(previewOutline([m('A', ...many(501))], []).blocked).toContain('at most 500 lessons');
    expect(previewOutline([m('A', ...many(500))], []).blocked).toBe('');
  });
});

describe('outlineCount', () => {
  it('words both numbers and leaves a zero out', () => {
    expect(outlineCount(3, 14)).toBe('3 modules and 14 lessons');
    expect(outlineCount(1, 0)).toBe('1 module');
    expect(outlineCount(0, 1)).toBe('1 lesson');
    expect(outlineCount(0, 0)).toBe('');
  });
});
