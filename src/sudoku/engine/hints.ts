// The hint engine (SUDOKU_PLAN.md 7.6): the singles part of the grader,
// ported from planning/sudoku/build_bank.py. It only ever fills a digit that
// matches the solution; the techniques are there to explain why.

import { BOXES, candidatesAt, COLS, digitsOf, popcount, ROWS, UnitKind, boxOf, colOf, rowOf } from './board';

export type HintKind = 'wrong' | 'naked' | 'hidden' | 'fill';

export interface Hint {
  kind: HintKind;
  cell: number;
  /** The digit to fill, or for 'wrong' the digit to clear. */
  digit: number;
  /** For a hidden single, the unit it is the only place in. */
  unit?: UnitKind;
  /** One short line for the player. */
  message: string;
}

const UNIT_WORD: Record<UnitKind, string> = { row: 'row', col: 'column', box: 'box' };

/** A wrong entry the player made, if any (the selected cell first). */
export function findWrongEntry(
  values: number[],
  givens: number[],
  solution: number[],
  selected: number | null,
): number | null {
  const wrong = (i: number) => values[i] !== 0 && !givens[i] && values[i] !== solution[i];
  if (selected !== null && wrong(selected)) return selected;
  for (let i = 0; i < 81; i++) if (wrong(i)) return i;
  return null;
}

/** Is `digit` the only place for itself in one of cell's units? Easiest unit first. */
function hiddenUnit(values: number[], cell: number, digit: number): UnitKind | null {
  const b = 1 << (digit - 1);
  const units: [UnitKind, number[]][] = [
    ['box', BOXES[boxOf(cell)]],
    ['row', ROWS[rowOf(cell)]],
    ['col', COLS[colOf(cell)]],
  ];
  for (const [kind, cells] of units) {
    if (cells.every((i) => i === cell || !(candidatesAt(values, i) & b))) return kind;
  }
  return null;
}

function explain(values: number[], cell: number, digit: number): Hint {
  const cand = candidatesAt(values, cell);
  const unit = hiddenUnit(values, cell, digit);
  if (unit) {
    return { kind: 'hidden', cell, digit, unit, message: `${digit} can only go here in this ${UNIT_WORD[unit]}.` };
  }
  if (popcount(cand) === 1) {
    return { kind: 'naked', cell, digit, message: `Only ${digit} fits in this square.` };
  }
  return { kind: 'fill', cell, digit, message: `This square is ${digit}.` };
}

/**
 * The next hint. In order: a wrong entry (cleared, "This 4 is not right."),
 * the selected empty cell, then the easiest single on the board (a hidden
 * single in a box, then in a row or column, then a naked single). When the
 * board has no single left (Medium and Hard need notes techniques), the
 * empty cell with the fewest candidates is filled from the solution.
 * Returns null only on a full, correct board.
 */
export function findHint(
  values: number[],
  givens: number[],
  solution: number[],
  selected: number | null,
): Hint | null {
  const wrong = findWrongEntry(values, givens, solution, selected);
  if (wrong !== null) {
    return { kind: 'wrong', cell: wrong, digit: values[wrong], message: `This ${values[wrong]} is not right.` };
  }
  if (selected !== null && values[selected] === 0) {
    return explain(values, selected, solution[selected]);
  }

  const empties: number[] = [];
  for (let i = 0; i < 81; i++) if (values[i] === 0) empties.push(i);
  if (empties.length === 0) return null;

  for (const kind of ['box', 'row', 'col'] as UnitKind[]) {
    const units = kind === 'box' ? BOXES : kind === 'row' ? ROWS : COLS;
    for (const cells of units) {
      for (let d = 1; d <= 9; d++) {
        const b = 1 << (d - 1);
        if (cells.some((i) => values[i] === d)) continue;
        const spots = cells.filter((i) => candidatesAt(values, i) & b);
        if (spots.length === 1 && solution[spots[0]] === d) {
          return { kind: 'hidden', cell: spots[0], digit: d, unit: kind, message: `${d} can only go here in this ${UNIT_WORD[kind]}.` };
        }
      }
    }
  }
  for (const i of empties) {
    const cand = candidatesAt(values, i);
    if (popcount(cand) === 1 && digitsOf(cand)[0] === solution[i]) {
      return { kind: 'naked', cell: i, digit: solution[i], message: `Only ${solution[i]} fits in this square.` };
    }
  }
  let best = empties[0];
  let bestN = 10;
  for (const i of empties) {
    const n = popcount(candidatesAt(values, i));
    if (n < bestN) {
      best = i;
      bestN = n;
    }
  }
  return { kind: 'fill', cell: best, digit: solution[best], message: `This square is ${solution[best]}.` };
}

/**
 * Fill every cell the singles can reach, for tests: the number of cells it
 * fills does not change under a transform, so it checks that transforms keep
 * the puzzle's difficulty.
 */
export function solveWithSingles(givens: number[]): number[] {
  const values = givens.slice();
  for (;;) {
    let progress = false;
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      const cand = candidatesAt(values, i);
      if (popcount(cand) === 1) {
        values[i] = digitsOf(cand)[0];
        progress = true;
      }
    }
    for (const cells of [...ROWS, ...COLS, ...BOXES]) {
      for (let d = 1; d <= 9; d++) {
        if (cells.some((i) => values[i] === d)) continue;
        const b = 1 << (d - 1);
        const spots = cells.filter((i) => candidatesAt(values, i) & b);
        if (spots.length === 1) {
          values[spots[0]] = d;
          progress = true;
        }
      }
    }
    if (!progress) return values;
  }
}
