// The picture scripts' --layout check. LAYOUT_CENSUS is page code: one record per element with data-page-width, with the
// gaps between its content box (the box minus its padding) and its parent's inner box (no scrollbar, no padding).
// An element with the value "none" is marked skipped; one that is not rendered is left out. Widths are in px.
// `start` is where the content begins. In a bar above the column it is where the lines of its burger begin: the drawing
// keeps 3 of its box's 24 px empty at the left.
export const LAYOUT_CENSUS = String.raw`(() => {
  const px = text => parseFloat(text) || 0;
  const round = n => Math.round(n * 100) / 100;
  const root = getComputedStyle(document.documentElement);
  const tokens = Object.fromEntries(['form', 'feed', 'reading', 'wide'].map(name => [name, px(root.getPropertyValue('--page-width-' + name))]));
  const pageGutter = px(root.getPropertyValue('--page-gutter'));
  return [...document.querySelectorAll('[data-page-width]')].flatMap(el => {
    const value = el.getAttribute('data-page-width');
    if (value === 'none') return [{ value, skipped: true }];
    const box = el.getBoundingClientRect();
    if (!el.checkVisibility({ checkVisibilityCSS: true }) || !box.width || !box.height) return [];
    const css = getComputedStyle(el);
    let parent = el.parentElement;
    while (getComputedStyle(parent).display === 'contents') parent = parent.parentElement;
    const around = getComputedStyle(parent);
    const left = box.left + px(css.borderLeftWidth) + px(css.paddingLeft);
    const right = box.right - px(css.borderRightWidth) - px(css.paddingRight);
    const innerLeft = parent.getBoundingClientRect().left + parent.clientLeft + px(around.paddingLeft);
    const parentWidth = parent.clientWidth - px(around.paddingLeft) - px(around.paddingRight);
    const icon = el.classList.contains('page-column--bar') ? el.querySelector('.material-icons').getBoundingClientRect() : null;
    return [{
      value, skipped: false, bar: !!icon, start: round(icon ? icon.left + icon.width / 8 : left),
      leftGap: round(left - innerLeft), rightGap: round(innerLeft + parentWidth - right),
      width: round(right - left), parentWidth: round(parentWidth), gutter: px(css.paddingLeft), gutterRight: px(css.paddingRight), pageGutter, tokens,
    }];
  });
})()`;

const TOLERANCE = 1;
// also false for a number that is missing, so a missing token fails
const same = (a, b) => Math.abs(a - b) <= TOLERANCE;

// The rules a LAYOUT_CENSUS report breaks, one string each. `gaps: false` leaves out the centring rule, for an element
// that shares its parent with others; `gutter: false` leaves out the padding rule, for an element that does not take the
// page's gutter; `excepted: true` allows a screen with no column; `named` is the width the screen must name.
export function checkLayout(report, { gaps = true, gutter: gutters = true, excepted = false, named } = {}) {
  const columns = report.filter(c => !c.skipped);
  const content = columns.find(c => !c.bar);
  if (!content) return excepted ? [] : ['no element with data-page-width'];
  const offLine = columns.filter(c => c.bar && !same(c.start, content.start))
    .map(c => `the burger's lines start at ${c.start}, the content at ${content.start}`);
  return offLine.concat(columns.flatMap(({ value, leftGap, rightGap, width, parentWidth, gutter, gutterRight, pageGutter, tokens }) => {
    const failures = [];
    if (named && value !== named) failures.push(`${value} column, expected the ${named} width`);
    if (gutters && !(same(gutter, pageGutter) && same(gutterRight, pageGutter))) {
      failures.push(`${value} column has gutters ${gutter} and ${gutterRight}, expected ${pageGutter}`);
    }
    if (gaps && !same(leftGap, rightGap)) failures.push(`${value} column is off centre: left gap ${leftGap}, right gap ${rightGap}`);
    const expected = Math.min(tokens[value], parentWidth - 2 * gutter);
    if (!same(width, expected)) {
      failures.push(`${value} column is ${width} wide, expected ${expected} (token ${tokens[value]}, parent ${parentWidth}, gutter ${gutter})`);
    }
    return failures;
  }));
}
