// The whole puzzle file, checked (CROSSWORD_PLAN.md 6).
import bank from '../../data/puzzles.json';
import { buildGrid } from '../grid';
import { PuzzleData } from '../puzzles';

const PUZZLES = (bank as unknown as { puzzles: PuzzleData[] }).puzzles;

function addDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function isSunday(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

describe('crossword puzzle file', () => {
  it('has puzzles in date order with no missing or repeated date', () => {
    expect(PUZZLES.length).toBeGreaterThan(0);
    for (let i = 1; i < PUZZLES.length; i++) {
      expect(PUZZLES[i].date).toBe(addDay(PUZZLES[i - 1].date));
    }
  });

  it('has unique ids', () => {
    expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(PUZZLES.length);
  });

  it('has square grids: 7x7 on Sundays, 5x5 on every other day', () => {
    for (const p of PUZZLES) {
      const n = p.rows.length;
      for (const r of p.rows) expect(r.length).toBe(n);
      expect([p.date, n]).toEqual([p.date, isSunday(p.date) ? 7 : 5]);
      for (const r of p.rows) expect(r).toMatch(/^[A-Z#]+$/);
    }
  });

  it('has a theme title on Sundays only', () => {
    for (const p of PUZZLES) {
      if (isSunday(p.date)) expect(typeof p.title === 'string' && p.title.length > 0).toBe(true);
      else expect(p.title).toBeNull();
    }
  });

  it('has a clue for every slot and a slot for every clue, and no word under 3 letters', () => {
    for (const p of PUZZLES) {
      const g = buildGrid(p.rows);
      const across = g.slots.filter((s) => s.dir === 'across').map((s) => String(s.num));
      const down = g.slots.filter((s) => s.dir === 'down').map((s) => String(s.num));
      expect([p.id, Object.keys(p.across).sort()]).toEqual([p.id, across.slice().sort()]);
      expect([p.id, Object.keys(p.down).sort()]).toEqual([p.id, down.slice().sort()]);
      for (const s of g.slots) expect([p.id, s.num, s.answer.length >= 3]).toEqual([p.id, s.num, true]);
    }
  });

  it('puts every letter in both an Across and a Down word', () => {
    for (const p of PUZZLES) {
      const g = buildGrid(p.rows);
      g.black.forEach((b, i) => {
        if (!b) expect([p.id, i, g.acrossOf[i] >= 0, g.downOf[i] >= 0]).toEqual([p.id, i, true, true]);
      });
    }
  });

  it('has clues of 58 characters or less, with no em dashes', () => {
    for (const p of PUZZLES) {
      for (const clue of [...Object.values(p.across), ...Object.values(p.down)]) {
        expect(clue.trim().length).toBeGreaterThan(0);
        expect([p.id, clue, clue.length <= 58]).toEqual([p.id, clue, true]);
        expect(clue).not.toMatch(/\u2014/);
      }
      if (p.title) expect(p.title).not.toMatch(/\u2014/);
    }
  });
});
