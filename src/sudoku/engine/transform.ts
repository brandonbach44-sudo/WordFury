// Puzzle transforms (SUDOKU_PLAN.md 5.4).
//
// Relabelling digits, swapping rows inside a band, swapping bands, the same
// for columns, and transposing all keep a puzzle's solution count and its
// difficulty. They also keep the givens' 180 degree symmetry, because every
// row and column map here satisfies f(8 - r) = 8 - f(r): a swap in the top
// band is mirrored in the bottom band, the middle band can only swap its
// outer rows, and band swaps exchange the top and bottom bands.

export interface Transform {
  /** digits[d - 1] is the new digit for old digit d. A permutation of 1 to 9. */
  digits: number[];
  /** rows[r] is the old row that new row r is taken from. */
  rows: number[];
  /** cols[c] is the old column that new column c is taken from. */
  cols: number[];
  /** Mirror on the main diagonal after the row and column maps. */
  transpose: boolean;
}

export const IDENTITY: Transform = {
  digits: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  rows: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  cols: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  transpose: false,
};

const PERMS3 = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

/** A symmetric line map: top band order, middle swap, band swap. */
function lineMap(topPerm: number[], swapMiddle: boolean, swapBands: boolean): number[] {
  const order = new Array<number>(9);
  for (let i = 0; i < 3; i++) {
    order[i] = topPerm[i];
    order[8 - i] = 8 - topPerm[i];
  }
  order[3] = swapMiddle ? 5 : 3;
  order[4] = 4;
  order[5] = swapMiddle ? 3 : 5;
  if (!swapBands) return order;
  return order.map((_, r) => order[(2 - Math.floor(r / 3)) * 3 + (r % 3)]);
}

/**
 * A random symmetric transform. The draws happen in this fixed order, and the
 * daily depends on it: changing the order changes every future daily.
 *   1. digit relabel: 8 draws (Fisher-Yates from the end)
 *   2. transpose: 1 draw
 *   3. rows: top band order, middle swap, band swap (3 draws)
 *   4. columns: the same (3 draws)
 */
export function randomTransform(random: () => number): Transform {
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 8; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  const transpose = random() < 0.5;
  const rows = lineMap(PERMS3[Math.floor(random() * 6)], random() < 0.5, random() < 0.5);
  const cols = lineMap(PERMS3[Math.floor(random() * 6)], random() < 0.5, random() < 0.5);
  return { digits, rows, cols, transpose };
}

/** Apply a transform to a board (81 numbers, 0 stays 0). */
export function applyTransform(board: number[], t: Transform): number[] {
  const out = new Array<number>(81);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const v = board[t.rows[r] * 9 + t.cols[c]];
      const nv = v ? t.digits[v - 1] : 0;
      out[t.transpose ? c * 9 + r : r * 9 + c] = nv;
    }
  }
  return out;
}
