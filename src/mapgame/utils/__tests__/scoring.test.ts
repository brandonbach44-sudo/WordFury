import {
  DECAY_KM,
  MAX_GAME_SCORE,
  PERFECT_KM,
  ROUND_MULTIPLIERS,
  ROUND_TIERS,
  gameScore,
  roundPoints,
  roundScore,
} from '../scoring';

describe('scoring', () => {
  it('uses the curve Brandon set after build 57', () => {
    expect(DECAY_KM).toBe(3000);
    expect(PERFECT_KM).toBe(25);
  });

  it('gives 100 to any pin within 25 km', () => {
    expect(roundPoints(0)).toBe(100);
    expect(roundPoints(12)).toBe(100);
    expect(roundPoints(25)).toBe(100);
    expect(roundPoints(26)).toBe(99);
  });

  it('falls off as exp(-km / 3000)', () => {
    expect(roundPoints(100)).toBe(97);
    expect(roundPoints(282)).toBe(91);
    expect(roundPoints(1000)).toBe(72);
    expect(roundPoints(2626)).toBe(42);
    expect(roundPoints(9221)).toBe(5);
  });

  it('is never negative and handles bad input', () => {
    expect(roundPoints(20037)).toBe(0);
    expect(roundPoints(NaN)).toBe(0);
    expect(roundPoints(-1)).toBe(0);
  });

  it('has the 5-round ramp and multipliers', () => {
    expect(ROUND_TIERS).toEqual(['easy', 'easy', 'medium', 'hard', 'hard']);
    expect(ROUND_MULTIPLIERS).toEqual([1, 1, 2, 3, 3]);
    expect(MAX_GAME_SCORE).toBe(1000);
  });

  it('multiplies by round', () => {
    expect(roundScore(0, 0)).toBe(100);
    expect(roundScore(2, 10)).toBe(200);
    expect(roundScore(4, 25)).toBe(300);
    expect(gameScore([0, 0, 0, 0, 0])).toBe(1000);
    expect(gameScore([100, 100, 100, 100, 100])).toBe(97 * 10);
  });
});
