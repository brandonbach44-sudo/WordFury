// src/wordgrid/utils/scoring.ts

// Rare letters earn a bonus each time they appear in a word.
const RARE_LETTERS = new Set(['Q', 'Z', 'J', 'X']);
export const RARE_LETTER_BONUS = 100;
// A word that uses every tile on the grid.
export const ALL_TILE_BONUS = 1000;

// Grid Buster: once per round, for a word as long as the longest word hidden
// in the grid (see gridSolver). Not per word and not per tie.
export const GRID_BUSTER_BONUS = 500;

export function earnsGridBuster(wordLength: number, longestInGrid: number, alreadyAwarded: boolean): boolean {
  return !alreadyAwarded && longestInGrid > 0 && wordLength === longestInGrid;
}

// Points by word length. Each extra letter is worth more than the last, so
// one long word beats several short ones.
const BASE_POINTS: Record<number, number> = {
  3: 100,
  4: 200,
  5: 400,
  6: 700,
  7: 1100,
  8: 1500,
};
const POINTS_PER_LETTER_PAST_8 = 400;

export function basePoints(length: number): number {
  if (length < 3) return 0;
  if (length > 8) return BASE_POINTS[8] + (length - 8) * POINTS_PER_LETTER_PAST_8;
  return BASE_POINTS[length];
}

function rareLetterBonus(word: string): number {
  let bonus = 0;
  for (const char of word.toUpperCase()) {
    if (RARE_LETTERS.has(char)) bonus += RARE_LETTER_BONUS;
  }
  return bonus;
}

// Main scoring function
export function calculateWordScore(
  word: string,
  options?: {
    isStreak?: boolean;  // 3 words in 8 seconds
    isAllTile?: boolean; // word uses all tiles in grid
  }
): number {
  let score = basePoints(word.length) + rareLetterBonus(word);
  if (options?.isStreak) score += 250;
  if (options?.isAllTile) score += ALL_TILE_BONUS;
  return score;
}
