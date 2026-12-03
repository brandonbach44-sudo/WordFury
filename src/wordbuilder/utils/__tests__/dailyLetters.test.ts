// The Wordsmith daily's letter-set check reads a frozen word list
// (data/dailyLettersWords.ts) so dictionary changes never move it. The
// fixture records the letters the game produced for December 2, 2026 to
// December 1, 2029 before the list was frozen.
import fixture from './dailyLetters.2026-2029.json';
import { generateDailyLetters } from '../dailyLetters';
import { DAILY_LETTERS_WORDS } from '../../data/dailyLettersWords';
import { VALID_WORDS } from '../../../shared/words';

describe('Wordsmith daily', () => {
  it('gives the same letters as before the list was frozen, for three years', () => {
    const days = Object.entries(fixture as Record<string, string>);
    expect(days).toHaveLength(1096);
    const differ: string[] = [];
    for (const [dateISO, letters] of days) {
      const [y, m, d] = dateISO.split('-').map(Number);
      const got = generateDailyLetters(new Date(y, m - 1, d, 12)).join('');
      if (got !== letters) differ.push(`${dateISO}: ${letters} became ${got}`);
    }
    expect(differ).toEqual([]);
  });

  it('freezes 15,828 words of 3 to 6 letters, every one still in the dictionary', () => {
    expect(DAILY_LETTERS_WORDS).toHaveLength(15828);
    expect(DAILY_LETTERS_WORDS.every((w) => w.length >= 3 && w.length <= 6 && VALID_WORDS.has(w))).toBe(true);
  });
});
