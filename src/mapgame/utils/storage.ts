// Map game saved state (MAP_GAME_PLAN.md 6.4 "Resume").
//
// The daily saves each round the moment the pin drops, so closing the app
// mid-game resumes at the next round with earlier results kept, and a round
// can never be replayed. A finished daily (5 rounds) is today's result.
// Quick Play is not saved: closing the app simply ends it.
// Stats, streaks and history come in Phase 2.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getTodayDateString } from './generator';
import { ROUNDS_PER_GAME } from './scoring';

const DAILY_PROGRESS_KEY = 'mapgame_daily_progress_v1';

export interface RoundResult {
  cityId: number;
  pin: { lat: number; lng: number };
  km: number;
  /** 0 to 100, before the multiplier. */
  points: number;
  /** Points times the round's multiplier. */
  score: number;
}

export interface DailyProgress {
  dateISO: string;
  /** The day's city ids, so a changed city list can never mix two days. */
  cityIds: number[];
  rounds: RoundResult[];
}

export function isDailyFinished(p: DailyProgress | null): boolean {
  return !!p && p.rounds.length >= ROUNDS_PER_GAME;
}

/** Today's progress, or null if none (or it belongs to another day). */
export async function loadDailyProgress(today: string = getTodayDateString()): Promise<DailyProgress | null> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyProgress;
    if (!parsed || parsed.dateISO !== today || !Array.isArray(parsed.rounds)) return null;
    return parsed;
  } catch (e) {
    console.warn('mapgame: could not load daily progress', e);
    return null;
  }
}

export async function saveDailyProgress(progress: DailyProgress): Promise<void> {
  try {
    await AsyncStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(progress));
  } catch (e) {
    console.warn('mapgame: could not save daily progress', e);
  }
}
