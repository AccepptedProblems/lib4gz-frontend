import { SecurityContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { BoardPerson } from '../models';
import { boardMarkdown } from './board-markdown';

const HOSTILE_NAME = '<img src=x onerror=alert(1)></span><script>alert(1)</script> **b** [l](https://e.vil) & "q"';

const PEOPLE: BoardPerson[] = [
  { id: 'usr_an', name: 'An Nguyen', avatarUrl: null },
  { id: 'usr_evil', name: HOSTILE_NAME, avatarUrl: null },
  { id: 'usr_url', name: 'https://e.vil/x', avatarUrl: null },
];

/** Every element the board may show, with the attributes it may carry. */
const ALLOWED: Record<string, string[]> = {
  P: [], BR: [], STRONG: [], EM: [], S: [], CODE: [], PRE: [], BLOCKQUOTE: [], UL: [], LI: [],
  OL: ['start'],
  A: ['href', 'title', 'target', 'rel'],
  SPAN: ['class'],
};

/** Parsed without running or loading anything. */
function parse(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, 'text/html').body;
}

function render(text: string): HTMLElement {
  return parse(boardMarkdown(text, PEOPLE));
}

function expectOnlyAllowed(root: HTMLElement): void {
  for (const el of Array.from(root.querySelectorAll('*'))) {
    const attributes = ALLOWED[el.tagName];
    expect(attributes).withContext(`element ${el.tagName}`).toBeDefined();
    for (const name of el.getAttributeNames()) {
      expect(attributes ?? []).withContext(`attribute of ${el.tagName}`).toContain(name);
    }
    if (el.tagName === 'A') {
      expect(el.getAttribute('href')).toMatch(/^https?:\/\//i);
      expect(el.getAttribute('rel')).toBe('noopener noreferrer');
      expect(el.getAttribute('target')).toBe('_blank');
    }
    if (el.tagName === 'SPAN') expect(el.className).toBe('board-mention');
  }
  const comments = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  expect(comments.nextNode()).withContext('HTML comment').toBeNull();
}

describe('boardMarkdown', () => {
  describe('the rules that are on', () => {
    const cases: [string, string, string][] = [
      ['bold', '**a**', '<p><strong>a</strong></p>'],
      ['italic', '*a* _b_', '<p><em>a</em> <em>b</em></p>'],
      ['strikethrough', '~~a~~', '<p><s>a</s></p>'],
      ['inline code', '`a`', '<p><code>a</code></p>'],
      ['code block', '```js\na\n```', '<pre><code>a\n</code></pre>'],
      ['quote', '> a', '<blockquote>\n<p>a</p>\n</blockquote>'],
      ['bullet list', '- a\n- b', '<ul>\n<li>a</li>\n<li>b</li>\n</ul>'],
      ['numbered list', '1. a\n2. b', '<ol>\n<li>a</li>\n<li>b</li>\n</ol>'],
      ['link', '[a](https://b.c/d)', '<p><a href="https://b.c/d" target="_blank" rel="noopener noreferrer">a</a></p>'],
      ['link in angle brackets', '<http://b.c>', '<p><a href="http://b.c" target="_blank" rel="noopener noreferrer">http://b.c</a></p>'],
      ['line break as typed', 'a\nb', '<p>a<br>\nb</p>'],
      ['link with no address stays text', '[**a**]()', '<p>[<strong>a</strong>]()</p>'],
      ['escaped sign', '\\*a\\*', '<p>*a*</p>'],
    ];
    for (const [name, text, html] of cases) {
      it(name, () => expect(render(text).innerHTML.trim()).toBe(html));
    }
  });

  describe('bare addresses', () => {
    function links(text: string): string[] {
      return Array.from(render(text).querySelectorAll('a'), a => a.textContent!);
    }

    it('become links like any other', () => {
      expect(render('see https://b.c/d?x=1&y=2#z now').innerHTML.trim()).toBe(
        '<p>see <a href="https://b.c/d?x=1&amp;y=2#z" target="_blank" rel="noopener noreferrer">https://b.c/d?x=1&amp;y=2#z</a> now</p>');
      expect(links('http://b.c HTTPS://E.f\nhttps://g.h/a_b_c')).toEqual(['http://b.c', 'HTTPS://E.f', 'https://g.h/a_b_c']);
    });

    it('end before the punctuation, brackets, quotes and marks around them', () => {
      for (const text of ['#.', '#,', '#!', '#?', '#;', '#:', '#...', '(#)', '[#]', '{#}', '"#"', "'#'", '**#**', '*#*', '~~#~~', '_#_', '__#__', '~~**#**~~']) {
        expect(links(text.replace('#', 'https://b.c/d'))).withContext(text).toEqual(['https://b.c/d']);
      }
      expect(render('~~https://b.c/d~~').querySelector('s a')).not.toBeNull();
      expect(links('https://b.c/a_(b)')).toEqual(['https://b.c/a_(b)']);
    });

    it('stay text in code', () => {
      expect(links('`https://b.c`')).toEqual([]);
      expect(links('```\nhttps://b.c\n```')).toEqual([]);
      expect(links('    https://b.c')).toEqual([]);
    });

    it('do not nest inside a link', () => {
      expect(links('[a https://b.c](https://e.f)')).toEqual(['a https://b.c']);
      expect(links('<https://b.c>')).toEqual(['https://b.c']);
      // Read as a string: a browser's parser would pull nested links apart.
      const html = boardMarkdown('[a <https://b.c> d](https://e.f) [<https://b.c>]()', PEOPLE);
      expect(html.replaceAll(' target="_blank" rel="noopener noreferrer"', '')).toBe(
        '<p><a href="https://e.f">a https://b.c d</a> [<a href="https://b.c">https://b.c</a>]()</p>\n');
    });

    it('end before a mention, and a name that is an address is no link', () => {
      expect(links('https://b.c/<@usr_an>')).toEqual(['https://b.c/']);
      const root = render('https://b.c/<@usr_url>');
      expect(root.querySelector('a')!.getAttribute('href')).toBe('https://b.c/');
      expect(root.querySelector('.board-mention')!.innerHTML).toBe('@https://e.vil/x');
    });
  });

  it('keeps the text of deeply nested quotes and lists', () => {
    expect(render(`${'>'.repeat(90)} end`).textContent!.trim()).toBe('end');
    const list = Array.from({ length: 40 }, (_, i) => `${'  '.repeat(i)}- a${i}`).join('\n');
    expect(render(list).textContent).toContain('a39');
  });

  it('renders the longest nested texts fast', () => {
    const started = performance.now();
    for (const part of ['>', '> - ', '[**', '*_', '[a](https://b.c', 'https://', 'https://b.c(', '<@usr_']) {
      boardMarkdown(part.repeat(2000 / part.length), PEOPLE);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  describe('mentions', () => {
    it('shows the name highlighted, inside other marks too', () => {
      expect(render('hi **<@usr_an>**!').innerHTML.trim())
        .toBe('<p>hi <strong><span class="board-mention">@An Nguyen</span></strong>!</p>');
    });

    it('shows a name holding HTML and markdown as its exact text', () => {
      const root = render('<@usr_evil>');
      expect(root.querySelector('.board-mention')!.textContent).toBe(`@${HOSTILE_NAME}`);
      expect(root.querySelectorAll('*').length).toBe(2);
    });

    it('leaves a token of an unknown person as plain text', () => {
      const root = render('<@usr_gone_> and _b_');
      expect(root.querySelector('.board-mention')).toBeNull();
      expect(root.textContent!.trim()).toBe('<@usr_gone_> and b');
    });

    it('leaves a token inside code or behind a backslash as typed', () => {
      for (const text of ['`<@usr_an>`', '```\n<@usr_an>\n```', '\\<@usr_an>']) {
        const root = render(text);
        expect(root.querySelector('.board-mention')).withContext(text).toBeNull();
        expect(root.textContent!.trim()).withContext(text).toBe('<@usr_an>');
      }
    });

    it('does not put a name into a link address', () => {
      const link = render('[a](https://b.c/<@usr_an>)').querySelector('a')!;
      expect(link.getAttribute('href')).toBe('https://b.c/%3C@usr_an%3E');
    });

    it('carries nobody over to the next text', () => {
      boardMarkdown('<@usr_an>', PEOPLE);
      expect(boardMarkdown('<@usr_an>', [])).toBe('<p>&lt;@usr_an&gt;</p>\n');
    });
  });

  describe('hostile input', () => {
    // [name, text, links it may render]
    const cases: [string, string, number][] = [
      ['script tag', '<script>alert(1)</script>', 0],
      ['script block between paragraphs', 'a\n\n<script>\nalert(1)\n</script>\n\nb', 0],
      ['img with onerror', '<img src=x onerror=alert(1)>', 0],
      ['svg with onload', '<svg/onload=alert(1)>', 0],
      ['iframe', '<iframe srcdoc="<script>alert(1)</script>"></iframe>', 0],
      ['style tag', '<style>*{display:none}</style>', 0],
      ['raw link tag', '<a href="javascript:alert(1)">x</a>', 0],
      ['closing tags', '</p></div><b onmouseover=alert(1)>x', 0],
      ['HTML comment', '<!-- a --><!--><img src=x onerror=alert(1)>-->', 0],
      ['CDATA and processing instruction', '<![CDATA[<b>]]><?php a ?>', 0],
      ['entity-encoded tag', '&lt;img src=x onerror=alert(1)&gt; &#60;script&#62;', 0],
      ['HTML in a code span', '`</code><img src=x onerror=alert(1)>`', 0],
      ['HTML in a code block', '```\n</code></pre><script>alert(1)</script>\n```', 0],
      ['HTML in an indented code block', '    </code></pre><script>alert(1)</script>', 0],
      ['attribute in the word after a fence', '```x"onclick="alert(1)\na\n```', 0],
      ['class in the word after a fence', '```a&#32;board-mention\na\n```', 0],
      ['heading', '# a', 0],
      ['underlined heading', 'a\n===\n\nb\n---', 0],
      ['rule', '***\n\n---', 0],
      ['table', '| a | b |\n| - | - |\n| 1 | 2 |', 0],
      ['picture', '![a](javascript:alert(1)) ![a](data:image/svg+xml,x)', 0],
      ['picture on the web is a plain link', '![a](https://b.c/d.png)', 1],
      ['javascript: link', '[a](javascript:alert(1))', 0],
      ['javascript: link in capitals', '[a](JaVaScRiPt:alert(1))', 0],
      ['javascript: link in angle brackets', '[a](< javascript:alert(1)>)', 0],
      ['javascript: with a tab inside', '[a](<java\tscript:alert(1)>)', 0],
      ['javascript: with a control character first', '[a](\u0001javascript:alert(1))', 0],
      ['javascript: with an encoded letter', '[a](java&#115;cript:alert(1))', 0],
      ['javascript: with an encoded colon', '[a](javascript&colon;alert(1)) [a](javascript&#x3A;alert(1))', 0],
      ['javascript: with an encoded tab or line break', '[a](java&Tab;script:alert(1)) [a](java&NewLine;script:alert(1))', 0],
      ['javascript: with a backslash', '[a](javascript\\:alert(1))', 0],
      ['javascript: with percent signs', '[a](javascript%3Aalert(1))', 0],
      ['javascript: holding a good address links only that address', '[a](javascript:alert(1)//https://b.c)', 1],
      ['javascript: autolink', '<javascript:alert(1)>', 0],
      ['data: link', '[a](data:text/html;base64,PHNjcmlwdD4=)', 0],
      ['data: autolink', '<data:text/html,x>', 0],
      ['vbscript:, file:, blob: and mailto: links', '[a](vbscript:x) [a](file:///etc/passwd) [a](blob:x) [a](mailto:a@b.c)', 0],
      ['e-mail autolink', '<a@b.c>', 0],
      ['address with no scheme', '[a](//e.vil) [a](/courses) [a](x) [a](#x)', 0],
      ['empty address', '[a]() [a](<>) [**a**]( "t") <https://>', 0],
      ['empty address beside a good one', '[a]() [b](https://b.c) [c]()', 1],
      ['reference link', '[a][1] [1]\n\n[1]: javascript:alert(1)', 0],
      ['reference link to a good address links only that address', '[a][1]\n\n[1]: https://b.c', 1],
      ['quote mark in an address', '[a](https://b.c/"onmouseover="alert(1))', 1],
      ['quote mark in an autolink', '<https://b.c/"onmouseover="alert(1)>', 1],
      ['quote mark in a link title', '[a](https://b.c "x\\" onmouseover=\\"alert(1)")', 1],
      ['HTML in a link title', "[a](https://b.c '\"><img src=x onerror=alert(1)>')", 1],
      ['HTML in link text', '[<img src=x onerror=alert(1)>](https://b.c)', 1],
      ['good link inside the text of a bad one', '[**a [b](https://b.c)**](javascript:alert(1))', 1],
      ['bad link inside the text of a good one', '[**a [b](javascript:alert(1))**](https://b.c)', 1],
      ['crossed emphasis and link', '**[a*](https://b.c)** *b*', 1],
      ['mention token holding HTML', '<@usr_<img src=x onerror=alert(1)>>', 0],
      ['mention token holding a quote mark', '<@usr_an"onclick="alert(1)>', 0],
      ['mention token of an object key', '<@usr___proto__> <@constructor>', 0],
      ['name holding HTML', '<@usr_evil>', 0],
      ['name holding HTML inside a link', '[<@usr_evil>](https://b.c)', 1],
      ['name holding HTML inside a bad link', '[a](javascript:<@usr_evil>)', 0],
      ['bare javascript:', 'javascript:alert(1) javascript://b.c/%0aalert(1) JaVaScRiPt://b.c', 0],
      ['bare data:, vbscript:, file:, ftp: and mailto:', 'data:text/html,x data://b.c vbscript://b.c file:///etc ftp://b.c mailto:a@b.c', 0],
      ['bare address with an encoded scheme', 'https&#58;//b.c https&colon;//b.c https%3A//b.c java&#115;cript://b.c', 0],
      ['bare address with no scheme', 'www.b.c b.com a@b.com 1.2.3.4 //b.com', 0],
      ['bare address with other letters before it', 'xhttps://b.c', 0],
      ['bare scheme alone', 'https:// http://', 0],
      ['bare good address after a bad scheme', 'javascript:https://b.c', 1],
      ['quote mark in a bare address', 'https://b.c/"onmouseover="alert(1)', 1],
      ['HTML after a bare address', 'https://b.c/<img src=x onerror=alert(1)>', 1],
      ['HTML around a bare address', '<a href="https://b.c" onclick=alert(1)>', 1],
      ['bare address in link text', '[a https://b.c d](https://e.f)', 1],
      ['bare address in the text of a bad link', '[a https://b.c](javascript:alert(1))', 1],
      ['bare address in a link title', '[a](https://b.c "https://e.f")', 1],
      ['hostile name after a bare address', 'https://b.c/<@usr_evil>', 1],
      ['name that is an address', '<@usr_url>', 0],
      ['bare address in a mention token', '<@usr_https://b.c>', 0],
      ['deep nesting', `${'>'.repeat(500)}${'[**'.repeat(300)}<b>`, 0],
    ];

    for (const [name, text, links] of cases) {
      it(name, () => {
        const html = boardMarkdown(text, PEOPLE);
        const root = parse(html);
        expectOnlyAllowed(root);
        expect(root.querySelectorAll('a').length).toBe(links);

        // Angular's sanitiser, the second wall, finds nothing to take out.
        const sanitised = TestBed.inject(DomSanitizer).sanitize(SecurityContext.HTML, html)!;
        expect(parse(sanitised).innerHTML).toBe(root.innerHTML);
      });
    }
  });

  it('leaves a full stop out of an address, also before a sign that ends a format', () => {
    for (const text of ['https://b.c/d.', '**https://b.c/d.**', '~~see https://b.c/d!~~']) {
      expect(boardMarkdown(text, [])).withContext(text).toContain('href="https://b.c/d"');
    }
    expect(boardMarkdown('https://b.c/d.e_f', [])).toContain('href="https://b.c/d.e_f"');
  });
});
