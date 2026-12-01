// Lays out a city name as Word Fury letter tiles (MAP_GAME_PLAN.md 6.4 step 2):
// letters are full tiles, hyphen / apostrophe / period / digits are small
// fixed tiles, spaces are gaps. Long names shrink to fit one line, and break
// at a space onto a second line when one line would make the tiles too small.

export const TILE_MAX = 36;
/** Below this a single line breaks onto two lines (if there is a space). */
export const TILE_MIN_ONE_LINE = 24;
/** Never smaller than this, even for a 30-letter name with no spaces. */
export const TILE_FLOOR = 14;

/** Widths in tile units. */
const LETTER = 1;
const SMALL = 0.5;
const SPACE = 0.45;
const GAP = 0.1; // between neighbouring tiles

export type TileKind = 'letter' | 'small' | 'space';

export interface TileCell {
  char: string;
  kind: TileKind;
}

export interface TileLayout {
  lines: TileCell[][];
  /** Full letter tile size in points. */
  size: number;
}

export function cellKind(ch: string): TileKind {
  if (ch === ' ') return 'space';
  if (/[0-9\-'.]/.test(ch)) return 'small';
  return 'letter';
}

function toCells(text: string): TileCell[] {
  return Array.from(text.toUpperCase()).map((char) => ({ char, kind: cellKind(char) }));
}

/** Width of a line in tile units. */
export function lineUnits(cells: TileCell[]): number {
  let units = 0;
  cells.forEach((c, i) => {
    units += c.kind === 'letter' ? LETTER : c.kind === 'small' ? SMALL : SPACE;
    if (i > 0 && c.kind !== 'space' && cells[i - 1].kind !== 'space') units += GAP;
  });
  return units;
}

function sizeFor(lines: TileCell[][], width: number): number {
  const widest = Math.max(...lines.map(lineUnits));
  return Math.min(TILE_MAX, width / Math.max(1, widest));
}

export function layoutTiles(name: string, width: number): TileLayout {
  const one = [toCells(name)];
  const oneSize = sizeFor(one, width);
  const words = name.split(' ');
  if (oneSize >= TILE_MIN_ONE_LINE || words.length < 2) {
    return { lines: one, size: Math.max(TILE_FLOOR, Math.floor(oneSize)) };
  }
  // Two lines: the break between words that makes the tiles biggest.
  let best: TileLayout | null = null;
  for (let i = 1; i < words.length; i++) {
    const lines = [toCells(words.slice(0, i).join(' ')), toCells(words.slice(i).join(' '))];
    const size = sizeFor(lines, width);
    if (!best || size > best.size) best = { lines, size };
  }
  return { lines: best!.lines, size: Math.max(TILE_FLOOR, Math.floor(best!.size)) };
}

/** Size in points of a cell's tile (spaces are gaps). */
export function cellWidth(cell: TileCell, size: number): number {
  return (cell.kind === 'letter' ? LETTER : cell.kind === 'small' ? SMALL : SPACE) * size;
}

export const TILE_GAP_RATIO = GAP;
