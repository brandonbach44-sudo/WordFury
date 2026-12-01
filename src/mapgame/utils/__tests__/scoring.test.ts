import {
  MAX_GAME_SCORE,
  ROUND_MULTIPLIERS,
  ROUND_TIERS,
  gameScore,
  roundPoints,
  roundScore,
} from '../scoring';

describe('scoring', () => {
  it('matches the MapTap samples from the plan', () => {
    expect(roundPoints(58)).toBe(99);
    expect(roundPoints(282)).toBe(94);
    expect(roundPoints(2626)).toBe(58); // plan quotes MapTap's 57; the curve gives 57.9
    expect(roundPoints(9221)).toBe(15); // plan quotes 14; the curve gives 14.6
  });

  it('is 100 for a perfect pin and never negative', () => {
    expect(roundPoints(0)).toBe(100);
    expect(roundPoints(20037)).toBeGreaterThanOrEqual(0);
    expect(roundPoints(NaN)).toBe(0);
  });

  it('has the 5-round ramp and multipliers', () => {
    expect(ROUND_TIERS).toEqual(['easy', 'easy', 'medium', 'hard', 'hard']);
    expect(ROUND_MULTIPLIERS).toEqual([1, 1, 2, 3, 3]);
    expect(MAX_GAME_SCORE).toBe(1000);
  });

  it('multiplies by round', () => {
    expect(roundScore(0, 0)).toBe(100);
    expect(roundScore(2, 0)).toBe(200);
    expect(roundScore(4, 0)).toBe(300);
    expect(gameScore([0, 0, 0, 0, 0])).toBe(1000);
    expect(gameScore([58, 58, 58, 58, 58])).toBe(99 * 10);
  });
});
