// Crossword grid shape (CROSSWORD_PLAN.md 3 and 6): numbering and word slots
// worked out from a puzzle's solution rows, never stored. The size always
// comes from rows.length; nothing here assumes 5.

export type Direction = 'across' | 'down';

export interface Slot {
  dir: Direction;
  /** The clue number. */
  num: number;
  /** Cell indices in reading order (row * size + col). */
  cells: number[];
  answer: string;
}

export interface Grid {
  size: number;
  /** Solution letter per cell, '' for a black square. */
  solution: string[];
  /** True for a black square. */
  black: boolean[];
  /** Clue number shown in a cell's corner, 0 for none. */
  numbers: number[];
  /** Across slots, then Down slots, each in number order. */
  slots: Slot[];
  /** Per cell, the index into slots of its Across and Down word (-1 for none). */
  acrossOf: number[];
  downOf: number[];
}

export const BLACK = '#';

/** Build the grid from solution rows ('#' is a black square). */
export function buildGrid(rows: readonly string[]): Grid {
  const size = rows.length;
  const n = size * size;
  const solution: string[] = new Array(n).fill('');
  const black: boolean[] = new Array(n).fill(false);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const ch = rows[r][c] ?? BLACK;
      if (ch === BLACK) black[r * size + c] = true;
      else solution[r * size + c] = ch.toUpperCase();
    }
  }
  const open = (r: number, c: number) => r >= 0 && c >= 0 && r < size && c < size && !black[r * size + c];

  const numbers: number[] = new Array(n).fill(0);
  const across: Slot[] = [];
  const down: Slot[] = [];
  let num = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!open(r, c)) continue;
      const startsAcross = !open(r, c - 1) && open(r, c + 1);
      const startsDown = !open(r - 1, c) && open(r + 1, c);
      if (!startsAcross && !startsDown) continue;
      num++;
      numbers[r * size + c] = num;
      if (startsAcross) {
        const cells: number[] = [];
        for (let cc = c; open(r, cc); cc++) cells.push(r * size + cc);
        across.push({ dir: 'across', num, cells, answer: cells.map((i) => solution[i]).join('') });
      }
      if (startsDown) {
        const cells: number[] = [];
        for (let rr = r; open(rr, c); rr++) cells.push(rr * size + c);
        down.push({ dir: 'down', num, cells, answer: cells.map((i) => solution[i]).join('') });
      }
    }
  }
  const slots = [...across, ...down];
  const acrossOf: number[] = new Array(n).fill(-1);
  const downOf: number[] = new Array(n).fill(-1);
  slots.forEach((s, si) => {
    for (const i of s.cells) (s.dir === 'across' ? acrossOf : downOf)[i] = si;
  });
  return { size, solution, black, numbers, slots, acrossOf, downOf };
}

/** The slot index of a cell's word in a direction, or -1. */
export function slotAt(grid: Grid, cell: number, dir: Direction): number {
  return dir === 'across' ? grid.acrossOf[cell] : grid.downOf[cell];
}

/** The first open cell of the first Across word (where play starts). */
export function firstCell(grid: Grid): number {
  const first = grid.slots[0];
  return first ? first.cells[0] : grid.black.findIndex((b) => !b);
}

/** "1 Across" style label. */
export function slotLabel(slot: Slot): string {
  return `${slot.num} ${slot.dir === 'across' ? 'Across' : 'Down'}`;
}
