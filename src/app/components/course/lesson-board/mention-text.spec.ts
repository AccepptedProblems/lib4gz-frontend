import { excerptText, mayStartTag, taggedIn, toDisplay, toStored } from './mention-text';
import { TAG_PLACES } from './tag-places.spec-data';

const an = { id: 'usr_an', name: 'An', avatarUrl: null };
const anBinh = { id: 'usr_ab', name: 'An Binh', avatarUrl: null };

describe('mention text', () => {
  it('shows a saved token as @Name and turns it back on save', () => {
    const stored = 'Hi <@usr_an> and <@usr_ab>, see (<@usr_an>)';
    const shown = toDisplay(stored, [an, anBinh]);
    expect(shown).toBe('Hi @An and @An Binh, see (@An)');
    expect(toStored(shown, [an, anBinh])).toBe(stored);
  });

  it('turns only the names of the list, never inside a longer word or an address', () => {
    expect(toStored('@Anh @Bao mai@An.test @An', [an])).toBe('@Anh @Bao mai@An.test <@usr_an>');
    expect(toStored('@Anông', [an])).toBe('@Anông');
    expect(toStored('@An', [])).toBe('@An');
  });

  it('gives a shared name to the first picked', () => {
    expect(toStored('@An', [an, { id: 'usr_2', name: 'An', avatarUrl: null }])).toBe('<@usr_an>');
  });

  it('takes as tagged only the people the text holds, not those of a quote', () => {
    expect(taggedIn('<@usr_ab> hello', [an, anBinh])).toEqual([anBinh]);
  });

  it('shows an excerpt with names, dropping a token cut in half', () => {
    expect(excerptText('Ask <@usr_an> or <@usr_a', [an])).toBe('Ask @An or ');
  });

  // Loose on purpose: a few milliseconds when the text is read once, several hundred when once per tag.
  it('reads a long text full of tags once, not once per tag', () => {
    const text = '@An '.repeat(500);
    const start = performance.now();
    expect(toStored(text, [an])).toBe('<@usr_an> '.repeat(500));
    expect(performance.now() - start).toBeLessThan(150);
  });

  it('tags only where a tag may start', () => {
    for (const [before, after, tagged] of TAG_PLACES) {
      const text = `${before}@An${after}`;
      expect(mayStartTag(text, before.length)).withContext(JSON.stringify(text)).toBe(tagged);
      expect(toStored(text, [an])).withContext(JSON.stringify(text)).toBe(tagged ? `${before}<@usr_an>${after}` : text);
    }
  });
});
