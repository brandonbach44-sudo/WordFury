import { buildShareText, roundSquare, secondsToMidnight, shortDate } from '../share';

describe('map game share text', () => {
  it('matches the plan example', () => {
    expect(buildShareText([95, 92, 90, 70, 10], 812, '2026-11-30')).toBe('Word Fury Map Game, Nov 30\n🟩🟩🟩🟨🟥\n812 / 1000');
  });
  it('uses the round colour bands', () => {
    expect([100, 90, 89, 60, 59, 30, 29, 0].map(roundSquare).join('')).toBe('🟩🟩🟨🟨🟧🟧🟥🟥');
  });
  it('labels Quick Play', () => {
    expect(buildShareText([100, 100, 100, 100, 100], 1000).split('\n')[0]).toBe('Word Fury Map Game, Quick Play');
  });
  it('reads dates without a time zone shift', () => {
    expect(shortDate('2027-01-01')).toBe('Jan 1');
  });
  it('counts down to local midnight', () => {
    expect(secondsToMidnight(new Date(2026, 11, 1, 23, 59, 0))).toBe(60);
  });
});
