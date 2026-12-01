// Map game saved state.
//
// Daily progress (plan 6.4 "Resume"): the daily saves each round the moment
// it is locked in, so closing the app mid-game resumes at the next round with
// earlier results kept, and a round can never be replayed. A finished daily
// (5 rounds) is today's result. Quick Play is not saved mid-game: closing the
// app simply ends it.
//
// Stats (plan 7.4): daily and Quick Play kept separately, lifetime is their
// sum. Daily history is one entry per date, for Your Fury and the calendar.
// The update functions are pure so they can be tested; the async functions
// only load and save.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDays, getTodayDateString } from './dates';
import { ROUNDS_PER_GAME } from './scoring';

// The shared ritual and reminder code reads this file at app launch, so it
// must not load the city list then: generator.ts (and cities.json) is only
// required when a finished game's continents are counted.
function continentOf(cityId: number): string | undefined {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { cityById } = require('./generator') as typeof import('./generator');
  return cityById(cityId)?.continent;
}

const DAILY_PROGRESS_KEY = 'mapgame_daily_progress_v1';
const STATS_KEY = 'mapgame_stats_v1';
const DAILY_HISTORY_KEY = 'mapgame_daily_history_v1';
/** The local date this player first opened a build with the map game (Perfect Day grace, see below). */
const FIRST_SEEN_KEY = 'mapgame_first_seen_v1';

/** A score at or above this is a "game over 900". */
export const GREAT_GAME_SCORE = 900;
/** A 100-point round. */
export const PERFECT_POINTS = 100;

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

// ── Stats ─────────────────────────────────────────────────────────────────────

export interface ModeStats {
  gamesPlayed: number;
  totalScore: number;
  bestScore: number;
  /** 100-point rounds. */
  perfectPins: number;
  totalKm: number;
  /** Closest pin ever, km; null before the first game. */
  closestKm: number | null;
  gamesOver900: number;
}

export interface MapGameStats {
  daily: ModeStats & {
    currentStreak: number;
    bestStreak: number;
    /** YYYY-MM-DD of the last finished daily, '' before the first. */
    lastPlayedDate: string;
  };
  quickplay: ModeStats & {
    /** Quick Play games over 800 in a row (for an achievement). */
    over800Run: number;
    bestOver800Run: number;
  };
  /** Continents of every city played, lifetime. */
  continents: string[];
}

function emptyMode(): ModeStats {
  return { gamesPlayed: 0, totalScore: 0, bestScore: 0, perfectPins: 0, totalKm: 0, closestKm: null, gamesOver900: 0 };
}

export function emptyStats(): MapGameStats {
  return {
    daily: { ...emptyMode(), currentStreak: 0, bestStreak: 0, lastPlayedDate: '' },
    quickplay: { ...emptyMode(), over800Run: 0, bestOver800Run: 0 },
    continents: [],
  };
}

export function gameTotal(rounds: RoundResult[]): number {
  return rounds.reduce((s, r) => s + r.score, 0);
}

function addGame<T extends ModeStats>(m: T, rounds: RoundResult[]): T {
  const score = gameTotal(rounds);
  const closest = Math.min(...rounds.map((r) => r.km));
  return {
    ...m,
    gamesPlayed: m.gamesPlayed + 1,
    totalScore: m.totalScore + score,
    bestScore: Math.max(m.bestScore, score),
    perfectPins: m.perfectPins + rounds.filter((r) => r.points >= PERFECT_POINTS).length,
    totalKm: m.totalKm + rounds.reduce((s, r) => s + r.km, 0),
    closestKm: m.closestKm === null ? closest : Math.min(m.closestKm, closest),
    gamesOver900: m.gamesOver900 + (score >= GREAT_GAME_SCORE ? 1 : 0),
  };
}

function previousDate(dateISO: string): string {
  return addDays(dateISO, -1);
}

function addContinents(list: string[], rounds: RoundResult[]): string[] {
  const set = new Set(list);
  for (const r of rounds) {
    const c = continentOf(r.cityId);
    if (c) set.add(c);
  }
  return [...set].sort();
}

/** Stats after a finished daily on `dateISO`. Finishing the same date twice changes nothing. */
export function withDailyGame(stats: MapGameStats, rounds: RoundResult[], dateISO: string): MapGameStats {
  const d = stats.daily;
  if (d.lastPlayedDate === dateISO) return stats;
  const streak = d.lastPlayedDate === previousDate(dateISO) ? d.currentStreak + 1 : 1;
  return {
    ...stats,
    daily: {
      ...addGame(d, rounds),
      currentStreak: streak,
      bestStreak: Math.max(d.bestStreak, streak),
      lastPlayedDate: dateISO,
    },
    continents: addContinents(stats.continents, rounds),
  };
}

/** Stats after a finished Quick Play game. */
export function withQuickPlayGame(stats: MapGameStats, rounds: RoundResult[]): MapGameStats {
  const q = stats.quickplay;
  const run = gameTotal(rounds) > 800 ? q.over800Run + 1 : 0;
  return {
    ...stats,
    quickplay: { ...addGame(q, rounds), over800Run: run, bestOver800Run: Math.max(q.bestOver800Run, run) },
    continents: addContinents(stats.continents, rounds),
  };
}

/** Daily and Quick Play added together. */
export function lifetimeStats(stats: MapGameStats): ModeStats {
  const a = stats.daily;
  const b = stats.quickplay;
  const closest = [a.closestKm, b.closestKm].filter((x): x is number => x !== null);
  return {
    gamesPlayed: a.gamesPlayed + b.gamesPlayed,
    totalScore: a.totalScore + b.totalScore,
    bestScore: Math.max(a.bestScore, b.bestScore),
    perfectPins: a.perfectPins + b.perfectPins,
    totalKm: a.totalKm + b.totalKm,
    closestKm: closest.length ? Math.min(...closest) : null,
    gamesOver900: a.gamesOver900 + b.gamesOver900,
  };
}

export function averageScore(m: ModeStats): number {
  return m.gamesPlayed ? Math.round(m.totalScore / m.gamesPlayed) : 0;
}

/**
 * The streak as of today: a streak whose last daily was before yesterday is
 * broken, even though the stored number has not been reset yet.
 */
export function liveStreak(stats: MapGameStats, today: string = getTodayDateString()): number {
  const last = stats.daily.lastPlayedDate;
  return last === today || last === previousDate(today) ? stats.daily.currentStreak : 0;
}

export async function loadMapGameStats(): Promise<MapGameStats> {
  try {
    const raw = await AsyncStorage.getItem(STATS_KEY);
    if (!raw) return emptyStats();
    const parsed = JSON.parse(raw) as Partial<MapGameStats>;
    const base = emptyStats();
    return {
      daily: { ...base.daily, ...parsed.daily },
      quickplay: { ...base.quickplay, ...parsed.quickplay },
      continents: Array.isArray(parsed.continents) ? parsed.continents : [],
    };
  } catch (e) {
    console.warn('mapgame: could not load stats', e);
    return emptyStats();
  }
}

export async function saveMapGameStats(stats: MapGameStats): Promise<void> {
  try {
    await AsyncStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch (e) {
    console.warn('mapgame: could not save stats', e);
  }
}

// ── Daily history ─────────────────────────────────────────────────────────────

export interface DailyHistoryEntry {
  dateISO: string;
  score: number;
  rounds: { cityId: number; km: number; points: number; score: number }[];
}

export type DailyHistory = Record<string, DailyHistoryEntry>;

export async function loadDailyHistory(): Promise<DailyHistory> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as DailyHistory) : {};
  } catch (e) {
    console.warn('mapgame: could not load daily history', e);
    return {};
  }
}

export function historyEntry(dateISO: string, rounds: RoundResult[]): DailyHistoryEntry {
  return {
    dateISO,
    score: gameTotal(rounds),
    rounds: rounds.map((r) => ({ cityId: r.cityId, km: Math.round(r.km), points: r.points, score: r.score })),
  };
}

async function saveDailyHistoryEntry(entry: DailyHistoryEntry): Promise<void> {
  try {
    const history = await loadDailyHistory();
    history[entry.dateISO] = entry;
    await AsyncStorage.setItem(DAILY_HISTORY_KEY, JSON.stringify(history));
  } catch (e) {
    console.warn('mapgame: could not save daily history', e);
  }
}

// ── Recording a finished game ─────────────────────────────────────────────────

/**
 * Record a finished game: stats, and for the daily its history entry.
 * Returns the stats before and after, for achievements and the results
 * screen. Recording the same daily date twice is a no-op.
 */
export async function recordFinishedGame(
  mode: 'daily' | 'practice',
  rounds: RoundResult[],
  dateISO: string = getTodayDateString(),
): Promise<{ before: MapGameStats; after: MapGameStats }> {
  const before = await loadMapGameStats();
  const after = mode === 'daily' ? withDailyGame(before, rounds, dateISO) : withQuickPlayGame(before, rounds);
  if (after !== before) {
    await saveMapGameStats(after);
    if (mode === 'daily') await saveDailyHistoryEntry(historyEntry(dateISO, rounds));
  }
  return { before, after };
}

/** True when today's daily is finished. */
export async function hasPlayedTodayDaily(today: string = getTodayDateString()): Promise<boolean> {
  const [stats, progress] = await Promise.all([loadMapGameStats(), loadDailyProgress(today)]);
  return stats.daily.lastPlayedDate === today || isDailyFinished(progress);
}

// ── Perfect Day grace period (Brandon, December 1, 2026) ──────────────────────
// Perfect Day becomes all 9 dailies with the map game, but a player's Perfect
// Day only requires it once they have finished one map game daily, or 7 days
// after they first opened a build with the map game, whichever comes first.
// Until then Perfect Day is the 8 word games and the home ritual shows the
// map game as new.

export const PERFECT_DAY_GRACE_DAYS = 7;

/** Pure: whether the map game counts toward this player's Perfect Day today. */
export function mapGameRequiredForPerfectDay(
  firstSeenISO: string | null,
  hasFinishedADaily: boolean,
  today: string,
): boolean {
  if (hasFinishedADaily) return true;
  if (!firstSeenISO) return false;
  return today >= addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS);
}

/** The first date this player opened a build with the map game (saved on first call). */
export async function ensureMapGameFirstSeen(today: string = getTodayDateString()): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(FIRST_SEEN_KEY);
    if (saved) return saved;
    await AsyncStorage.setItem(FIRST_SEEN_KEY, today);
  } catch (e) {
    console.warn('mapgame: could not save first-seen date', e);
  }
  return today;
}

export async function isMapGameRequiredForPerfectDay(today: string = getTodayDateString()): Promise<boolean> {
  const [firstSeen, stats] = await Promise.all([ensureMapGameFirstSeen(today), loadMapGameStats()]);
  return mapGameRequiredForPerfectDay(firstSeen, stats.daily.gamesPlayed > 0, today);
}

/** The saved first-seen date, without setting it (null before it is set). */
export async function loadMapGameFirstSeen(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(FIRST_SEEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Pure: the first date the map game counts toward this player's Perfect Day:
 * the earlier of their first map game daily and 7 days after they first
 * opened a build with it. Null when neither is known yet (never required).
 * Days before it keep the 8-game Perfect Day.
 */
export function mapGameRequiredFrom(firstSeenISO: string | null, firstDailyISO: string | null): string | null {
  const graceEnd = firstSeenISO ? addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS) : null;
  if (graceEnd && firstDailyISO) return graceEnd < firstDailyISO ? graceEnd : firstDailyISO;
  return graceEnd ?? firstDailyISO;
}
