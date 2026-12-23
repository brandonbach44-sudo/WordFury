import { FIRST_DATE, LAST_DATE, PUZZLES, dailyFor, puzzleById, sizeKey } from '../puzzles';

const byId = (id: string) => PUZZLES.find((p) => p.id === id)!;
const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

describe('daily lookup', () => {
  it('plays the puzzle on its own date', () => {
    expect(dailyFor('2027-02-01')).toEqual({ id: 'cw-0001', rerun: false });
    expect(dailyFor(LAST_DATE)).toEqual({ id: PUZZLES[PUZZLES.length - 1].id, rerun: false });
  });

  it('before the first date uses the puzzle from 364 days later, not as a rerun', () => {
    for (const date of ['2026-12-23', '2027-01-15', '2027-01-31', '2026-02-01']) {
      const pick = dailyFor(date);
      expect(pick.rerun).toBe(false);
      const p = byId(pick.id);
      expect(p.date >= FIRST_DATE).toBe(true);
      expect(weekday(p.date)).toBe(weekday(date));
    }
    expect(byId(dailyFor('2027-01-15').id).date).toBe('2028-01-14');
    expect(byId(dailyFor('2027-01-31').id).date).toBe('2028-01-30');
  });

  it('after the last date replays from 364 days earlier, as a rerun', () => {
    for (const date of ['2028-02-01', '2028-06-15', '2029-03-01', '2031-11-30']) {
      const pick = dailyFor(date);
      expect(pick.rerun).toBe(true);
      const p = byId(pick.id);
      expect(weekday(p.date)).toBe(weekday(date));
    }
    expect(byId(dailyFor('2028-02-01').id).date).toBe('2027-02-02');
  });

  it('keeps Sundays on themed 7x7 puzzles in every case', () => {
    for (const date of ['2027-01-03', '2027-01-31', '2028-02-06', '2029-07-01']) {
      expect(weekday(date)).toBe(0);
      const p = puzzleById(dailyFor(date).id);
      expect(p.rows.length).toBe(7);
      expect(p.title).toBeTruthy();
    }
  });

  it('builds clues for every slot', () => {
    const p = puzzleById('cw-0001');
    expect(p.clues).toHaveLength(p.grid.slots.length);
    expect(p.clues[0]).toBe('Captain America, for short');
    expect(sizeKey(p)).toBe('5');
    expect(sizeKey(puzzleById('cw-0007'))).toBe('7');
  });
});
