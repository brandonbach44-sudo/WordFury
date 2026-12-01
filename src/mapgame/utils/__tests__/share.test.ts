import { buildShareText, missesAroundEarthLine, roundSquare, secondsToMidnight, shortDate } from '../share';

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

describe('the misses line', () => {
  it('matches the plan example', () => {
    expect(missesAroundEarthLine(48210, 12)).toBe('Your misses add up to 48,200 km, 1.2 times around the Earth.');
  });
  it('shows only after 5 games', () => {
    expect(missesAroundEarthLine(48210, 4)).toBeNull();
  });
  it('says a share of the way round before the first lap', () => {
    expect(missesAroundEarthLine(20000, 5)).toBe('Your misses add up to 20,000 km, 50% of the way around the Earth.');
  });
});
