import { basePoints, calculateWordScore, GRID_BUSTER_BONUS, scoreRoundWord } from '../scoring';
import { advanceHotStreak, formatMultiplier, NO_STREAK, type HotStreak } from '../hotStreak';

// Plays a list of words through scoreRoundWord the way GameScreen does and
// returns each word's result plus the round total.
function playRound(words: { word: string; at: number }[], longestInGrid: number) {
  let streak: HotStreak = NO_STREAK;
  let gridBusterAwarded = false;
  let total = 0;
  const results = words.map(({ word, at }) => {
    const r = scoreRoundWord(word, { longestInGrid, gridBusterAwarded, streak, now: at });
    streak = r.streak;
    gridBusterAwarded = gridBusterAwarded || r.gridBuster;
    total += r.points + r.gridBusterBonus;
    return r;
  });
  return { results, total };
}

// Words spaced far enough apart that the Hot Streak never builds.
const slow = (words: string[]) => words.map((word, i) => ({ word, at: i * 10_000 }));

describe('Word Grid points by length', () => {
  it('follows the table', () => {
    expect([3, 4, 5, 6, 7, 8, 9, 10].map(basePoints)).toEqual([100, 200, 400, 700, 1100, 1500, 1900, 2300]);
  });

  it('keeps the rare-letter and all-tile bonuses', () => {
    expect(calculateWordScore('jazz')).toBe(200 + 300);
    expect(calculateWordScore('tax')).toBe(100 + 100);
    expect(calculateWordScore('cats', { isAllTile: true })).toBe(200 + 1000);
  });

  it('seven 4-letter words score less than three 7-letter words', () => {
    const short = playRound(slow(['bats', 'cats', 'hats', 'mats', 'pats', 'rats', 'vats']), 8);
    const long = playRound(slow(['painter', 'pertain', 'repaint']), 8);
    expect(short.total).toBe(1400);
    expect(long.total).toBe(3300);
    expect(short.total).toBeLessThan(long.total);
  });
});

describe('Grid Buster', () => {
  it('pays once per round, even with several words tied for longest', () => {
    const { results, total } = playRound(slow(['cats', 'painter', 'pertain', 'repaint']), 7);
    expect(results.map((r) => r.gridBuster)).toEqual([false, true, false, false]);
    expect(total).toBe(200 + 3 * 1100 + GRID_BUSTER_BONUS);
  });

  it('pays nothing when no word reaches the longest length', () => {
    const { results } = playRound(slow(['cats', 'painter']), 8);
    expect(results.some((r) => r.gridBuster)).toBe(false);
  });

  it('is not multiplied by the Hot Streak', () => {
    const { results } = playRound(
      [
        { word: 'cats', at: 0 },
        { word: 'painter', at: 1000 }, // x1.1
      ],
      7
    );
    expect(results[1].points).toBe(1210);
    expect(results[1].gridBusterBonus).toBe(GRID_BUSTER_BONUS);
  });
});

describe('Hot Streak', () => {
  it('builds by 0.1 per quick 4+ letter word and caps at x1.5', () => {
    const words = ['bats', 'cats', 'hats', 'mats', 'pats', 'rats', 'vats', 'oats'];
    const { results } = playRound(words.map((word, i) => ({ word, at: i * 3000 })), 8);
    expect(results.map((r) => r.streakSteps)).toEqual([0, 1, 2, 3, 4, 5, 5, 5]);
    expect(results.map((r) => r.points)).toEqual([200, 220, 240, 260, 280, 300, 300, 300]);
    expect(formatMultiplier(5)).toBe('x1.5');
  });

  it('counts 4 seconds exactly as in time, and resets after a longer gap', () => {
    const { results } = playRound(
      [
        { word: 'bats', at: 0 },
        { word: 'cats', at: 4000 }, // exactly 4 s: x1.1
        { word: 'hats', at: 8001 }, // 4.001 s: back to x1.0
        { word: 'mats', at: 9000 }, // x1.1 again
      ],
      8
    );
    expect(results.map((r) => r.streakSteps)).toEqual([0, 1, 0, 1]);
  });

  it('ignores 3-letter words: they do not build it, get it, or break it', () => {
    const { results } = playRound(
      [
        { word: 'bats', at: 0 },
        { word: 'cats', at: 2000 }, // x1.1
        { word: 'cat', at: 3000 }, // no multiplier
        { word: 'bat', at: 5000 },
        { word: 'hats', at: 5500 }, // 3.5 s after CATS: x1.2
        { word: 'rat', at: 12000 }, // long gap, but a 3-letter word
      ],
      8
    );
    expect(results.map((r) => r.streakSteps)).toEqual([0, 1, 0, 0, 2, 0]);
    expect(results[2].points).toBe(100);
    // The 3-letter word left the streak exactly as it was.
    expect(results[5].streak).toBe(results[4].streak);
  });

  it('a 3-letter word does not keep a streak alive past 4 seconds', () => {
    let streak = advanceHotStreak(NO_STREAK, 4, 0).streak;
    streak = advanceHotStreak(streak, 3, 3000).streak; // ignored
    expect(advanceHotStreak(streak, 4, 4500).steps).toBe(0);
  });

  it('rounds each word to a whole multiple of 10', () => {
    // 700 x 1.1 is 770.0000000000001 in floating point.
    expect(calculateWordScore('planet', { streakSteps: 1 })).toBe(770);
    for (let steps = 0; steps <= 5; steps++) {
      for (const word of ['tax', 'jazz', 'quartz', 'painter', 'painters']) {
        expect(calculateWordScore(word, { streakSteps: steps }) % 10).toBe(0);
      }
    }
  });
});
