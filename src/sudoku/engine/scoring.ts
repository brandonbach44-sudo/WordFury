// Sudoku scoring (SUDOKU_PLAN.md 8.1): the score is the finishing time, lower
// is better, and help costs time so it can never be used to go faster.

import type { Level } from './board';

/** Seconds added per assist (hint, check, or a mistake flagged on a daily). */
export const ASSIST_PENALTY_SECONDS = 30;

/** The leaderboard limit (boards.ts MAX_SECONDS). */
export const MAX_TIME_SECONDS = 99999;

/**
 * A solved daily with at most this many assists is a real attempt for Fury
 * points; a reveal, or more assists, is a throwaway (plan 8.2, proposed 3).
 */
export const REAL_ATTEMPT_MAX_ASSISTS = 3;

/** Par time per level, for the "under par" chip (plan 9; tune after testing). */
export const PAR_SECONDS: Record<Level, number> = {
  easy: 5 * 60,
  medium: 10 * 60,
  hard: 20 * 60,
};

export function finalSeconds(clockSeconds: number, assists: number): number {
  const t = Math.max(0, Math.round(clockSeconds)) + Math.max(0, assists) * ASSIST_PENALTY_SECONDS;
  return Math.min(MAX_TIME_SECONDS, t);
}
