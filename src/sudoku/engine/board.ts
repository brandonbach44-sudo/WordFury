// Sudoku board model (SUDOKU_PLAN.md section 3).
//
// A board is 81 numbers in row-major order, 0 for an empty cell. Candidate
// sets and notes are 9-bit masks: bit d-1 is the digit d.

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];

export const ALL_DIGITS = 0x1ff;

export const rowOf = (i: number) => Math.floor(i / 9);
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);

export const ROWS: number[][] = [];
export const COLS: number[][] = [];
export const BOXES: number[][] = [];
for (let k = 0; k < 9; k++) {
  ROWS.push(Array.from({ length: 9 }, (_, c) => k * 9 + c));
  COLS.push(Array.from({ length: 9 }, (_, r) => r * 9 + k));
  const br = Math.floor(k / 3) * 3;
  const bc = (k % 3) * 3;
  BOXES.push(Array.from({ length: 9 }, (_, n) => (br + Math.floor(n / 3)) * 9 + bc + (n % 3)));
}

export type UnitKind = 'row' | 'col' | 'box';
export interface Unit {
  kind: UnitKind;
  index: number;
  cells: number[];
}
export const UNITS: Unit[] = [
  ...ROWS.map((cells, index) => ({ kind: 'row' as const, index, cells })),
  ...COLS.map((cells, index) => ({ kind: 'col' as const, index, cells })),
  ...BOXES.map((cells, index) => ({ kind: 'box' as const, index, cells })),
];

/** The 20 cells sharing a row, column or box with each cell. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const s = new Set<number>([...ROWS[rowOf(i)], ...COLS[colOf(i)], ...BOXES[boxOf(i)]]);
  s.delete(i);
  return [...s].sort((a, b) => a - b);
});

export const bit = (digit: number) => 1 << (digit - 1);
export const hasDigit = (mask: number, digit: number) => (mask & bit(digit)) !== 0;

export function popcount(mask: number): number {
  let n = 0;
  while (mask) {
    mask &= mask - 1;
    n++;
  }
  return n;
}

export function digitsOf(mask: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (mask & bit(d)) out.push(d);
  return out;
}

/** "53..7...." (81 characters, '.' or '0' for empty) to a board. */
export function parseBoard(s: string): number[] {
  if (s.length !== 81) throw new Error(`board must be 81 characters, got ${s.length}`);
  return Array.from(s, (ch) => (ch === '.' || ch === '0' ? 0 : Number(ch)));
}

export function boardToString(b: number[]): string {
  return b.map((v) => (v ? String(v) : '.')).join('');
}

/** Digits that can still go in cell i, given the values on the board. */
export function candidatesAt(values: number[], i: number): number {
  if (values[i]) return 0;
  let m = ALL_DIGITS;
  for (const p of PEERS[i]) if (values[p]) m &= ~bit(values[p]);
  return m;
}

/** Candidate mask for every cell (0 on filled cells). */
export function allCandidates(values: number[]): number[] {
  return values.map((_, i) => candidatesAt(values, i));
}

/** Cells whose value repeats in a row, column or box. */
export function conflictCells(values: number[]): Set<number> {
  const out = new Set<number>();
  for (const { cells } of UNITS) {
    const seen = new Map<number, number>();
    for (const i of cells) {
      const v = values[i];
      if (!v) continue;
      const j = seen.get(v);
      if (j !== undefined) {
        out.add(i);
        out.add(j);
      } else seen.set(v, i);
    }
  }
  return out;
}

/** True when every unit holds 1 to 9 exactly once. */
export function isValidSolution(values: number[]): boolean {
  if (values.length !== 81) return false;
  for (const { cells } of UNITS) {
    let m = 0;
    for (const i of cells) {
      const v = values[i];
      if (v < 1 || v > 9) return false;
      m |= bit(v);
    }
    if (m !== ALL_DIGITS) return false;
  }
  return true;
}

/** True when the board matches the solution in every cell. */
export function isSolved(values: number[], solution: number[]): boolean {
  for (let i = 0; i < 81; i++) if (values[i] !== solution[i]) return false;
  return true;
}

/**
 * Units (rows, columns, boxes) that are full and correct after `cell` was
 * filled, and were not before. Used for the completion ripple.
 */
export function unitsCompletedBy(values: number[], solution: number[], cell: number): Unit[] {
  return UNITS.filter(
    (u) => u.cells.includes(cell) && u.cells.every((i) => values[i] !== 0 && values[i] === solution[i]),
  );
}

/** How many of each digit 1 to 9 are on the board (index 0 unused). */
export function digitCounts(values: number[]): number[] {
  const counts = new Array(10).fill(0);
  for (const v of values) if (v) counts[v]++;
  return counts;
}

/**
 * Number of solutions, stopping at `limit`. Bitmask backtracking, most
 * constrained cell first. Used by tests and as a guard, not during play.
 */
export function countSolutions(board: number[], limit = 2): number {
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  const empties: number[] = [];
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (!v) {
      empties.push(i);
      continue;
    }
    const b = bit(v);
    const r = rowOf(i);
    const c = colOf(i);
    const x = boxOf(i);
    if (rows[r] & b || cols[c] & b || boxes[x] & b) return 0;
    rows[r] |= b;
    cols[c] |= b;
    boxes[x] |= b;
  }
  let count = 0;
  const rec = (left: number[]): boolean => {
    if (left.length === 0) {
      count++;
      return count >= limit;
    }
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let k = 0; k < left.length; k++) {
      const i = left[k];
      const m = ALL_DIGITS & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]);
      const n = popcount(m);
      if (n < bestN) {
        best = k;
        bestMask = m;
        bestN = n;
        if (n <= 1) break;
      }
    }
    if (bestN === 0) return false;
    const i = left[best];
    const rest = left.slice(0, best).concat(left.slice(best + 1));
    const r = rowOf(i);
    const c = colOf(i);
    const x = boxOf(i);
    let m = bestMask;
    while (m) {
      const b = m & -m;
      m ^= b;
      rows[r] |= b;
      cols[c] |= b;
      boxes[x] |= b;
      if (rec(rest)) return true;
      rows[r] ^= b;
      cols[c] ^= b;
      boxes[x] ^= b;
    }
    return false;
  };
  rec(empties);
  return count;
}
