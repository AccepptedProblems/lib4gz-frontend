import { HOOKS, ended, fill, joined, question, reveal, roster, rosterRow, swim } from './fakes';
import { BreakMsg, BrowserMessage, SERVER, frameOf, measureAnswer, parseServer } from './wire';

const json = (v: unknown) => JSON.stringify(v);

describe('parseServer', () => {
  it('takes every server message the plan names, as the server builds it', () => {
    const q = question(1);
    const messages = [
      joined('usr_me', {
        phase: 'reveal', question: q, swims: [swim('usr_a', HOOKS[0], HOOKS[1], 5)], answered: true,
        count: { t: 'count', answered: 1, of: 2 }, clock: null, reveal: reveal(1), until: null,
        players: [{ id: 'usr_a', points: 1, streak: 1, place: 1 }],
      }),
      roster(rosterRow('usr_a', 0)),
      q,
      fill(2),
      swim('usr_a', { x: 1.5, y: 2 }, { x: 3, y: 4 }, 7),
      { t: 'locked', hook: 3 },
      { t: 'locked' },
      { t: 'refused', reason: 'No.' },
      { t: 'count', answered: 0, of: 0 },
      { t: 'clock', deadline: 9, safe: false },
      reveal(1, { right: 0 }),
      reveal(2, { right: 'Hà Nội', net: 'torn', fastest: 'usr_a', nextAt: null,
        players: [{ id: 'usr_a', outcome: 'none', gained: 0, points: 0, streak: 0, place: 1 }] }),
      { t: 'paused', until: 5 },
      { t: 'paused', until: null },
      { t: 'resumed' },
      ended([{ id: 'usr_a', name: 'A', look: 'koi', points: 3, place: 1 }], true),
      { t: 'pong', now: 12 },
    ];
    for (const m of messages) expect(parseServer(json(m))).withContext(json(m)).toEqual(m as never);
  });

  it('takes a reveal row with its hook absent, null or a hook index, and nothing else', () => {
    const row = { id: 'usr_a', outcome: 'right', gained: 900, points: 900, streak: 1, place: 1 };
    for (const hook of [undefined, null, 0, 3]) {
      const m = reveal(1, { players: [{ ...row, hook } as never] });
      expect(parseServer(json(m))).withContext(String(hook)).toEqual(JSON.parse(json(m)));
    }
    for (const hook of [1.5, '1', 4, -1, true, {}]) {
      expect(parseServer(json(reveal(1, { players: [{ ...row, hook } as never] })))).withContext(String(hook)).toBeNull();
    }
  });

  it('takes a break, and a snapshot in a break only with its break; any other snapshot with it null or left out', () => {
    const brk: BreakMsg = { t: 'break', until: 1_040_000, rainbow: 'usr_a', slimed: ['usr_b'] };
    expect(parseServer(json(brk))).toEqual(brk as never);
    expect(parseServer(json({ ...brk, rainbow: null, slimed: [] }))).not.toBeNull();
    for (const bad of [{ ...brk, until: 1.5 }, { ...brk, until: null }, { ...brk, slimed: 'usr_b' }, { ...brk, rainbow: 3 }]) {
      expect(parseServer(json(bad))).withContext(json(bad)).toBeNull();
    }
    // `first` marks the start countdown: a boolean or absent, nothing else
    expect(parseServer(json({ ...brk, first: true }))).toEqual({ ...brk, first: true } as never);
    expect(parseServer(json({ ...brk, first: false }))).not.toBeNull();
    for (const first of ['yes', 1, null]) expect(parseServer(json({ ...brk, first }))).withContext(String(first)).toBeNull();
    const firstJoined = joined('usr_me', { phase: 'break', break: { ...brk, first: true } });
    expect(parseServer(json(firstJoined))).toEqual(firstJoined as never);
    const inBreak = joined('usr_me', { phase: 'break', question: question(1), break: brk });
    expect(parseServer(json(inBreak))).toEqual(inBreak as never);
    expect(parseServer(json(joined('usr_me', { phase: 'break', question: question(1), break: null })))).toBeNull();
    expect(parseServer(json(joined('usr_me', { phase: 'break', question: question(1) })))).toBeNull();
    expect(parseServer(json(joined('usr_me', { phase: 'break', break: { ...brk, until: 'soon' } as never })))).toBeNull();
    expect(parseServer(json(joined('usr_me', { phase: 'reveal', break: null })))).not.toBeNull();
    expect(parseServer(json(joined('usr_me', { phase: 'lobby' })))).not.toBeNull();
    expect(parseServer(json(joined('usr_me', { phase: 'lobby', break: { t: 'break' } as never })))).toBeNull();
  });

  it('takes a choice\'s options as four places in only the three patterns: all four, the first three, the middle two', () => {
    for (const options of [['a', 'b', 'c', 'd'], ['a', 'b', 'c', null], [null, 'a', 'b', null]]) {
      const q = question(1, { options });
      expect(parseServer(json(q))).withContext(json(options)).toEqual(q as never);
      const j = joined('usr_me', { phase: 'question', question: q });
      expect(parseServer(json(j))).withContext(`snapshot ${json(options)}`).toEqual(j as never);
    }
  });

  it('refuses every other choice: another pattern of nulls, another length, another type', () => {
    const N = null;
    const bad: unknown[] = [
      // another pattern of four places
      [N, N, N, N], ['a', N, N, N], [N, 'a', N, N], [N, N, 'a', N], [N, N, N, 'a'],
      ['a', 'b', N, N], ['a', N, 'b', N], ['a', N, N, 'b'], [N, 'a', N, 'b'], [N, N, 'a', 'b'],
      [N, 'a', 'b', 'c'], ['a', N, 'b', 'c'], ['a', 'b', N, 'c'],
      // another length
      [], ['a'], ['a', 'b'], ['a', 'b', 'c'], [N, 'a', 'b'], ['a', 'b', 'c', 'd', 'e'], [N, 'a', 'b', N, N], ['a', 'b', 'c', N, N],
      // another type, at a used spot or an unused one
      ['a', 'b', 'c', 4], [N, 'a', 2, N], [N, 'a', 'b', 0], [false, 'a', 'b', N], [N, {}, 'b', N], [N, ['a'], 'b', N], ['a', 'b', 'c', []],
      'abcd', { 0: 'a', 1: 'b' }, null, 4,
    ];
    for (const options of bad) {
      expect(parseServer(json(question(1, { options: options as never })))).withContext(json(options)).toBeNull();
      expect(parseServer(json(joined('usr_me', { phase: 'question', question: question(1, { options: options as never }) })))).withContext(`snapshot ${json(options)}`).toBeNull();
    }
  });

  it('keeps a fill question\'s shape: no options, or strings only, never a null', () => {
    expect(parseServer(json(fill(1)))).toEqual(fill(1) as never);
    expect(parseServer(json({ ...fill(1), options: ['a'] }))).not.toBeNull();
    for (const options of [[null, 'a', 'b', null], [null], ['a', null], null]) {
      expect(parseServer(json({ ...fill(1), options }))).withContext(json(options)).toBeNull();
      expect(parseServer(json(joined('usr_me', { phase: 'question', question: { ...fill(1), options } as never })))).withContext(`snapshot ${json(options)}`).toBeNull();
    }
  });

  it('takes choose with a string look, any string, and drops one whose look is missing or not a string', () => {
    for (const look of ['koi', 'shark', '']) expect(parseServer(json({ t: 'choose', look }))).withContext(look).toEqual({ t: 'choose', look } as never);
    for (const bad of [{ t: 'choose' }, { t: 'choose', look: 5 }, { t: 'choose', look: null }, { t: 'choose', look: ['koi'] }]) {
      expect(parseServer(json(bad))).withContext(json(bad)).toBeNull();
    }
  });

  it('lets a snapshot question\'s member through, whatever it holds: the reducer reads only false', () => {
    for (const member of [false, true, 'no', undefined]) {
      const j = joined('usr_me', { phase: 'question', question: { ...question(2), member } as never });
      expect(parseServer(json(j))).withContext(String(member)).toEqual(JSON.parse(json(j)));
    }
  });

  it('lets through a field the server adds later', () => {
    expect(parseServer(json({ t: 'pong', now: 1, extra: true }))).not.toBeNull();
  });

  it('ignores what is not a known message of the right shape, and never throws', () => {
    const bad: unknown[] = [
      42, null, undefined, {}, 'not json', '[]', '"pong"', json(null), json([{ t: 'pong', now: 1 }]),
      json({ t: 'mystery' }), json({ t: 'toString' }), json({ t: '__proto__' }), json({ now: 1 }),
      json({ t: 'pong' }), json({ t: 'pong', now: '1' }), json({ t: 'pong', now: 1.5 }),
      json({ ...question(1), options: undefined }),
      json({ ...question(1), kind: 'essay' }),
      json({ ...question(1), asker: 4 }),
      json({ ...fill(1), options: 'abc' }),
      json({ t: 'locked', hook: 7 }),
      json({ t: 'locked', hook: '1' }),
      json({ ...swim('usr_a', { x: 1, y: 2 }, { x: 3, y: 4 }, 1), from: { x: 1 } }),
      json({ ...reveal(1), right: 1.5 }),
      json({ ...reveal(1), net: 'lost' }),
      json({ ...reveal(1), players: [{ id: 'usr_a', outcome: 'maybe', gained: 0, points: 0, streak: 0, place: 1 }] }),
      json({ t: 'roster', players: [{ id: 'usr_a', name: 'A', look: 'koi', slot: 0 }] }),
      json({ ...joined('usr_me'), snapshot: { ...joined('usr_me').snapshot, phase: 'nap' } }),
      json({ ...joined('usr_me'), snapshot: { ...joined('usr_me').snapshot, question: { ...question(1), t: 'reveal' } } }),
      json({ ...joined('usr_me'), snapshot: { ...joined('usr_me').snapshot, swims: [{ t: 'swim' }] } }),
      json({ ...joined('usr_me'), sea: { width: 1600, height: 900, speed: 0, hooks: HOOKS } }),
      json({ t: 'ended', early: 'no', ranking: [] }),
    ];
    for (const b of bad) expect(() => parseServer(b)).not.toThrow();
    for (const b of bad) expect(parseServer(b)).withContext(String(b)).toBeNull();
  });
});

describe('frameOf', () => {
  const m = (v: object) => v as BrowserMessage;

  it('writes each message with the fields the server reads and no others', () => {
    expect(frameOf(m({ t: 'auth', token: 'abc' }))).toBe('{"t":"auth","token":"abc"}');
    expect(frameOf(m({ t: 'auth', token: 'abc', choose: true, x: 1 }))).toBe('{"t":"auth","token":"abc","choose":true}');
    expect(frameOf(m({ t: 'auth', token: 'abc', choose: false }))).toBe('{"t":"auth","token":"abc","choose":false}');
    expect(frameOf(m({ t: 'auth', token: 'abc', check: true }))).toBe('{"t":"auth","token":"abc","check":true}');
    expect(frameOf(m({ t: 'auth', token: 'abc', choose: true, check: false }))).toBe('{"t":"auth","token":"abc","choose":true,"check":false}');
    expect(frameOf(m({ t: 'enter', look: 'koi', id: 'x' }))).toBe('{"t":"enter","look":"koi"}');
    expect(frameOf(m({ t: 'look', id: 'koi', extra: 1 }))).toBe('{"t":"look","id":"koi"}');
    expect(frameOf(m({ t: 'mode', plays: false }))).toBe('{"t":"mode","plays":false}');
    expect(frameOf(m({ t: 'tap', x: 1.5, y: -2 }))).toBe('{"t":"tap","x":1.5,"y":-2}');
    expect(frameOf(m({ t: 'tap', hook: 3 }))).toBe('{"t":"tap","hook":3}');
    expect(frameOf(m({ t: 'answer', text: 'Hà Nội' }))).toBe('{"t":"answer","text":"Hà Nội"}');
    for (const t of ['start', 'pause', 'resume', 'end', 'ping']) expect(frameOf(m({ t, junk: 'x' }))).toBe(`{"t":"${t}"}`);
  });

  it('refuses what the server would close the connection for', () => {
    const bad: object[] = [
      { t: 'auth' }, { t: 'auth', token: 5 }, { t: 'look', id: '' }, { t: 'look', id: 7 }, { t: 'mode', plays: 'true' },
      { t: 'mode' }, { t: 'answer', text: null }, { t: 'tap' }, { t: 'tap', x: NaN, y: 1 }, { t: 'tap', x: 1, y: Infinity },
      { t: 'tap', x: '1', y: 1 }, { t: 'tap', hook: 1.5 }, { t: 'tap', hook: 2 ** 31 }, { t: 'tap', hook: 1, x: 1, y: 1 },
      { t: 'hello' }, { t: 'auth', token: 'a', choose: 'yes' }, { t: 'auth', token: 'a', choose: null }, { t: 'enter' },
      { t: 'enter', look: 5 }, { t: 'enter', look: '' }, { t: 'auth', token: 'a', check: 'yes' }, { t: 'auth', token: 'a', check: null },
    ];
    for (const b of bad) expect(frameOf(m(b))).withContext(JSON.stringify(b)).toBeNull();
  });

  it('refuses any frame over the server limit in UTF-8 bytes', () => {
    const fits = (n: number, ch: string) => frameOf(m({ t: 'answer', text: ch.repeat(n) }));
    const room = SERVER.maxFrameBytes - '{"t":"answer","text":""}'.length;
    expect(fits(room, 'a')).not.toBeNull();
    expect(fits(room + 1, 'a')).toBeNull();
    expect(fits(Math.floor(room / 3), 'ộ')).not.toBeNull();
    expect(fits(Math.floor(room / 3) + 1, 'ộ')).toBeNull();
  });
});

describe('measureAnswer, the backend\'s matchText and isBlankAnswer', () => {
  const max = SERVER.maxAnswerLength;

  it('counts after lower case in the root locale, where İ becomes two units', () => {
    expect(measureAnswer('İ'.repeat(max / 2))).toEqual({ kind: 'ok', text: 'İ'.repeat(max / 2), length: max });
    expect(measureAnswer('İ'.repeat(max / 2 + 1))).toEqual({ kind: 'too-long', text: 'İ'.repeat(max / 2 + 1), length: max + 2 });
    expect(measureAnswer('A'.repeat(max)).kind).toBe('ok');
    expect(measureAnswer('A'.repeat(max + 1)).kind).toBe('too-long');
    // Counted in UTF-16 units, as a JVM string's length.
    expect(measureAnswer('🐟'.repeat(max / 2)).kind).toBe('ok');
    expect(measureAnswer('🐟'.repeat(max / 2) + 'a').kind).toBe('too-long');
  });

  it('finds blank an answer of nothing but spaces and format characters (category Cf)', () => {
    for (const blank of ['', '   ', '\u200B', '\uFEFF', '\u200B \u2060\u00AD', '\t\u200D\n', '\u{E0001}']) {
      expect(measureAnswer(blank).kind).withContext(JSON.stringify(blank)).toBe('blank');
    }
    expect(measureAnswer('a\u200B')).toEqual({ kind: 'ok', text: 'a\u200B', length: 2 });
  });

  it('makes one space of every run of Kotlin\'s whitespace, and none at either end', () => {
    // No-break and figure spaces, the separators U+001C to U+001F and the line separator are Kotlin whitespace.
    expect(measureAnswer('\u00A0Hà\u2007\u202F Nội\u001C\u001F\u2028').text).toBe('Hà Nội');
    expect(measureAnswer(' \t\r\n\u000B\f\u3000a').text).toBe('a');
    // U+0085 and U+FEFF are not: they stay, and count.
    expect(measureAnswer('a\u0085b')).toEqual({ kind: 'ok', text: 'a\u0085b', length: 3 });
    expect(measureAnswer('\uFEFFa ')).toEqual({ kind: 'ok', text: '\uFEFFa', length: 2 });
  });

  it('composes to NFC before it counts', () => {
    expect(measureAnswer('Hue\u0302\u0301')).toEqual({ kind: 'ok', text: 'Huế', length: 3 });
  });
});
