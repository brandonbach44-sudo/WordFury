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
