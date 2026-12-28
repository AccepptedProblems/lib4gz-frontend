import MarkdownIt from 'markdown-it';
import type { BoardPerson } from '../../../shared/models';

/**
 * A text box shows a tag as `@Name`; the stored text holds its token. The box keeps the list of
 * people tagged. Ids come from that list and are never read out of a text.
 */
const token = (person: BoardPerson) => `<@${person.id}>`;

/** The people of `mentions` whose token `stored` holds: the list also names people of a quote. */
export function taggedIn(stored: string, mentions: readonly BoardPerson[]): BoardPerson[] {
  return mentions.filter(p => stored.includes(token(p)));
}

/** Only the block rules that tell where code is. */
export const blocks = new MarkdownIt('zero').enable(['code', 'fence', 'blockquote', 'list']);

function backslashesBefore(text: string, at: number): number {
  let n = 0;
  while (text[at - 1 - n] === '\\') n++;
  return n;
}

/** Where `text` holds code, as [start, end) places: fenced and indented blocks, and closed code spans. */
function codeRanges(text: string): [number, number][] {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  const ranges: [number, number][] = [];
  for (const token of blocks.parse(text, {})) {
    if (!token.map) continue;
    const from = starts[token.map[0]];
    const to = starts[token.map[1]] ?? text.length + 1;
    if (token.type === 'fence' || token.type === 'code_block') ranges.push([from, to]);
    if (token.type !== 'inline') continue;
    // A run of backticks is closed by the next run of the same length; an unclosed one is plain text.
    const runs = [...text.slice(from, to).matchAll(/`+/g)];
    for (let i = 0; i < runs.length; i++) {
      // A backslash escapes the first backtick of an opening run only; inside code it escapes nothing.
      const escaped = backslashesBefore(text, from + runs[i].index) % 2;
      const length = runs[i][0].length - escaped;
      if (!length) continue;
      const close = runs.findIndex((run, j) => j > i && run[0].length === length);
      if (close < 0) continue;
      ranges.push([from + runs[i].index + escaped, from + runs[close].index + runs[close][0].length]);
      i = close;
    }
  }
  return ranges;
}

/**
 * Whether an `@` at a place of `text` may start a tag: the one rule both for listing people while
 * typing and for making tokens on save. Not in code, not in a web address, not after `/`, inside a
 * word or behind a backslash that escapes. The text is read for code once, at the first place that needs it.
 */
function tagRule(text: string): (at: number) => boolean {
  let code: [number, number][] | undefined;
  return at => {
    if (/[\p{L}\p{M}\p{N}_/]$/u.test(text.slice(Math.max(0, at - 2), at))) return false;
    // An escaped `<` would show the token itself.
    if (backslashesBefore(text, at) % 2) return false;
    if (/:\/\/\S*$/.test(text.slice(0, at))) return false;
    code ??= codeRanges(text);
    return !code.some(([from, to]) => at >= from && at < to);
  };
}

export function mayStartTag(text: string, at: number): boolean {
  return tagRule(text)(at);
}

export function toDisplay(stored: string, mentions: readonly BoardPerson[]): string {
  return mentions.reduce((text, p) => text.split(token(p)).join(`@${p.name}`), stored);
}

/** Of two tagged people with one name, the first in the list wins. */
export function toStored(display: string, people: readonly BoardPerson[]): string {
  if (!people.length) return display;
  const byName = new Map<string, BoardPerson>();
  for (const p of people) if (!byName.has(p.name)) byName.set(p.name, p);
  // Longest first, so "@An Binh" is not read as "@An".
  const names = [...byName.keys()]
    .sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Not the start of a longer word.
  const tag = new RegExp(`@(${names.join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  const mayStart = tagRule(display);
  return display.replace(tag, (typed, name: string, at: number) => (mayStart(at) ? token(byName.get(name)!) : typed));
}

/** A quote's excerpt is cut from the stored text, so it may end inside a token. */
export function excerptText(excerpt: string, mentions: readonly BoardPerson[]): string {
  return toDisplay(excerpt, mentions).replace(/<(@[^>\s]*)?$/, '');
}
