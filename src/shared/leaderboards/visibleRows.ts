// src/shared/leaderboards/visibleRows.ts
//
// What a leaderboard lists: the top few rows, then your own row below them
// if you are not already among them, and nothing in between. The per-game
// daily boards show the top 3 (the podium); the weekly Your Fury board shows
// the top 5.

import type { BoardRow } from './entries';

export const DAILY_BOARD_TOP = 3;
export const WEEKLY_BOARD_TOP = 5;

export function topThenYou(
  rows: readonly BoardRow[],
  local: BoardRow | null,
  top: number,
): { top: BoardRow[]; you: BoardRow | null } {
  const shown = rows.slice(0, top);
  const youShown = !!local && shown.some((r) => r.playerId === local.playerId);
  return { top: shown, you: local && !youShown ? local : null };
}
