// Page code for the picture scripts' --census: the distinct text styles of the page's visible text and typing boxes, most
// characters first. Typing boxes (input, textarea, select) are grouped apart from text, marked `control` with their tag.
// Icon fonts (first family with "Material" in it) and boxes of 1 px or less are left out.
export const TYPE_CENSUS = String.raw`(() => {
  const styles = new Map();
  const hidden = el => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return true;
    const box = el.getBoundingClientRect();
    return box.width <= 1 || box.height <= 1;
  };
  const icon = css => css.fontFamily.split(',')[0].includes('Material');
  const add = (css, text, control, lineHeight = css.lineHeight) => {
    const style = { ...control, fontSize: css.fontSize, lineHeight, fontWeight: css.fontWeight, letterSpacing: css.letterSpacing, color: css.color };
    const key = Object.values(style).join('|');
    if (!styles.has(key)) styles.set(key, { ...style, nodes: 0, characters: 0, samples: [] });
    const found = styles.get(key);
    found.nodes++;
    found.characters += text.length;
    const sample = text.slice(0, 40).trim();
    if (sample && found.samples.length < 2) found.samples.push(sample);
  };
  const clean = text => text.replace(/\s+/g, ' ').trim();

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = clean(node.textContent);
    const el = node.parentElement;
    if (!text || el.closest('script, style, textarea, select') || hidden(el)) continue;
    range.selectNodeContents(node);
    const drawn = range.getBoundingClientRect();
    if (!drawn.width || !drawn.height) continue;
    const css = getComputedStyle(el);
    if (!icon(css)) add(css, text);
  }

  for (const el of document.querySelectorAll('input, textarea, select')) {
    if (['radio', 'checkbox', 'file', 'range', 'hidden'].includes(el.type) || hidden(el)) continue;
    const tag = el.tagName.toLowerCase();
    const value = clean(tag === 'select' ? el.selectedOptions[0]?.textContent ?? '' : el.value);
    const placeholder = clean(el.placeholder ?? '');
    const css = getComputedStyle(el, !value && placeholder ? '::placeholder' : null);
    // Chromium reports an input's placeholder line height as normal whatever the page sets (a textarea's is real), so
    // it is read from the control.
    const lineHeight = getComputedStyle(el).lineHeight;
    if (!icon(css)) add(css, value || placeholder, { control: true, tag }, lineHeight);
  }
  return [...styles.values()].sort((a, b) => b.characters - a.characters);
})()`;
