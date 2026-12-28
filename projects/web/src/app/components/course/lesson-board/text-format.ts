import MarkdownIt from 'markdown-it';
import type { StateInline } from 'markdown-it';
import { boardParser } from '../../../shared/utils/board-markdown';
import { blocks } from './mention-text';

/** Puts markdown signs on a selection of a plain text, and takes them off. What they show: `board-markdown.ts`. */
export type TextFormat = 'bold' | 'italic' | 'strike' | 'quote' | 'code';

/** A text with a selection. */
export interface Selected {
  text: string;
  start: number;
  end: number;
}

/** What opens a line and is no text: its indent, quote signs and list signs. */
const LINE_START = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t])))*[ \t]*/;
const QUOTE = /^ {0,3}> ?/;
const FENCE = /^ {0,3}(~{3,}|`{3,}(?=[^`]*$))/;

/** The formats of one character, as bits. */
const BIT = { bold: 1, italic: 2, strike: 4, code: 8 } as const;
type LineFormat = keyof typeof BIT;
const SIGN = { [BIT.bold]: '**', [BIT.italic]: '*', [BIT.strike]: '~~' };

/** A line's text without its signs. */
interface Styled {
  text: string;
  /** The formats of each character. */
  bits: number[];
  /** Where each character stands in the line. */
  at: number[];
  /** The links, addresses and tags, as [start, end) characters. Their signs are their own, and a format takes all or nothing. */
  whole: [number, number][];
}

const parser = boardParser();
// It would join an escaped sign with the text around it, and its length in the line would be lost.
parser.core.ruler.disable('text_join');

function pushWhole(state: StateInline, from: number): void {
  state.push('whole', '', 0).content = state.src.slice(from, state.pos);
}

// The tokens of a link do not say what was typed, so each kind of link is kept here as typed instead.
for (const name of ['link', 'autolink', 'linkify']) {
  const rule = new MarkdownIt('zero', { linkify: true }).enable(name).inline.ruler.getRules('').at(-1)!;
  parser.inline.ruler.at(name, (state, silent) => {
    const { pos, pending, tokens, tokens_meta } = state;
    const kept = [tokens.length, tokens_meta.length];
    if (!rule(state, silent)) return false;
    if (silent) return true;
    // An address is found at its `:`, when its scheme is already read.
    const scheme = name === 'linkify' ? /[a-z][a-z0-9.+-]*$/i.exec(pending)![0].length : 0;
    [tokens.length, tokens_meta.length] = kept;
    state.pending = pending.slice(0, pending.length - scheme);
    pushWhole(state, pos - scheme);
    return true;
  });
}

parser.inline.ruler.before('linkify', 'tag', (state, silent) => {
  if (state.src[state.pos] !== '@') return false;
  const names = state.env['names'] as readonly string[];
  const name = names.filter(n => state.src.startsWith(n, state.pos + 1)).sort((a, b) => b.length - a.length)[0];
  if (!name) return false;
  const at = state.pos;
  state.pos += name.length + 1;
  if (!silent) pushWhole(state, at);
  return true;
});

const ticksIn = (text: string): number[] => [...text.matchAll(/`+/g)].map(run => run[0].length);

/** Reads a line without its opening signs. */
function read(line: string, names: readonly string[]): Styled {
  const styled: Styled = { text: '', bits: [], at: [], whole: [] };
  let at = 0;
  let on = 0;
  const open: number[] = [];
  const take = (text: string, bits: number) => {
    for (let i = 0; i < text.length; i++) {
      styled.bits.push(bits);
      styled.at.push(at + i);
    }
    styled.text += text;
    at += text.length;
  };
  for (const token of parser.parseInline(line, { names })[0]?.children ?? []) {
    if (token.nesting === 1) {
      open.push(on);
      on |= token.tag === 'strong' ? BIT.bold : token.tag === 'em' ? BIT.italic : BIT.strike;
      at += token.markup.length;
    } else if (token.nesting === -1) {
      on = open.pop()!;
      at += token.markup.length;
    } else if (token.type === 'code_inline') {
      at += token.markup.length;
      // Markdown takes one space off each end.
      const pad = line.startsWith(token.content + token.markup, at) ? 0 : 1;
      at += pad;
      take(token.content, on | BIT.code);
      at += pad + token.markup.length;
    } else if (token.type === 'whole') {
      styled.whole.push([styled.text.length, styled.text.length + token.content.length]);
      take(token.content, on);
    } else {
      // An escaped sign keeps its backslash.
      take(token.type === 'text_special' ? token.markup : token.content, on);
    }
  }
  return styled;
}

/** Writes the signs of `bits` into `text`. Signs never have a space on their inner side: they would be text. */
function write(text: string, bits: readonly number[]): { line: string; at: number[] } {
  let line = '';
  const at: number[] = [];
  const open: { bit: number; close: string }[] = [];
  const isOn = () => open.reduce((sum, o) => sum | o.bit, 0);
  const blank = (i: number) => /\s/.test(text[i]);
  const runEnd = (i: number, bit: number) => {
    while (i < text.length && bits[i] & bit) i++;
    return i;
  };
  const codeEnd = (from: number) => {
    let i = from;
    while (i < text.length && (blank(i) ? (bits[i] & bits[from]) === bits[from] : bits[i] === bits[from])) i++;
    return i;
  };
  for (let i = 0; i <= text.length; i++) {
    const before = isOn();
    const want = i === text.length ? 0 : blank(i) ? bits[i] & before : bits[i];
    if (want !== before) {
      // Signs inside code are text, so code closes before any other sign.
      while (open.length && (open.at(-1)!.bit === BIT.code || open.some(o => !(want & o.bit)))) line += open.pop()!.close;
      if (i < text.length && !blank(i)) {
        const missing = [BIT.bold, BIT.italic, BIT.strike].filter(bit => want & bit & ~isOn());
        // The longest outside, so that fewer are cut in two.
        for (const bit of missing.sort((a, b) => runEnd(i, b) - runEnd(i, a))) {
          line += SIGN[bit];
          open.push({ bit, close: SIGN[bit] });
        }
        if (want & BIT.code) {
          const code = text.slice(i, codeEnd(i));
          const held = ticksIn(code);
          let ticks = 1;
          while (held.includes(ticks)) ticks++;
          const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : '';
          line += '`'.repeat(ticks) + pad;
          open.push({ bit: BIT.code, close: pad + '`'.repeat(ticks) });
        }
      }
    }
    if (i === text.length) break;
    at.push(line.length);
    line += text[i];
  }
  return { at, line };
}

/** Takes the formats of `mask` off the characters that `edge` names at the ends of each run that touches [first, last]. */
function trimRuns({ text, whole }: Styled, bits: readonly number[], edge: RegExp, mask: number, first: number, last: number): number[] {
  const trimmed = [...bits];
  const mayGo = (i: number) => edge.test(text[i]) && !whole.some(([from, to]) => i >= from && i < to);
  for (const bit of [BIT.bold, BIT.italic, BIT.strike]) {
    if (!(mask & bit)) continue;
    for (let i = 0; i < text.length; i++) {
      if (!(trimmed[i] & bit)) continue;
      let end = i;
      while (end < text.length && trimmed[end] & bit) end++;
      if (end > first && i <= last) {
        let a = i;
        let b = end;
        while (a < b && mayGo(a)) trimmed[a++] &= ~bit;
        while (a < b && mayGo(b - 1)) trimmed[--b] &= ~bit;
      }
      i = end;
    }
  }
  return trimmed;
}

/** Whether a line reads back as it was meant. */
function readsAs(line: string, { text, whole }: Styled, bits: readonly number[], names: readonly string[], uncoded: boolean): boolean {
  const back = read(line, names);
  // In code an address is text.
  const links = whole.filter(([from]) => !(bits[from] & BIT.code));
  // Out of code, an address or a tag is one again.
  const isKnown = ([from]: [number, number]) => !uncoded || links.some(link => link[0] === from);
  return back.text === text && String(back.whole.filter(isKnown)) === String(links) && back.bits.every((b, i) => b === bits[i] || /\s/.test(text[i]));
}

/** The start of each line that [start, end] touches. A selection that ends right after a line break leaves the next line out. */
function linesOf({ text, start, end }: Selected): { from: number; to: number }[] {
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const lines: { from: number; to: number }[] = [];
  let from = text.lastIndexOf('\n', start - 1) + 1;
  if (start === 0) from = 0;
  for (;;) {
    const at = text.indexOf('\n', from);
    const to = at < 0 ? text.length : at;
    lines.push({ from, to });
    if (to >= last) return lines;
    from = to + 1;
  }
}

/** One line of the selection: what its text is, and the first and last selected character, neither of them a space. */
interface Piece {
  /** Where the line's text starts, after its opening signs. */
  from: number;
  to: number;
  styled: Styled;
  first: number;
  last: number;
}

function piecesOf(selected: Selected, names: readonly string[]): Piece[] {
  const pieces: Piece[] = [];
  const code = blocks.parse(selected.text, {}).filter(token => token.map && (token.type === 'fence' || token.type === 'code_block'));
  let row = selected.text.slice(0, linesOf(selected)[0].from).split('\n').length - 2;
  for (const line of linesOf(selected)) {
    // In a code block every sign is text.
    row++;
    if (code.some(({ map }) => row >= map![0] && row < map![1])) continue;
    const from = line.from + LINE_START.exec(selected.text.slice(line.from, line.to))![0].length;
    const styled = read(selected.text.slice(from, line.to), names);
    const chosen = styled.at
      .map((at, i) => (from + at >= selected.start && from + at < selected.end && /\S/.test(styled.text[i]) ? i : -1))
      .filter(i => i >= 0);
    if (!chosen.length) continue;
    const first = chosen[0];
    const last = chosen[chosen.length - 1];
    const wholeAt = (i: number) => styled.whole.find(([a, b]) => i >= a && i < b);
    pieces.push({ from, to: line.to, styled, first: wholeAt(first)?.[0] ?? first, last: (wholeAt(last)?.[1] ?? last + 1) - 1 });
  }
  return pieces;
}

/** The letters and digits decide: a sign may leave a comma or a bracket out. Only without any do those count. */
function allHave(pieces: Piece[], bit: number): boolean {
  const chosen = pieces.flatMap(({ styled, first, last }) =>
    styled.text.slice(first, last + 1).split('').map((char, i) => ({ char, on: !!(styled.bits[first + i] & bit) })));
  const words = chosen.filter(({ char }) => /[^\s\p{P}\p{S}]/u.test(char));
  const counted = words.length ? words : chosen.filter(({ char }) => /\S/.test(char));
  return counted.length > 0 && counted.every(({ on }) => on);
}

interface Fence {
  /** The two lines of the signs. */
  open: { from: number; to: number };
  close: { from: number; to: number };
}

/** The closed code blocks of a text. */
function fencesOf(text: string): Fence[] {
  const fences: Fence[] = [];
  let open: { from: number; to: number; sign: string } | null = null;
  for (const line of linesOf({ text, start: 0, end: text.length })) {
    const content = text.slice(line.from, line.to);
    const sign = FENCE.exec(content)?.[1];
    if (!open) {
      if (sign) open = { ...line, sign };
    } else if (sign && sign[0] === open.sign[0] && sign.length >= open.sign.length && content.trim() === sign) {
      // Closed by the same sign, at least as long, alone on its line.
      fences.push({ open, close: line });
      open = null;
    }
  }
  return fences;
}

/** The closed code block that holds all the lines selected. */
function fenceOf(selected: Selected): Fence | undefined {
  const lines = linesOf(selected);
  return fencesOf(selected.text).find(({ open, close }) =>
    lines[0].from >= open.from && lines[lines.length - 1].from <= close.from);
}

const manyLines = (selected: Selected) => linesOf(selected).length > 1;

/** Whether all the text selected has the format. `names`: the people tagged, whose `@Name` is one piece. */
export function hasFormat(selected: Selected, format: TextFormat, names: readonly string[] = []): boolean {
  if (format === 'quote') {
    const lines = linesOf(selected).map(l => selected.text.slice(l.from, l.to)).filter(l => l.trim());
    return lines.length > 0 && lines.every(line => QUOTE.test(line));
  }
  if (format === 'code') {
    if (fenceOf(selected)) return true;
    if (manyLines(selected)) return false;
  }
  return allHave(piecesOf(selected, names), BIT[format]);
}

/**
 * Puts the format on the text selected, or takes it off where all of it has it. The text stays selected.
 * Where markdown has no way to write the result, nothing changes.
 */
export function toggleFormat(selected: Selected, format: TextFormat, names: readonly string[] = []): Selected {
  if (format === 'quote') return quote(selected, !hasFormat(selected, format));
  if (format === 'code' && (fenceOf(selected) || manyLines(selected))) return fence(selected);
  if (selected.start === selected.end) return pairAtCaret(selected, format);

  const on = !hasFormat(selected, format, names);
  let { text, start, end } = selected;
  let moved = 0;
  let changed = false;
  piecesOf(selected, names).forEach((piece, i) => {
    const line = changeLine(piece, format, on, names);
    const from = piece.from + moved;
    // Even a line left as it was says where the selection starts and ends.
    const at = line?.at ?? piece.styled.at;
    if (i === 0) start = from + at[piece.first];
    end = from + at[piece.last] + 1;
    if (!line) return;
    changed = true;
    text = text.slice(0, from) + line.line + text.slice(piece.to + moved);
    moved += line.line.length - (piece.to - piece.from);
  });
  return changed ? { text, start, end } : selected;
}

function changeLine({ styled, first, last }: Piece, format: LineFormat, on: boolean, names: readonly string[]) {
  const { text } = styled;
  const bit = BIT[format];
  const wanted = styled.bits.map((bits, i) => (i < first || i > last ? bits : on ? bits | bit : bits & ~bit));
  // Out of code, what looks like a sign becomes one again, as it was typed.
  const freed = format === 'code' && !on && /[*_~`\\]/.test(text.slice(first, last + 1));
  // Beside a letter, a sign next to a comma or a bracket is text: `**a,**b`. The second try leaves those out.
  for (const retry of [false, true]) {
    let bits = trimRuns(styled, wanted, /\s/, ~0, 0, text.length);
    if (retry) bits = trimRuns(styled, bits, /[\s\p{P}\p{S}]/u, bit, first, last);
    if (on && !bits.slice(first, last + 1).some(b => b & bit)) continue;
    const written = write(text, bits);
    // `~~~a~~` at the start of a line opens a code block.
    if (FENCE.test(written.line)) continue;
    if (freed || readsAs(written.line, styled, bits, names, format === 'code' && !on)) return written;
  }
  return null;
}

/** With nothing selected: an empty pair to type in, or an empty pair taken away. Not inside a word. */
function pairAtCaret(selected: Selected, format: LineFormat): Selected {
  const { text, start } = selected;
  const sign = format === 'code' ? '`' : SIGN[BIT[format]];
  const before = text.slice(0, start);
  const after = text.slice(start);
  const signs = Math.min(before.length - before.replace(/\*+$/, '').length, after.length - after.replace(/^\*+/, '').length);
  const inside = format === 'bold' ? signs >= 2 : format === 'italic' ? signs % 2 === 1 : before.endsWith(sign) && after.startsWith(sign);
  if (inside) {
    const caret = start - sign.length;
    return { text: before.slice(0, caret) + after.slice(sign.length), start: caret, end: caret };
  }
  if (/[^\s*~`]$/.test(before) && /^[^\s*~`]/.test(after)) return selected;
  return { text: before + sign + sign + after, start: start + sign.length, end: start + sign.length };
}

function quote(selected: Selected, on: boolean): Selected {
  const { text } = selected;
  const lines = linesOf(selected);
  const start = lines[0].from;
  const end = lines[lines.length - 1].to;
  const changed = lines
    .map(({ from, to }) => text.slice(from, to))
    .map(line => (!on ? line.replace(QUOTE, '') : line.trim() ? `> ${line}` : '>'))
    .join('\n');
  // Markdown reads a line right after a quote as part of it, so an empty line keeps the two apart.
  const before = text.slice(0, start).split('\n').at(-2) ?? '';
  const after = text.slice(end + 1).split('\n')[0];
  const gapBefore = !on && QUOTE.test(before) && changed.split('\n')[0].trim() ? '\n' : '';
  const gapAfter = on && after.trim() && !QUOTE.test(after) ? '\n' : '';
  const from = start + gapBefore.length;
  return {
    text: text.slice(0, start) + gapBefore + changed + gapAfter + text.slice(end),
    start: from,
    end: from + changed.length,
  };
}

function fence(selected: Selected): Selected {
  const { text } = selected;
  const around = fenceOf(selected);
  if (around) {
    const content = text.slice(Math.min(around.open.to + 1, around.close.from), Math.max(around.close.from - 1, around.open.to + 1));
    const start = around.open.from;
    return { text: text.slice(0, start) + content + text.slice(around.close.to), start, end: start + content.length };
  }
  const lines = linesOf(selected);
  const start = lines[0].from;
  const end = lines[lines.length - 1].to;
  const content = text.slice(start, end);
  const sign = '`'.repeat(Math.max(3, ...ticksIn(content).map(n => n + 1)));
  const from = start + sign.length + 1;
  return {
    text: `${text.slice(0, start)}${sign}\n${content}\n${sign}${text.slice(end)}`,
    start: from,
    end: from + content.length,
  };
}
