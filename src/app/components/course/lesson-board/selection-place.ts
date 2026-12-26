/** The styles that decide where a textarea breaks its lines. */
const COPIED = [
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle',
  'lineHeight', 'letterSpacing', 'tabSize',
] as const;
/** Between the bar and the text. */
const GAP = 6;
/** Clear of the handles a phone hangs under a selection. */
const GAP_TOUCH = 28;

interface Line {
  /** Its middle. */
  x: number;
  top: number;
  bottom: number;
}

/** The first and the last line of the text selected, on the screen. A textarea does not tell, so a hidden copy does. */
function linesOf(area: HTMLTextAreaElement, field: HTMLElement): { first: Line; last: Line } {
  const copy = document.createElement('div');
  const style = getComputedStyle(area);
  for (const name of COPIED) copy.style[name] = style[name];
  Object.assign(copy.style, {
    position: 'absolute', top: '0', left: '0', visibility: 'hidden', boxSizing: 'border-box',
    // Without the borders and a scrollbar.
    width: `${area.clientWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  });
  const selected = document.createElement('span');
  selected.textContent = area.value.slice(area.selectionStart, area.selectionEnd);
  copy.append(area.value.slice(0, area.selectionStart), selected, area.value.slice(area.selectionEnd));
  field.append(copy);
  const origin = copy.getBoundingClientRect();
  const lines = Array.from(selected.getClientRects()).filter(line => line.width > 0);
  copy.remove();

  const at = area.getBoundingClientRect();
  const top = at.top + area.clientTop;
  // A line scrolled out of the box counts as at its edge.
  const inside = (y: number) => top + Math.min(Math.max(y - origin.top - area.scrollTop, 0), area.clientHeight);
  const place = (line: DOMRect) => ({
    x: at.left + area.clientLeft + (line.left + line.right) / 2 - origin.left,
    top: inside(line.top),
    bottom: inside(line.bottom),
  });
  return { first: place(lines[0]), last: place(lines[lines.length - 1]) };
}

/** The part of the screen that no box around `field` cuts off and no phone keyboard covers. */
function visible(field: HTMLElement): { top: number; bottom: number } {
  const view = window.visualViewport;
  let top = view?.offsetTop ?? 0;
  let bottom = top + (view?.height ?? window.innerHeight);
  for (let box = field.parentElement; box; box = box.parentElement) {
    if (box === document.body || getComputedStyle(box).overflowY === 'visible') continue;
    const rect = box.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  return { top, bottom };
}

/**
 * Where a bar of a height stands inside `field`, its positioned parent: over the text selected, or under it on touch,
 * where the phone puts its own menu over it. With no room there, on the other side; with none on either, over the text.
 */
export function placeOf(area: HTMLTextAreaElement, field: HTMLElement, height: number, touch: boolean): { x: number; y: number } {
  const { first, last } = linesOf(area, field);
  const seen = visible(field);
  const over = { x: first.x, y: first.top - GAP - height };
  const under = { x: last.x, y: last.bottom + (touch ? GAP_TOUCH : GAP) };
  const fits = ({ y }: { y: number }) => y >= seen.top && y + height <= seen.bottom;
  const [liked, other] = touch ? [under, over] : [over, under];
  const place = fits(liked) || !fits(other) ? liked : other;
  const y = Math.max(seen.top, Math.min(place.y, seen.bottom - height));
  const box = field.getBoundingClientRect();
  return { x: place.x - box.left, y: y - box.top };
}
