// The Word Ladder daily is built from a frozen word list (data/dailyLadderWords.ts)
// so dictionary changes never move it. The fixture records the ladders the
// game produced for December 2026 before the list was frozen.
import fixture from './dailyLadders.dec2026.json';
import { generateDailyLadder } from '../generator';
import { DAILY_LADDER_WORDS } from '../../data/dailyLadderWords';
import { VALID_WORDS } from '../../../shared/words';

type Recorded = { start: string; end: string; par: number; solutionPath: string[] };

describe('Word Ladder daily', () => {
  it('gives the same ladders as before the list was frozen (December 1 to 31, 2026)', () => {
    const days = Object.entries(fixture as Record<string, Recorded>);
    expect(days).toHaveLength(31);
    for (const [dateISO, rec] of days) {
      const [y, m, d] = dateISO.split('-').map(Number);
      const p = generateDailyLadder(new Date(y, m - 1, d, 12));
      expect({ date: dateISO, start: p.start, end: p.end, par: p.par, solutionPath: p.solutionPath }).toEqual({
        date: dateISO,
        ...rec,
      });
    }
  });

  it('freezes 5,304 five-letter words, every one still in the dictionary', () => {
    expect(DAILY_LADDER_WORDS).toHaveLength(5304);
    expect(DAILY_LADDER_WORDS.every((w) => w.length === 5 && VALID_WORDS.has(w))).toBe(true);
  });
});
