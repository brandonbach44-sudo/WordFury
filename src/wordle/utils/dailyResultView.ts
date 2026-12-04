// src/wordle/utils/dailyResultView.ts
//
// Furdle's menu "View Result" reopens today's finished Daily from its saved
// lock. These keep it from touching the live game: the overlay reads only the
// lock, and closing it goes to the board only when the board in memory IS
// today's finished Daily. After a Quick Play, or after the app reopened onto
// a saved Quick Play, the player stays on the menu and that game is left as it
// was (it used to be relabeled as the Daily, with its keyboard locked).

export type LetterState = 'empty' | 'correct' | 'present' | 'absent';

const STATES: readonly string[] = ['empty', 'correct', 'present', 'absent'];

/** The saved Daily's letter colors, row by row, for the closest-guess line. */
export function lockEvaluationRows(evaluations: unknown): LetterState[][] {
  if (!Array.isArray(evaluations)) return [];
  return evaluations
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) =>
      row.map((cell) => {
        const state = cell && typeof cell === 'object' ? (cell as { state?: unknown }).state : undefined;
        return typeof state === 'string' && STATES.includes(state) ? (state as LetterState) : 'empty';
      }),
    );
}

/** Whether closing View Result should reveal the board: only today's finished Daily. */
export function showBoardAfterViewResult(gameMode: 'daily' | 'practice', status: string): boolean {
  return gameMode === 'daily' && status !== 'playing';
}

export type SavedDailyBoard = { guesses: string[]; rows: LetterState[][]; won: boolean };

/**
 * Today's finished Daily rebuilt from its saved lock, for View Puzzle after
 * View Result from the menu when the board in memory is not that Daily (after
 * an app restart, or a Quick Play since). Read-only: it never becomes the live
 * game. Null when the lock has no saved guesses (finished on an older build).
 */
export function savedDailyBoard(
  lock: { result?: string; guesses?: unknown; evaluations?: unknown } | null | undefined,
): SavedDailyBoard | null {
  if (!lock || !Array.isArray(lock.guesses) || lock.guesses.length === 0) return null;
  const guesses = lock.guesses.filter((g): g is string => typeof g === 'string');
  if (guesses.length !== lock.guesses.length) return null;
  const rows = lockEvaluationRows(lock.evaluations);
  if (rows.length !== guesses.length) return null;
  return { guesses, rows, won: lock.result === 'won' };
}
