#!/usr/bin/env node
// Keeps the design system whole. Fails, one line per problem, when a file under src (the games apart) uses:
//   - a token that is defined nowhere, so the rule silently does nothing;
//   - a raw colour in a stylesheet outside assets/design-system (see-through black and white are allowed);
//   - the second icon font, which the app no longer loads.
// Runs before the specs. By itself: npm run check:styles
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const TOKENS = join('assets', 'design-system');

const files = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && /\.(scss|html|ts)$/.test(f.name) && !f.name.endsWith('.spec.ts'))
  .map(f => join(f.parentPath, f.name))
  .filter(path => !relative(SRC, path).startsWith(join('app', 'games')))
  .map(path => ({ name: relative(SRC, path), text: withoutComments(readFileSync(path, 'utf8')) }));

function withoutComments(text) {
  const blank = found => found.replace(/[^\n]/g, ' ');
  return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/<!--[\s\S]*?-->/g, blank).replace(/(^|\s)\/\/.*$/gm, blank);
}

const defined = new Set();
for (const { text } of files) {
  for (const [, name] of text.matchAll(/(--[a-z][\w-]*)['"]?\s*:/g)) defined.add(name);
  for (const [, name] of text.matchAll(/(?:\[style\.|setProperty\(\s*['"`])(--[\w-]+)/g)) defined.add(name);
}
// `var(--board-note-` + a colour: a name put together in code is fine when some token starts that way
const exists = name => defined.has(name) || (name.endsWith('-') && [...defined].some(token => token.startsWith(name)));

// The style parts of a file, the rest blanked out so line numbers hold
function styles({ name, text }) {
  if (name.endsWith('.scss')) return text;
  if (!name.endsWith('.ts')) return '';
  let out = '';
  let end = 0;
  for (const found of text.matchAll(/\bstyles:\s*(`[^`]*`|'[^'\n]*')/g)) {
    out += text.slice(end, found.index).replace(/[^\n]/g, ' ') + found[0];
    end = found.index + found[0].length;
  }
  return out;
}

const problems = [];
for (const file of files) {
  const report = (index, text, message) => problems.push(`src/${file.name}:${text.slice(0, index).split('\n').length} ${message}`);
  for (const found of file.text.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (!exists(found[1])) report(found.index, file.text, `${found[1]} is not defined`);
  }
  for (const found of file.text.matchAll(/material-symbols/g)) report(found.index, file.text, 'uses Material Symbols; the app loads only Material Icons');
  if (file.name.startsWith(TOKENS)) continue;
  const css = styles(file);
  for (const found of css.matchAll(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\b(?:rgb|hsl)a?\([^)]*\)/gi)) {
    if (!/^rgba?\(\s*(0\s*,\s*0\s*,\s*0|255\s*,\s*255\s*,\s*255)\s*,/.test(found[0])) report(found.index, css, `${found[0]} is a raw colour; use a token`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} style problem${problems.length === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log(`styles ok: ${files.length} files, ${defined.size} tokens`);
