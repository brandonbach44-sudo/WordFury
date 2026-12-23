// Crossword scoring (CROSSWORD_PLAN.md 8): the score is the finishing time,
// lower is better, and help costs time so it can never make a solve faster.

/** Seconds added per assist (Brandon, December 23, 2026; Sudoku uses 30). */
export const ASSIST_PENALTY_SECONDS = 15;

/** The leaderboard limit (boards.ts MAX_SECONDS). */
export const MAX_TIME_SECONDS = 99999;

/** A solve with at most this many assists is a real attempt for Fury points. */
export const REAL_ATTEMPT_MAX_ASSISTS = 3;

/** The "Under a minute" chip. */
export const FAST_SECONDS = 60;

export function finalSeconds(clockSeconds: number, assists: number): number {
  const t = Math.max(0, Math.round(clockSeconds)) + Math.max(0, assists) * ASSIST_PENALTY_SECONDS;
  return Math.min(MAX_TIME_SECONDS, t);
}
