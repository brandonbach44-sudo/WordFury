// Share text and small display helpers for Sudoku (plan 9).
import { formatClock } from '../../shared/leaderboards/boards';
import type { Level } from '../engine/board';
import { dateFromISO } from './storage';

export const LEVEL_LABELS: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** "Thu Dec 17" from YYYY-MM-DD. */
export function shareDate(dateISO: string): string {
  return dateFromISO(dateISO).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
}

/** "6:12 + 1 hint = 6:42", or just the time with no assists. */
export function timeBreakdown(clockSeconds: number, assists: number, finalSeconds: number): string {
  if (assists === 0) return formatClock(finalSeconds);
  return `${formatClock(clockSeconds)} + ${assists} ${assists === 1 ? 'hint' : 'hints'} = ${formatClock(finalSeconds)}`;
}

/**
 * No spoilers: no word, no grid.
 *   Word Fury Sudoku · Thu Dec 17 · Medium
 *   ⏱ 6:42 · no hints
 */
export function buildShareText(opts: {
  level: Level;
  dateISO?: string;
  solved: boolean;
  clockSeconds: number;
  finalSeconds: number | null;
  assists: number;
}): string {
  const head = ['Word Fury Sudoku', opts.dateISO ? shareDate(opts.dateISO) : 'Quick Play', LEVEL_LABELS[opts.level]].join(' · ');
  if (!opts.solved || opts.finalSeconds === null) return `${head}\nRevealed after ${formatClock(opts.clockSeconds)}`;
  const hints = opts.assists === 0 ? 'no hints' : `${opts.assists} ${opts.assists === 1 ? 'hint' : 'hints'}`;
  return `${head}\n⏱ ${formatClock(opts.finalSeconds)} · ${hints}`;
}

/** "You've placed 1,284 numbers, enough to fill 15 boards." after 10 solves, else null. */
export function placedLine(digitsPlaced: number, solved: number): string | null {
  if (solved < 10 || digitsPlaced <= 0) return null;
  const boards = Math.floor(digitsPlaced / 81);
  const n = digitsPlaced.toLocaleString('en-US');
  return boards >= 1
    ? `You've placed ${n} numbers, enough to fill ${boards} ${boards === 1 ? 'board' : 'boards'}.`
    : `You've placed ${n} numbers.`;
}
