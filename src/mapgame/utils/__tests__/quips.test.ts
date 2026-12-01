import { FAR_ONLY_LINES, PERFECT_PIN_LINES, QUIP_BANDS, quipFor, quipLines } from '../../data/quips';
import { roundPoints } from '../scoring';

const WRONG_CONTINENT = 'Wrong continent, right planet.';

describe('quips', () => {
  it('gives a perfect pin line for 100 points', () => {
    expect(PERFECT_PIN_LINES.length).toBeGreaterThanOrEqual(6);
    expect(quipLines(10, roundPoints(10))).toBe(PERFECT_PIN_LINES);
    // 30 km is 99 points: a normal under-50 km line.
    expect(roundPoints(30)).toBe(99);
    expect(quipLines(30, 99)).toBe(QUIP_BANDS[0].lines);
  });

  it('moved three lines to the over-3,000 km band', () => {
    const [, , , mid, far] = QUIP_BANDS;
    for (const line of [
      'Ambitious. Not accurate, but ambitious.',
      'Somewhere a globe is shaking its head.',
      'Getting colder.',
    ]) {
      expect(mid.lines).not.toContain(line);
      expect(far.lines).toContain(line);
    }
  });

  it('says "wrong continent" only past 6,000 km', () => {
    expect(FAR_ONLY_LINES).toContain(WRONG_CONTINENT);
    expect(quipLines(4500, roundPoints(4500))).not.toContain(WRONG_CONTINENT);
    expect(quipLines(6500, roundPoints(6500))).toContain(WRONG_CONTINENT);
    for (const b of QUIP_BANDS) expect(b.lines).not.toContain(WRONG_CONTINENT);
  });

  it('picks from the right band', () => {
    expect(QUIP_BANDS[1].lines).toContain(quipFor(120, roundPoints(120), () => 0.3));
    expect(QUIP_BANDS[3].lines).toContain(quipFor(2000, roundPoints(2000), () => 0.99));
  });

  it('has no em dashes', () => {
    const all = [...PERFECT_PIN_LINES, ...FAR_ONLY_LINES, ...QUIP_BANDS.flatMap((b) => b.lines)];
    expect(all.filter((l) => l.includes(String.fromCharCode(0x2014)))).toEqual([]);
  });
});
