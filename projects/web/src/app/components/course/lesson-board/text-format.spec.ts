import { boardMarkdown } from '../../../shared/utils/board-markdown';
import { toStored } from './mention-text';
import { type Selected, type TextFormat, hasFormat, toggleFormat } from './text-format';

/** `[` and `]` stand for the ends of the selection, `|` for a caret. */
function at(marked: string): Selected {
  const caret = marked.indexOf('|');
  if (caret >= 0) return { text: marked.replace('|', ''), start: caret, end: caret };
  const start = marked.indexOf('[');
  const end = marked.indexOf(']') - 1;
  return { text: marked.replace('[', '').replace(']', ''), start, end };
}

const show = ({ text, start, end }: Selected) =>
  start === end ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}[${text.slice(start, end)}]${text.slice(end)}`;
const press = (marked: string, ...formats: TextFormat[]) => show(formats.reduce((s, f) => toggleFormat(s, f), at(marked)));
const html = (marked: string, ...formats: TextFormat[]) =>
  boardMarkdown(formats.reduce((s, f) => toggleFormat(s, f), at(marked)).text, []).trim();

describe('text format', () => {
  const ONE_LINE: [TextFormat, string, string][] = [
    ['bold', '**', 'strong'],
    ['italic', '*', 'em'],
    ['strike', '~~', 's'],
    ['code', '`', 'code'],
  ];

  for (const [format, sign, tag] of ONE_LINE) {
    it(`puts ${format} on and takes it off, and keeps the text selected`, () => {
      expect(press('say [hello] now', format)).toBe(`say ${sign}[hello]${sign} now`);
      expect(html('say [hello] now', format)).toBe(`<p>say <${tag}>hello</${tag}> now</p>`);
      expect(press('say [hello] now', format, format)).toBe('say [hello] now');
      expect(press(`say [${sign}hello${sign}] now`, format)).toBe('say [hello] now');
    });

    it(`${format}: leaves the spaces at the ends of the selection outside the signs`, () => {
      expect(html('say[ hello ]now', format)).toBe(`<p>say <${tag}>hello</${tag}> now</p>`);
    });

    it(`${format}: takes Vietnamese letters, an emoji and a web address`, () => {
      expect(html('[Tiếng Việt]', format)).toBe(`<p><${tag}>Tiếng Việt</${tag}></p>`);
      expect(html('[👩‍🏫]', format)).toBe(`<p><${tag}>👩‍🏫</${tag}></p>`);
      if (format !== 'code') expect(html('[https://b.c/d]', format)).toContain(`<${tag}><a href="https://b.c/d"`);
    });
  }

  it('puts two formats on one text, and takes each off alone', () => {
    expect(press('[a]', 'bold', 'italic')).toBe('***[a]***');
    expect(html('[a]', 'bold', 'italic')).toBe('<p><em><strong>a</strong></em></p>');
    expect(press('[a]', 'bold', 'italic', 'bold')).toBe('*[a]*');
    expect(press('[a]', 'bold', 'italic', 'italic')).toBe('**[a]**');
    expect(html('[a]', 'strike', 'bold', 'code')).toBe('<p><strong><s><code>a</code></s></strong></p>');
    expect(html('[a]', 'code', 'bold')).toBe('<p><strong><code>a</code></strong></p>');
    for (const [one] of ONE_LINE) {
      for (const [other] of ONE_LINE) {
        if (one !== other) expect(press('x [a] y', one, other, one, other)).withContext(`${one}, ${other}`).toBe('x [a] y');
      }
    }
  });

  it('says which formats the selection has', () => {
    expect(hasFormat(at('**[a]**'), 'bold')).toBeTrue();
    expect(hasFormat(at('**[a]**'), 'italic')).toBeFalse();
    expect(hasFormat(at('***[a]***'), 'italic')).toBeTrue();
    expect(hasFormat(at('**a** [b] **c**'), 'bold')).toBeFalse();
    expect(hasFormat(at('**a**[b]**c**'), 'bold')).toBeFalse();
    expect(hasFormat(at('[**a** and **b**]'), 'bold')).toBeFalse();
    expect(hasFormat(at('\\*[a]*'), 'italic')).toBeFalse();
    expect(hasFormat(at('[  ]'), 'bold')).toBeFalse();
  });

  it('puts a format on each line apart, after the signs that open it', () => {
    expect(html('[one\n\ntwo]', 'bold')).toBe('<p><strong>one</strong></p>\n<p><strong>two</strong></p>');
    const list = html('[- one\n- two\n1. three\n> four]', 'italic');
    for (const word of ['one', 'two', 'three', 'four']) expect(list).toContain(`<em>${word}</em>`);
    expect(press('[- one\n- two]', 'strike', 'strike')).toBe('- [one\n- two]');
    expect(press('[one\n\ntwo]', 'bold', 'italic', 'bold', 'italic')).toBe('[one\n\ntwo]');
  });

  it('finishes a format that only some of the lines have', () => {
    expect(press('[**one**\ntwo]', 'bold')).toBe('**[one**\n**two]**');
    expect(press('[~~one~~ two three]', 'strike')).toBe('~~[one two three]~~');
  });

  it('takes a format off a part of the text that has it', () => {
    expect(press('**[hello] world**', 'bold')).toBe('[hello] **world**');
    expect(press('**a [b] c**', 'bold', 'bold')).toBe('**a** **[b]** **c**');
    expect(press('`[hello] world`', 'code')).toBe('[hello] `world`');
    expect(press('~~[one] two~~', 'italic')).toBe('~~*[one]* two~~');
  });

  it('cuts a format in two where another one crosses it', () => {
    expect(html('**ab [cd** ef]', 'italic')).toBe('<p><strong>ab <em>cd</em></strong> <em>ef</em></p>');
    expect(html('~~[one~~ two]', 'italic')).toBe('<p><em><s>one</s> two</em></p>');
    expect(press('*[one* *two]*', 'italic')).toBe('[one two]');
    expect(html('a [b `c d]` e', 'bold')).toBe('<p>a <strong>b <code>c d</code></strong> e</p>');
  });

  it('leaves a sign out where beside it would only be text', () => {
    expect(html('[hello,]world', 'bold')).toBe('<p><strong>hello</strong>,world</p>');
  });

  it('never touches the signs of a link, and formats all of it or nothing', () => {
    for (const link of ['https://x.y/__init__.py', '[doc](https://x.y/_a_)', '<https://x.y/_a_>', 'https://x.y/?a=_b_&c=*d*e', 'https://b.c/a**b**c']) {
      const text = `see ${link} now`;
      const after = (chosen: string, ...pressed: TextFormat[]) => {
        const start = text.indexOf(chosen);
        const all = pressed.reduce((sel, format) => toggleFormat(sel, format), { text, start, end: start + chosen.length });
        expect(all.text.slice(all.start, all.end)).toBe(chosen === 'now' ? 'now' : link);
        return all.text;
      };
      expect(after('now', 'bold')).toBe(`see ${link} **now**`);
      expect(after(link, 'bold')).toBe(`see **${link}** now`);
      expect(after(link, 'italic', 'strike', 'italic', 'strike')).toBe(text);
      expect(after('://', 'strike')).toBe(`see ~~${link}~~ now`);
    }
    expect(press('*a* *it* <https://b.c> **b** [now]', 'bold')).toBe('*a* *it* <https://b.c> **b** **[now]**');
    expect(toggleFormat({ text: '*x* and [*it* is](https://b.c) *y*', start: 4, end: 7 }, 'bold').text)
      .toBe('*x* **and** [*it* is](https://b.c) *y*');
    expect(html('[see https://b.c/d.]', 'bold')).toContain('href="https://b.c/d"');
  });

  it('takes code off an address and a tagged name', () => {
    for (const chosen of ['https://b.c/d', 'https://b.c/a_b', 'http://localhost:4200', 'curl https://b.c/d', '@Linh Tran']) {
      const plain = { text: `see ${chosen} now`, start: 4, end: 4 + chosen.length };
      const coded = toggleFormat(plain, 'code', ['Linh Tran']);
      expect(coded.text).toBe(`see \`${chosen}\` now`);
      expect(toggleFormat(coded, 'code', ['Linh Tran'])).toEqual(plain);
    }
  });

  it('never touches the signs of a tagged name', () => {
    const tagged = toggleFormat(at('hi @An _B_ [now]'), 'bold', ['An _B_', 'An']);
    expect(show(tagged)).toBe('hi @An _B_ **[now]**');
    expect(show(toggleFormat(at('hi @An [_B_] now'), 'bold', ['An _B_', 'An']))).toBe('hi **[@An _B_]** now');
  });

  it('knows a line of inline code from the start of a code block', () => {
    expect(press('```code``` is good\n[next] line', 'bold')).toBe('```code``` is good\n**[next]** line');
    expect(press('> ```\n> [a]\n> ```', 'bold')).toBe('> ```\n> [a]\n> ```');
    // Without its code signs, this would hide the text in a code block.
    expect(press('`[~~~x]`\nmore', 'code')).toBe('`[~~~x]`\nmore');
  });

  it('leaves the formats of the rest of the line alone', () => {
    expect(press('**(x)** [hello,]world', 'bold')).toBe('**(x)** **[hello**,]world');
  });

  it('takes a format off where it left a comma out', () => {
    expect(press('[hello,]world', 'bold', 'bold')).toBe('[hello,]world');
  });

  it('leaves a code block alone when all the text is selected', () => {
    expect(html('[one\n```\n*a*\n```\ntwo]', 'bold')).toBe(
      '<p><strong>one</strong></p>\n<pre><code>*a*\n</code></pre>\n<p><strong>two</strong></p>');
    expect(press('```\n[never closed]', 'bold')).toBe('```\n[never closed]');
  });

  it('changes nothing where markdown cannot write it: `~~~a~~` is a code block', () => {
    expect(press('[~a]', 'strike')).toBe('[~a]');
  });

  it('never loses or adds a letter, whatever is pressed on whatever is selected', () => {
    const words = 'one two, (three) four';
    const plain = (text: string) => boardMarkdown(text, []).replace(/<[^>]+>/g, '').trim();
    const formats: TextFormat[] = ['bold', 'italic', 'strike', 'code'];
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 500; round++) {
      let text = words;
      const pressed: string[] = [];
      for (let i = 0; i < 6; i++) {
        const [start, end] = [random(text.length + 1), random(text.length + 1)].sort((a, b) => a - b);
        if (start === end) continue;
        const format = formats[random(4)];
        pressed.push(show({ text, start, end }), format);
        text = toggleFormat({ text, start, end }, format).text;
      }
      expect(plain(text)).withContext(pressed.join('  ')).toBe(words);
    }
  });

  it('quotes whole lines and takes the quote off', () => {
    expect(press('o[ne\n\ntw]o', 'quote')).toBe('[> one\n>\n> two]');
    expect(press('o[ne\ntw]o', 'quote', 'quote')).toBe('[one\ntwo]');
    expect(html('[one]\ntwo', 'quote')).toBe('<blockquote>\n<p>one</p>\n</blockquote>\n<p>two</p>');
    expect(html('> one\n> [two]', 'quote')).toBe('<blockquote>\n<p>one</p>\n</blockquote>\n<p>two</p>');
    expect(html('[one]', 'bold', 'quote')).toBe('<blockquote>\n<p><strong>one</strong></p>\n</blockquote>');
  });

  it('makes several lines a code block and back', () => {
    expect(press('[a\nb]', 'code')).toBe('```\n[a\nb]\n```');
    expect(html('x\n[a\nb]\ny', 'code')).toBe('<p>x</p>\n<pre><code>a\nb\n</code></pre>\n<p>y</p>');
    expect(press('x\n[a\nb]\ny', 'code', 'code')).toBe('x\n[a\nb]\ny');
    expect(press('[```\na\n```]', 'code')).toBe('[a]');
  });

  it('writes code that holds backticks', () => {
    expect(html('[a ` b]', 'code')).toBe('<p><code>a ` b</code></p>');
    expect(html('[`a]', 'code')).toBe('<p><code>`a</code></p>');
    expect(press('x [`a] y', 'code', 'code')).toBe('x [`a] y');
    expect(html('[```\na\n```\nb]', 'code')).toBe('<pre><code>```\na\n```\nb\n</code></pre>');
  });

  it('opens a pair around a caret, and takes it away', () => {
    expect(press('say |', 'bold')).toBe('say **|**');
    expect(press('say |', 'bold', 'bold')).toBe('say |');
  });

  it('does nothing to blank text', () => {
    expect(press('a[  ]b', 'bold')).toBe('a[  ]b');
  });

  it('keeps a tag a tag, except in code', () => {
    const an = { id: 'usr_an', name: 'An', avatarUrl: null };
    for (const format of ['bold', 'italic', 'strike', 'quote'] as const) {
      expect(toStored(toggleFormat(at('Hi [@An] there'), format).text, [an])).withContext(format).toContain('<@usr_an>');
    }
    expect(toStored(toggleFormat(at('Hi [@An] there'), 'code').text, [an])).toBe('Hi `@An` there');
  });
});
