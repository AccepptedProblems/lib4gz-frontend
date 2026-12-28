import { formatDate } from '@angular/common';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago, as a feed says it: "2 min", "3 h", "Yesterday at 8:15 PM", "December 22 at 4:02 PM". */
export function feedTime(at: number, now: number): string {
  const ago = now - at;
  // Also a clock that runs behind the server's.
  if (ago < MINUTE) return 'Just now';
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min`;
  if (ago < DAY) return `${Math.floor(ago / HOUR)} h`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const time = formatDate(at, 'h:mm a', 'en-US');
  if (new Date(at).toDateString() === yesterday.toDateString()) return `Yesterday at ${time}`;
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return `${formatDate(at, sameYear ? 'MMMM d' : 'MMMM d, y', 'en-US')} at ${time}`;
}
