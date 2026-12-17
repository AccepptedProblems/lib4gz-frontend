# games/tangerine-fisher/engine

Owns: the browser's side of a live room, in plain TypeScript: the wire (`wire.ts`), the swim
and points arithmetic (`swim.ts`), the server's clock (`clock.ts`), the room's state and its
reducer (`room.ts`), and the connection (`connection.ts`) with its numbers (`numbers.ts`).
Screens read `LiveConnection.state` and call its commands. The rules that cross the game's
folders are in the `CLAUDE.md` one folder up.

## Rules

- Nothing here imports Angular or Phaser, and nothing touches the DOM but `browserSocket` in
  `socket.ts`, which a screen passes in. The token, the socket, the clock, the timers, the tab's
  visibility and the room check are all given to `LiveConnection` (`LiveOptions`).
  `fakes.ts` is imported only by specs.
- `wire.ts` is a hand-kept copy of the backend's LiveMessages.kt and LiveProtocol.kt (in its
  fisher/live folder), message names, fields and close codes. A change to one needs the same
  change to the other, shipped together. The guard drops an unknown `t` or a wrong shape
  and counts it in `LiveConnection.ignored`; it lets an added field through. A choice's `options`
  must be four places with a string at exactly the spots `usedHooks` gives for their number and null
  at the rest; a fill's are absent or strings.
- `cases.json` is kept twice, byte for byte, with the backend's
  `../lib4gz/src/test/resources/fisher/cases.json`. Never edit one side alone. `swim.ts` keeps the
  backend's forms: `Math.sqrt(dx * dx + dy * dy)`, not `Math.hypot`, and the whole-number
  points, not a float `round`. `slotPoint` copies the backend's slot formula (`FisherProperties`), x = 125 + 150 × (slot mod 10),
  y = 560 + 110 × (slot div 10): the server sends no slots.
- Every time in the game is the server's. Screens read `serverNow()`, never their own clock.
  `LiveOptions.now` is the browser's monotonic clock, for timers and the offset only. It may stand
  still while the device sleeps, socket open or not, so the clock's estimate starts again, dropping
  every sample, whenever a message proves it wrong: a `joined` whose bounds (`now` minus its receipt,
  `now` minus the moment `auth` went) exclude it, or a pong more than half its round trip plus
  `NET.clockJumpMs` away from it. It starts again from the nearest point those bounds allow, and a
  ping then follows each pong at once until `NET.clockSettled` samples are in. The pong of a ping
  sent before `joined` is no sample.
- `phase` changes only with a message: a lead-in turns into the question with none, so screens
  use `phaseAt(state, serverNow())`. After `resumed` the phase stays `paused`, with `pause`
  null, until the question or wait that follows. A break stays `break` past its `until` until the
  `paused` or `question` after it; `break` is set only while the phase is `break`.
- The reducer takes room messages only while the status is `in-room`, which `joined` sets.
  `joined` replaces the room wholesale, keeping only `refusal`, and the roster arrives after
  it. It takes the snapshot's swims as they are, in every phase: inside a hook question the server gives a player the
  others as they stood at its open, and leaves out a fish it holds none of. A `question` no newer than the one held is a copy and changes nothing, and so does a `break`
  with the `until` of the break held. While a hook question is open, lead-in included, a player takes the
  live `swim` of their own fish alone (the others' are dropped); a fish with no swim sits at its slot. No
  question and no break moves a fish: the swims held stay, and the server says them again after a break and at
  a hook question's open. `break.first` is the start countdown's mark, kept from the message and from the snapshot.
- `canTap` copies which taps the server takes: a point in the lobby, a break, a lead-in and an open question of
  either kind; a hook only in an open hook question, at a spot it uses (`spotUsed`); nothing in a reveal or a pause. An open hook
  question takes neither once my answer is locked, so a fish that bit stays on its hook, nor while I am not a member of
  it (`notMember`, below).
- `change` is what the last `reveal` changed: each player's place just before it (null for none, and for everyone while
  every score held was 0, since the snapshot's places before the first points are only the order of joining) and the points it won
  them, set before the new scores are written. A copy of the reveal held (same `n`) keeps the `change` held. `joined`
  clears it, so it is null for a person who arrives or returns after the reveal.
- A snapshot's `break` may be absent (a server from before the break); in phase `break` it must be
  there.
- Nothing but `auth` and pings goes out before `joined`, except one `enter` per socket after `choose`. A refused look or
  mode is not sent again; a refused answer may be.
- `checkRoom` is the one socket outside a `LiveConnection`: after the host's Close room, `auth` with `check: true` and
  nothing more, closed by the server (`CLOSE.checked`, 1000) or here after `NET.checkMs`; no token, no socket; it never
  tries again. A visit's `auth` never carries `check`.
- `auth` always carries `choose: true`. A `choose` is taken only on a signed-in socket that has not had `joined` or
  another `choose`: it sets the status `choosing` with its look, and pings go on. `enter(look)` (a non-blank string)
  is taken only while `choosing`, once; the status is then `signing-in` until `joined`. Its look is kept through a drop
  until `joined`: a `choose` on a later socket is answered with it at once and the status stays `signing-in`, the
  course's next game included. A socket
  that reached `choose` and stayed up `NET.stableMs` resets the back-off as a joined one does. Every close code while
  choosing or after `enter` does what the table below says.
- `notMember` is the `n` of the snapshot's question when its `member` is false, else null; set by each `joined`,
  cleared by a newer `question`. While it is the open question's `n`, `canTap` takes no hook and no point in a hook
  question's clock, and `canAnswer()` is false.
- `refused` names no message. It is matched to the oldest thing sent on this socket that the server
  has not read past; a pong for a later ping means it read past. A ping goes between a look, mode,
  start, pause or resume (which the server may take without a word) and the next thing it may
  refuse. A Start the server read past, or one a drop left unanswered, may still be refused many
  seconds later, on that socket or the next: until the phase leaves the lobby, a refusal comes, or
  `NET.startOutcomeMs` passes, every refusal is taken as that Start's. Matched to nothing, a refusal
  changes nothing but `refusal`. `refusal.of` says what it was matched to (`look`, `mode`, `start`,
  `pause`, `resume`, `end`, `answer`) or null: a screen clears only that pending mark.
- `canAnswer()` is the one test of whether this question takes my typed answer now: joined, a net
  question's clock running at `serverNow()`, playing, a member of it, not answered, nothing sent for it. A refused
  answer or a drop before the server took it (the next `joined` clears what was sent) makes it true
  again; `answer()` sends nothing while it is false.
- `myAnswer()` is the one account of my typed answer to the question held: `sending` from `answer()` until the
  server's word (through a drop too), `taken` after `locked` or a snapshot's `answered` (text null when this page did
  not send it), `not-taken` after its own refusal or a drop the next snapshot did not see. Its text is kept for
  that question through both, for another try.
- `phaseNow()` is `phaseAt` at `serverNow()`, except that once it has seen a question's clock running it never
  gives that question's lead-in again; `canAnswer()` reads it.
- A question is the same question only when its `n` and its `opensAt` both are: the course's next game, reached by a
  `joined`, starts again at 1. `phaseNow()`'s latch and `myAnswer()`'s text hold both.
- A drop discards everything pending on that socket: a held tap, queued commands and answer, and
  what awaits a reply. Only the lobby's look, the host's Watch or Play and the fish of `enter` survive: after the next
  `joined` the look is sent again only if the first roster shows another, the mode only if
  `joined.hostPlays` differs; the fish goes again only in answer to a `choose`.
- Every frame goes through `frameOf` (`wire.ts`), a copy of the backend's shape checks in
  `LiveRooms.command` and its frame limit: what it refuses is not sent and is counted in
  `LiveConnection.unsendable`. The commands refuse it earlier: a tap that is not a finite point or a
  hook of the sea (never both), a look not in `looks`, a mode not a boolean, an answer not a string.

What the connection does on each close (after `ended`, every close ends the visit as `ended`
and the ranking stays):

| Code | The connection |
| --- | --- |
| 4001 | Asks for a forced token and reconnects at once; asks stay forced until one renewal succeeds. A 4001 for the token a renewal gave since the last `joined` is `signed-out`. A 4001 that may be the server's for a late `auth` (none sent, sent more than `NET.signInLateMs` after the socket was asked for, or closed that long after it) is neither: it reconnects with back-off like any other. |
| 4002 | Ends as `other-tab`. |
| 4003 | Asks `roomOpen`: false ends as `room-closed`; true, a rejection or no answer in `NET.roomCheckMs` reconnects with back-off. |
| 4004 | Ends as `refused` with the server's reason. |
| 4008 | Ends as `not-understood`. |
| Any other, 1006 included | Reconnects with back-off, a random time below its cap (`NET`), the first try included. Before any socket of the visit has opened, it tries again every `NET.wakeRetryMs` until `NET.wakeWindowMs`, then ends as `unreachable`. |

What it sends, under the server's limits (`SERVER` in `wire.ts`):

| Server limit | How the connection stays under it |
| --- | --- |
| 30 frames a second, else 4008 | At most `NET.framesPerSecond` in any second; `RESERVED` of them are kept for taps and looks. |
| 4 taps a second | Taps `NET.tapGapMs` apart, the latest one kept and sent when the gap ends. |
| 2 `look` or `mode` a second | `NET.lookGapMs` apart; a look after `NET.lookSettleMs` without change. |
| A frame over `SERVER.maxFrameBytes` in UTF-8, or of a wrong shape: 4008 | `frameOf`. |
| An answer blank or over `SERVER.maxAnswerLength` after the server's Matching: refused | `measureAnswer` (`wire.ts`) copies Matching and the blank check; `answer()` sends only what it finds `ok`, as its `text`. |

## Verify

Run as the repository's `CLAUDE.md` says. No real socket and no real timer: specs drive a
`FakeTime` and `FakeNet` from `fakes.ts`.

- `connection.spec.ts`: signing in, the wake window, one spec per close code, back-off,
  `close()`, the dead socket, the clock offset across a reconnect, every send limit and shape,
  matching a refusal, `canAnswer` and `myAnswer`, a late `auth`, old sockets, and joining late (`choose`, `enter`
  once, a drop before and after `enter`, each close code then, entering into each phase), and `checkRoom`. Clock specs run a `Server` there with exact
  delivery times. `FakeSocket.close()` fires its close event later (`FakeNet.closeEventMs`).
- `room.spec.ts`: the reducer's rules, `notMember` and `canTap` for it. `clock.spec.ts`: the offset and its settling.
- `swim.spec.ts`: every case of `cases.json`. `wire.spec.ts`: the guard (the three option patterns, and every other one refused), `frameOf` and `measureAnswer`.
