import MarkdownIt from 'markdown-it';
import type { StateInline } from 'markdown-it';
import type { BoardPerson } from '../models/board.model';

/** `<@usr_…>`. The id is opaque: it is only looked up in the `mentions` list. */
const MENTION = /<@(usr_[^\s<>]+)>/y;

/** What a note may hold. The typing box reads a text by the same rules (`text-format.ts`). */
export function boardParser() {
  // The `zero` preset knows plain paragraphs only. What is not enabled here stays text.
  const parser = new MarkdownIt('zero', {
    html: false,
    linkify: true,
    breaks: true,
    maxNesting: 100,
  }).enable([
    'emphasis',
    'strikethrough',
    'backticks',
    'code',
    'fence',
    'blockquote',
    'list',
    'link',
    'autolink',
    'escape',
    'newline',
  ]);

  // A bare address becomes a link by the inline rule alone. `enable('linkify')` on the parser would
  // also turn on the core rule of that name, which reads finished text, a mentioned person's name too.
  parser.inline.ruler.enable('linkify');
  parser.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });

  // `linkify-it` keeps these signs at the end of an address: `https://b.c/d: see`, `~~https://b.c/d~~`,
  // and then a full stop before them: `**https://b.c/d.**`.
  const matchAtStart = parser.linkify.matchAtStart.bind(parser.linkify);
  parser.linkify.matchAtStart = text => {
    const match = matchAtStart(text);
    if (match) match.url = match.url.replace(/[.,;!?:_~*]*[:_~*]$/, '');
    return match;
  };

  parser.validateLink = url => /^https?:\/\/./i.test(url);
  return parser;
}

const markdown = boardParser();

// Two links the parser makes and should not go back to text: `[a]()`, which never reaches
// `validateLink`, and the inner one of `[a <https://b.c>](https://d.e)`, a link inside a link.
markdown.core.ruler.push('tidy_links', state => {
  for (const { children } of state.tokens) {
    // For each open link, the text that replaces its end, or null when it stays a link.
    const ends: (string | null)[] = [];
    for (const token of children ?? []) {
      let text: string | null = null;
      if (token.type === 'link_open') {
        const inside = ends.includes(null);
        const empty = !token.attrGet('href');
        text = inside ? '' : empty ? '[' : null;
        ends.push(inside ? '' : empty ? ']()' : null);
      } else if (token.type === 'link_close') {
        text = ends.pop() ?? null;
      }
      if (text === null) continue;
      token.type = 'text';
      token.content = text;
    }
  }
});

markdown.renderer.rules['link_open'] = (tokens, idx, options, _env, self) => {
  tokens[idx].attrSet('target', '_blank');
  tokens[idx].attrSet('rel', 'noopener noreferrer');
  return self.renderToken(tokens, idx, options);
};

// The default writes the word after the fence into a class name.
markdown.renderer.rules['fence'] = markdown.renderer.rules['code_block'];

markdown.inline.ruler.before('autolink', 'mention', (state: StateInline, silent: boolean) => {
  MENTION.lastIndex = state.pos;
  const match = MENTION.exec(state.src);
  if (!match) return false;

  if (!silent) {
    const mentions = state.env['mentions'] as readonly BoardPerson[];
    const person = mentions.find(p => p.id === match[1]);
    if (person) {
      state.push('mention_open', 'span', 1).attrSet('class', 'board-mention');
      // A text token: the renderer escapes it, and no markdown rule reads the name.
      state.push('text', '', 0).content = `@${person.name}`;
      state.push('mention_close', 'span', -1);
    } else {
      state.pending += match[0];
    }
  }
  state.pos += match[0].length;
  return true;
});

/**
 * The HTML of a note's or comment's markdown. Bind it with `[innerHTML]` and leave Angular's
 * sanitiser on; never mark it as trusted.
 */
export function boardMarkdown(text: string, mentions: readonly BoardPerson[]): string {
  return markdown.render(text, { mentions });
}
