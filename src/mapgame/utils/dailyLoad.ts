// src/mapgame/utils/dailyLoad.ts
//
// What the daily screen opens to (the menu's Play or View Results). Once
// today's daily is finished it must show the saved result and never a
// playable daily, even if today's city list no longer matches the one the
// game was played on (an app update mid-day, say), and even if the saved
// rounds are gone while the stats or history still record today.

import type { City } from './generator';
import { ROUNDS_PER_GAME } from './scoring';
import type { DailyHistoryEntry, DailyProgress, RoundResult } from './storage';

export type DailyLoad =
  /** A game: fresh, resumed, or finished (which opens on the game-over page). */
  | { kind: 'game'; cities: City[]; rounds: RoundResult[] }
  /** Finished today, but the rounds can't be shown: a done card with the score if known. */
  | { kind: 'done'; score: number | null };

export function resolveDailyLoad(params: {
  dateISO: string;
  todaysCities: City[];
  /** Today's saved progress (already filtered to today's date), or null. */
  progress: DailyProgress | null;
  /** The stats' last finished daily date. */
  statsLastPlayedDate: string;
  /** Today's history entry, if recorded. */
  historyToday: DailyHistoryEntry | null;
  cityById: (id: number) => City | undefined;
}): DailyLoad {
  const { dateISO, todaysCities, progress, statsLastPlayedDate, historyToday, cityById } = params;
  const sameCities =
    !!progress && progress.cityIds.join(',') === todaysCities.map((c) => c.id).join(',');

  // Today's cities, played or in progress: as before.
  if (progress && sameCities) return { kind: 'game', cities: todaysCities, rounds: progress.rounds };

  // A finished game on a different city list: show it on its own cities.
  if (progress && progress.rounds.length >= ROUNDS_PER_GAME) {
    const cities = progress.cityIds.map((id) => cityById(id));
    if (cities.length >= ROUNDS_PER_GAME && cities.every((c): c is City => !!c)) {
      return { kind: 'game', cities, rounds: progress.rounds };
    }
  }

  // Recorded as finished today, but the rounds can't be shown.
  if (statsLastPlayedDate === dateISO || historyToday) {
    return { kind: 'done', score: historyToday ? historyToday.score : null };
  }

  // Not finished today: today's daily, fresh (an unfinished game on another
  // city list is dropped, as before).
  return { kind: 'game', cities: todaysCities, rounds: [] };
}
