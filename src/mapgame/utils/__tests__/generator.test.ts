import {
  CITIES,
  flagEmoji,
  getDailyCities,
  getQuickPlayCities,
  mulberry32,
  promptSubtitle,
  toLocalDateString,
} from '../generator';
import { ROUND_TIERS } from '../scoring';

const ids = (list: { id: number }[]) => list.map((c) => c.id);

describe('getDailyCities', () => {
  it('gives the same 5 for the same date', () => {
    const a = getDailyCities(new Date(2026, 11, 1, 8));
    const b = getDailyCities(new Date(2026, 11, 1, 23, 59));
    expect(ids(a)).toEqual(ids(b));
  });

  it('gives different cities on different dates', () => {
    const days = new Set<string>();
    for (let d = 1; d <= 30; d++) days.add(ids(getDailyCities(new Date(2026, 11, d))).join(','));
    expect(days.size).toBe(30);
  });

  it('never repeats a city and always follows the tier order', () => {
    for (let d = 0; d < 400; d++) {
      const cities = getDailyCities(new Date(2027, 0, 1 + d));
      expect(cities.map((c) => c.tier)).toEqual([...ROUND_TIERS]);
      expect(new Set(ids(cities)).size).toBe(5);
    }
  });
});

describe('getQuickPlayCities', () => {
  it('never repeats and follows the tier order', () => {
    for (let i = 0; i < 300; i++) {
      const cities = getQuickPlayCities(mulberry32(i));
      expect(cities.map((c) => c.tier)).toEqual([...ROUND_TIERS]);
      expect(new Set(ids(cities)).size).toBe(5);
    }
  });

  it('stays distinct even with a stuck random source', () => {
    let n = 0;
    const cities = getQuickPlayCities(() => [0, 0, 0, 0.5, 0, 0.5, 0.99][n++ % 7]);
    expect(new Set(ids(cities)).size).toBe(5);
  });
});

describe('helpers', () => {
  it('formats the local date', () => {
    expect(toLocalDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('makes flag emoji', () => {
    expect(flagEmoji('JP')).toBe('🇯🇵');
    expect(flagEmoji('')).toBe('');
  });
  it('builds the prompt subtitle from the label', () => {
    const ny = CITIES.find((c) => c.id === 5128581)!;
    expect(promptSubtitle(ny)).toBe('New York, United States');
    const tokyo = CITIES.find((c) => c.name === 'Tokyo')!;
    expect(promptSubtitle(tokyo)).toBe('Japan');
  });
  it('every label starts with the city name', () => {
    expect(CITIES.filter((c) => !c.label.startsWith(c.name + ', '))).toEqual([]);
  });
});
