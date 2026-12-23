import {
  ALL_DIGITS,
  boardToString,
  candidatesAt,
  countSolutions,
  isValidSolution,
  LEVELS,
  parseBoard,
  PEERS,
} from '../board';
import { applyTransform, IDENTITY, randomTransform } from '../transform';
import {
  BANK,
  buildPuzzle,
  dailyPuzzleId,
  cleanPuzzleId,
  dayNumber,
  mulberry32,
} from '../puzzle';
import { findHint, solveWithSingles } from '../hints';
import {
  applyHint,
  check,
  enterDigit,
  erase,
  flagExistingMistakes,
  newGame,
  setAutoCandidates,
  toggleNote,
  totalAssists,
  undo,
} from '../game';
import { finalSeconds } from '../scoring';

const filled = (b: number[]) => b.filter((v) => v !== 0).length;
const symmetric = (b: number[]) => b.every((v, i) => (v === 0) === (b[80 - i] === 0));

describe('puzzle bank', () => {
  it('has the planned counts and version 1', () => {
    expect(BANK.version).toBe(1);
    expect(BANK.easy).toHaveLength(500);
    expect(BANK.medium).toHaveLength(800);
    expect(BANK.hard).toHaveLength(600);
  });

  it('every puzzle has a valid, unique solution its givens match, with symmetric givens', () => {
    const givensRange = { easy: [36, 40], medium: [30, 35], hard: [24, 30] } as const;
    for (const level of LEVELS) {
      for (const entry of BANK[level]) {
        const p = parseBoard(entry.p);
        const s = parseBoard(entry.s);
        expect(isValidSolution(s)).toBe(true);
        expect(p.every((v, i) => v === 0 || v === s[i])).toBe(true);
        expect(symmetric(p)).toBe(true);
        const n = filled(p);
        expect(n >= givensRange[level][0] && n <= givensRange[level][1]).toBe(true);
        expect(countSolutions(p)).toBe(1);
      }
    }
  });

  it('easy puzzles fall to singles alone, medium and hard never do', () => {
    for (const level of LEVELS) {
      for (const entry of BANK[level]) {
        const done = filled(solveWithSingles(parseBoard(entry.p))) === 81;
        expect([level, done]).toEqual([level, level === 'easy']);
      }
    }
  });

  it('has no duplicate puzzles', () => {
    const all = LEVELS.flatMap((l) => BANK[l].map((e) => e.p));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('transforms', () => {
  it('keep 200 puzzles unique, symmetric and at the same difficulty', () => {
    const random = mulberry32(42);
    for (let k = 0; k < 200; k++) {
      const level = LEVELS[k % 3];
      const entry = BANK[level][Math.floor(random() * BANK[level].length)];
      const t = randomTransform(random);
      const p = parseBoard(entry.p);
      const tp = applyTransform(p, t);
      const ts = applyTransform(parseBoard(entry.s), t);
      expect(isValidSolution(ts)).toBe(true);
      expect(tp.every((v, i) => v === 0 || v === ts[i])).toBe(true);
      expect(filled(tp)).toBe(filled(p));
      expect(symmetric(tp)).toBe(true);
      expect(countSolutions(tp)).toBe(1);
      // How far singles get is unchanged by relabelling and swaps.
      expect(filled(solveWithSingles(tp))).toBe(filled(solveWithSingles(p)));
    }
  });

  it('identity changes nothing', () => {
    const p = parseBoard(BANK.medium[0].p);
    expect(boardToString(applyTransform(p, IDENTITY))).toBe(BANK.medium[0].p);
  });
});

describe('saved puzzle ids', () => {
  it('drop the word index an older build saved, and rebuild the same puzzle', () => {
    const id = dailyPuzzleId(new Date(2026, 11, 17));
    const old = { ...id, word: 42 };
    const clean = cleanPuzzleId(old);
    expect(clean).toEqual(id);
    expect('word' in clean).toBe(false);
    expect(buildPuzzle(old).givens).toEqual(buildPuzzle(id).givens);
  });
});

describe('daily', () => {
  it('is the same puzzle and transform for the same date', () => {
    const a = dailyPuzzleId(new Date(2026, 11, 17, 8, 0));
    const b = dailyPuzzleId(new Date(2026, 11, 17, 23, 59));
    expect(a).toEqual(b);
    expect(a.level).toBe('medium');
  });

  it('is pinned for a fixed date, so a change to the draw order is caught', () => {
    const pz = buildPuzzle(dailyPuzzleId(new Date(2026, 11, 17)));
    expect({ index: pz.id.index, givens: boardToString(pz.givens) }).toMatchSnapshot();
  });

  it('differs between dates and does not reuse a bank index within 60 days', () => {
    const seen = new Map<number, number>();
    const start = new Date(2027, 0, 1);
    for (let d = 0; d < 300; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d);
      const id = dailyPuzzleId(date);
      const last = seen.get(id.index);
      if (last !== undefined) expect(d - last).toBeGreaterThanOrEqual(60);
      seen.set(id.index, d);
    }
  });

  it('counts days across daylight saving changes', () => {
    expect(dayNumber(new Date(2026, 0, 1))).toBe(0);
    expect(dayNumber(new Date(2026, 2, 9)) - dayNumber(new Date(2026, 2, 7))).toBe(2);
    expect(dayNumber(new Date(2026, 10, 2)) - dayNumber(new Date(2026, 10, 1))).toBe(1);
  });
});

describe('hints', () => {
  const pz = buildPuzzle(dailyPuzzleId(new Date(2026, 11, 17)));

  it('always fills a correct digit until the board is solved', () => {
    let values = pz.givens.slice();
    for (let k = 0; k < 81; k++) {
      const h = findHint(values, pz.givens, pz.solution, null);
      if (!h) break;
      expect(h.kind).not.toBe('wrong');
      expect(h.digit).toBe(pz.solution[h.cell]);
      expect(values[h.cell]).toBe(0);
      values = values.slice();
      values[h.cell] = h.digit;
    }
    expect(values).toEqual(pz.solution);
  });

  it('points at a wrong entry first, and explains a selected cell', () => {
    const values = pz.givens.slice();
    const empty = values.indexOf(0);
    const wrongDigit = (pz.solution[empty] % 9) + 1;
    values[empty] = wrongDigit;
    const h = findHint(values, pz.givens, pz.solution, null)!;
    expect(h).toMatchObject({ kind: 'wrong', cell: empty, message: `This ${wrongDigit} is not right.` });

    const other = pz.givens.indexOf(0, empty + 1);
    const h2 = findHint(pz.givens, pz.givens, pz.solution, other)!;
    expect(h2.cell).toBe(other);
    expect(h2.digit).toBe(pz.solution[other]);
  });
});

describe('game actions', () => {
  const pz = buildPuzzle(dailyPuzzleId(new Date(2026, 11, 17)));
  const ctx = { givens: pz.givens, solution: pz.solution };
  const settings = { autoRemoveNotes: true, highlightMistakes: false };
  const empty = pz.givens.indexOf(0);
  const given = pz.givens.findIndex((v) => v !== 0);

  it('enters, toggles off, and ignores givens', () => {
    let s = newGame(ctx);
    s = enterDigit(s, ctx, settings, empty, 5).state;
    expect(s.values[empty]).toBe(5);
    s = enterDigit(s, ctx, settings, empty, 5).state;
    expect(s.values[empty]).toBe(0);
    const r = enterDigit(s, ctx, settings, given, 1);
    expect(r.events.changed).toBe(false);
  });

  it('removes a placed digit from peer notes, in one undo step with the entry', () => {
    let s = newGame(ctx);
    const peerEmpty = pz.givens.findIndex((v, i) => v === 0 && i !== empty && Math.floor(i / 9) === Math.floor(empty / 9));
    const d = pz.solution[empty];
    s = toggleNote(s, ctx, peerEmpty, d).state;
    expect(s.notes[peerEmpty]).toBe(1 << (d - 1));
    s = enterDigit(s, ctx, settings, empty, d).state;
    expect(s.notes[peerEmpty]).toBe(0);
    s = undo(s).state;
    expect(s.values[empty]).toBe(0);
    expect(s.notes[peerEmpty]).toBe(1 << (d - 1));
  });

  it('auto candidates fill every empty cell, stay as notes when off, and undo as one step', () => {
    let s = newGame(ctx);
    s = setAutoCandidates(s, true).state;
    expect(s.usedAutoCandidates).toBe(true);
    for (let i = 0; i < 81; i++) {
      if (!pz.givens[i]) expect(s.notes[i]).toBe(candidatesAt(pz.givens, i));
    }
    s = setAutoCandidates(s, false).state;
    expect(s.notes[empty]).toBe(candidatesAt(pz.givens, empty));
    s = undo(s).state;
    expect(s.autoCandidates).toBe(true);
    s = undo(s).state;
    expect(s.autoCandidates).toBe(false);
    expect(s.notes.every((n) => n === 0)).toBe(true);
    expect(candidatesAt(pz.givens, empty) & ~ALL_DIGITS).toBe(0);
  });

  it('erases an entry, then notes', () => {
    let s = newGame(ctx);
    s = toggleNote(s, ctx, empty, 3).state;
    s = erase(s, ctx, empty).state;
    expect(s.notes[empty]).toBe(0);
    s = enterDigit(s, ctx, settings, empty, 4).state;
    s = erase(s, ctx, empty).state;
    expect(s.values[empty]).toBe(0);
  });

  it('Auto Pencil puts an erased answer back in the notes of the cells around it', () => {
    let s = setAutoCandidates(newGame(ctx), true).state;
    const before = s.notes.slice();
    // An empty cell whose answer is still a note in an empty cell around it.
    const has = (i: number) => (p: number) => !pz.givens[p] && (before[p] & (1 << (pz.solution[i] - 1))) !== 0;
    const cell = before.findIndex((_, i) => !pz.givens[i] && PEERS[i].some(has(i)));
    const d = pz.solution[cell];
    const peer = PEERS[cell].find(has(cell))!;
    s = enterDigit(s, ctx, settings, cell, d).state;
    expect(s.notes[peer] & (1 << (d - 1))).toBe(0);
    s = erase(s, ctx, cell).state;
    expect(s.notes).toEqual(before);
    s = enterDigit(s, ctx, settings, cell, d).state;
    s = enterDigit(s, ctx, settings, cell, d).state;
    expect(s.notes).toEqual(before);
    s = undo(s).state;
    expect(s.values[cell]).toBe(d);
  });

  it('counts hints, checks and flagged mistakes once each', () => {
    let s = newGame(ctx);
    const wrong = (pz.solution[empty] % 9) + 1;
    s = enterDigit(s, ctx, { ...settings, highlightMistakes: true }, empty, wrong).state;
    expect(s.assists.mistakes).toBe(1);
    s = flagExistingMistakes(s, ctx).state;
    expect(s.assists.mistakes).toBe(1);
    s = check(s, ctx).state;
    expect(s.checkMarks).toEqual([empty]);
    const hint = findHint(s.values, pz.givens, pz.solution, null)!;
    s = applyHint(s, ctx, settings, hint).state;
    expect(s.values[empty]).toBe(0);
    expect(s.checkMarks).toEqual([]);
    expect(totalAssists(s.assists)).toBe(3);
  });

  it('reports completed units and the solve', () => {
    let s = newGame(ctx);
    let solved = false;
    let units = 0;
    for (let i = 0; i < 81; i++) {
      if (pz.givens[i]) continue;
      const r = enterDigit(s, ctx, settings, i, pz.solution[i]);
      s = r.state;
      units += r.events.completedUnits.length;
      solved = r.events.solved;
    }
    expect(solved).toBe(true);
    expect(units).toBe(27);
    expect(s.unitsCompleted).toBe(27);
  });
});

describe('scoring', () => {
  it('adds 30 seconds per assist and caps at the leaderboard limit', () => {
    expect(finalSeconds(372, 0)).toBe(372);
    expect(finalSeconds(372, 1)).toBe(402);
    expect(finalSeconds(99990, 3)).toBe(99999);
  });
});
