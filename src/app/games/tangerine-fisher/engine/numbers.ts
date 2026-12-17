/**
 * The live connection's own numbers, in ms unless named otherwise. The server's limits they keep under are in
 * `wire.ts` (`SERVER`); each number here says which one it serves.
 */
export const NET = {
  /** A token with less than this left is renewed before signing in: the HTTP interceptor's rule. */
  renewWithinMs: 5 * 60_000,
  /** A token ask that has not answered by then counts as a failed try. */
  tokenTimeoutMs: 15_000,

  /** The first visit waits this long for a socket to open: the live server wakes in 15 to 20 s. */
  wakeWindowMs: 40_000,
  /** Inside that window a refused or broken handshake is tried again after this. */
  wakeRetryMs: 1_000,
  /** Status `waking` shows once the first socket has not opened after this; a warm server opens well before. */
  wakeHintMs: 2_000,
  /** A later try whose socket has not opened by then is dropped and counted as broken. */
  openTimeoutMs: 40_000,

  /**
   * Back-off before reconnect n (1, 2, …): a random time in [0, `min(ceiling, base × 2^(n-1))`), the ceiling while the
   * tab is hidden. Full jitter, the first try included, so a class or a restarted server's rooms do not come back
   * together against the server's 50 places for connections not signed in yet.
   */
  backoffBaseMs: 1_000,
  backoffCeilingMs: 15_000,
  /** A connection that stayed in the room this long resets the back-off. */
  stableMs: 10_000,
  /** How long a 4003's room check may take before it counts as unknown (then: reconnect with back-off). */
  roomCheckMs: 10_000,
  /** A check socket (`checkRoom`) the server has not closed by then is closed here. */
  checkMs: 10_000,

  /** A ping this often after `auth`. The server drops a connection silent for 15 s. */
  pingMs: 3_000,
  /** No frame at all from the server for longer than this: the socket is dead, closed and replaced. */
  deadMs: 10_000,

  /** The frames sent in any 1 s: half the server's 30, so frames bunched by the network still stay under it. */
  framesPerSecond: 15,
  /** Taps at least this far apart: at most 4 in any second (the server's limit) with 200 ms to spare for jitter. */
  tapGapMs: 300,
  /** `look` and `mode` at least this far apart: at most 2 in any second (the server's limit). */
  lookGapMs: 600,
  /** A look is sent once the choice has not changed for this long. */
  lookSettleMs: 500,
  /** A look or mode the roster still disagrees with this long after it was sent is sent again… */
  recheckMs: 1_000,
  /** …at most this many times. */
  resends: 2,

  /**
   * The clock offset comes from the last `clockSamples` pongs since `joined`, averaging the `clockBest` with the
   * shortest round trip among those that agree with most of the others.
   */
  clockSamples: 8,
  clockBest: 3,
  /**
   * Until this many pongs came since the estimate last started again, the offset in use follows the estimate at once
   * and each pong is followed by the next ping at once.
   */
  clockSettled: 3,
  /** After that, the offset in use moves toward a new estimate by at most this fraction of the time passed… */
  clockSlew: 0.1,
  /**
   * …unless the two differ by more than this, when it jumps. Also how far a pong may be from most of the others
   * (`joined.now` counting as one) and still count, and how far beyond half its round trip a pong may be from the
   * estimate before the estimate starts again from it.
   */
  clockJumpMs: 1_000,

  /**
   * A Start the server has read past may still be refused this long after (its quiz read and its save take a
   * database connection, which may wait 30 s for one): until then any refusal is taken as the Start's.
   */
  startOutcomeMs: 60_000,

  /**
   * The server closes with 4001 a socket whose `auth` has not come 5 s after it opened. A 4001 on a socket that sent
   * `auth` more than this after it was asked for, or that came this long after `auth`, may be that lateness.
   */
  signInLateMs: 4_000,
} as const;
