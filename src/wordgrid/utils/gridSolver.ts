// src/wordgrid/utils/gridSolver.ts
//
// Finds the length of the longest word hidden in a grid, using the same rules
// as play: the same dictionary (isValidWord, 3 to 8 letters), each step to one
// of the 8 neighbouring tiles, and no tile used twice in a word.
//
// Used only for the Grid Buster bonus. The number is never shown to the player,
// and neither are the words, so the results never give the grid away.
//
// Works from the dictionary side: longest words first, a quick letter-count
// check against the grid, then a path search only for the few words that pass.
// About 35k words, so this stays well inside a frame on device.
import { VALID_WORDS } from '../../shared/words';
import { isValidWord } from './validator';

const A = 'a'.charCodeAt(0);

// Dictionary words that play accepts, grouped by length, built on first use.
let byLength: Map<number, string[]> | null = null;

function wordsByLength(): Map<number, string[]> {
  if (byLength) return byLength;
  byLength = new Map();
  for (const w of VALID_WORDS) {
    if (!isValidWord(w)) continue;
    const list = byLength.get(w.length);
    if (list) list.push(w);
    else byLength.set(w.length, [w]);
  }
  return byLength;
}

function canTrace(grid: string[][], word: string): boolean {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const used: boolean[][] = grid.map((row) => row.map(() => false));

  const dfs = (r: number, c: number, i: number): boolean => {
    if (grid[r][c] !== word[i]) return false;
    if (i === word.length - 1) return true;
    used[r][c] = true;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || used[nr][nc]) continue;
        if (dfs(nr, nc, i + 1)) {
          used[r][c] = false;
          return true;
        }
      }
    }
    used[r][c] = false;
    return false;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (dfs(r, c, 0)) return true;
    }
  }
  return false;
}

/** Length of the longest valid word in the grid, or 0 if there is none. */
export function longestWordLength(grid: string[][]): number {
  const lower = grid.map((row) => row.map((ch) => ch.toLowerCase()));
  const counts = new Array<number>(26).fill(0);
  let tiles = 0;
  for (const row of lower) {
    for (const ch of row) {
      const i = ch.charCodeAt(0) - A;
      if (i >= 0 && i < 26) counts[i]++;
      tiles++;
    }
  }

  const buckets = wordsByLength();
  const lengths = [...buckets.keys()].filter((n) => n <= tiles).sort((a, b) => b - a);
  const need = new Array<number>(26);
  for (const len of lengths) {
    for (const word of buckets.get(len)!) {
      need.fill(0);
      let fits = true;
      for (let k = 0; k < word.length; k++) {
        const i = word.charCodeAt(k) - A;
        if (i < 0 || i >= 26 || ++need[i] > counts[i]) {
          fits = false;
          break;
        }
      }
      if (fits && canTrace(lower, word)) return len;
    }
  }
  return 0;
}
