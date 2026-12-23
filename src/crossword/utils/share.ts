// Share text and small display helpers for the crossword (CROSSWORD_PLAN.md
// 9.4). No spoilers: never a letter or a clue.

import { formatClock } from '../../shared/leaderboards/boards';
import { dateFromISO } from './storage';

/** "Sun, Mar 28" from YYYY-MM-DD. */
export function shareDate(dateISO: string): string {
  return dateFromISO(dateISO).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function assistsText(n: number): string {
  return n === 0 ? 'no help' : `${n} ${n === 1 ? 'assist' : 'assists'}`;
}

/** "1:42 + 2 assists = 2:12", or just the time with no assists. */
export function timeBreakdown(clockSeconds: number, assists: number, finalSeconds: number): string {
  if (assists === 0) return formatClock(finalSeconds);
  return `${formatClock(clockSeconds)} + ${assistsText(assists)} = ${formatClock(finalSeconds)}`;
}

/**
 *   Word Fury Crossword · Sun, Mar 28
 *   Pizza Night            (Sundays only)
 *   ⏱ 1:42 · no help       (or "⏱ 2:12 · 2 assists", or "Revealed")
 */
export function buildShareText(opts: {
  dateISO: string;
  title: string | null;
  solved: boolean;
  finalSeconds: number | null;
  assists: number;
}): string {
  const lines = [`Word Fury Crossword · ${shareDate(opts.dateISO)}`];
  if (opts.title) lines.push(opts.title);
  lines.push(
    opts.solved && opts.finalSeconds !== null
      ? `⏱ ${formatClock(opts.finalSeconds)} · ${assistsText(opts.assists)}`
      : 'Revealed',
  );
  return lines.join('\n');
}

/** The prefilled Report a clue message: the puzzle and the clue. */
export function clueReportMessage(opts: {
  puzzleId: string;
  dateISO: string;
  label: string;
  clue: string;
  answer: string;
}): string {
  return [
    `Crossword clue report`,
    `Puzzle: ${opts.puzzleId} (played ${opts.dateISO})`,
    `${opts.label}: "${opts.clue}" (${opts.answer})`,
    '',
    "What's wrong with it: ",
  ].join('\n');
}
