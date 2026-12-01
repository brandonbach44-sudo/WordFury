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
// required when a finished game's continents and countries are counted.
function placeOf(cityId: number): { continent?: string; cc?: string } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { cityById } = require('./generator') as typeof import('./generator');
  const c = cityById(cityId);
  return { continent: c?.continent, cc: c?.cc };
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
  /** Rounds pinned inside (or within 3 px of) the right country (plan 4.9, 11.3). */
  rightCountryPins: number;
  /** Farthest miss ever, km (0 before the first game). */
  longestMissKm: number;
  /** Games per score band (SCORE_BUCKETS): under 300, 300s ... 800s, 900 and up. */
  scoreBuckets: number[];
}

/** The 8 score bands of the distribution (plan 11.3). */
export const SCORE_BUCKETS: readonly string[] = ['<300', '300s', '400s', '500s', '600s', '700s', '800s', '900+'];

/** Which SCORE_BUCKETS band a game score falls in. */
export function scoreBucket(score: number): number {
  if (score < 300) return 0;
  return Math.min(SCORE_BUCKETS.length - 1, Math.floor(score / 100) - 2);
}

function emptyBuckets(): number[] {
  return SCORE_BUCKETS.map(() => 0);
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
  /** Country codes of every city played, lifetime. */
  countries: string[];
}

function emptyMode(): ModeStats {
  return {
    gamesPlayed: 0,
    totalScore: 0,
    bestScore: 0,
    perfectPins: 0,
    totalKm: 0,
    closestKm: null,
    gamesOver900: 0,
    rightCountryPins: 0,
    longestMissKm: 0,
    scoreBuckets: emptyBuckets(),
  };
}

export function emptyStats(): MapGameStats {
  return {
    daily: { ...emptyMode(), currentStreak: 0, bestStreak: 0, lastPlayedDate: '' },
    quickplay: { ...emptyMode(), over800Run: 0, bestOver800Run: 0 },
    continents: [],
    countries: [],
  };
}

export function gameTotal(rounds: RoundResult[]): number {
  return rounds.reduce((s, r) => s + r.score, 0);
}

/**
 * `rightCountry[i]` is whether round i's pin landed in its city's country
 * (worked out when the game finishes; missing means no).
 */
function addGame<T extends ModeStats>(m: T, rounds: RoundResult[], rightCountry: boolean[]): T {
  const score = gameTotal(rounds);
  const closest = Math.min(...rounds.map((r) => r.km));
  const buckets = m.scoreBuckets.length === SCORE_BUCKETS.length ? [...m.scoreBuckets] : emptyBuckets();
  buckets[scoreBucket(score)] += 1;
  return {
    ...m,
    gamesPlayed: m.gamesPlayed + 1,
    totalScore: m.totalScore + score,
    bestScore: Math.max(m.bestScore, score),
    perfectPins: m.perfectPins + rounds.filter((r) => r.points >= PERFECT_POINTS).length,
    totalKm: m.totalKm + rounds.reduce((s, r) => s + r.km, 0),
    closestKm: m.closestKm === null ? closest : Math.min(m.closestKm, closest),
    gamesOver900: m.gamesOver900 + (score >= GREAT_GAME_SCORE ? 1 : 0),
    rightCountryPins: m.rightCountryPins + rounds.filter((_, i) => !!rightCountry[i]).length,
    longestMissKm: Math.max(m.longestMissKm, ...rounds.map((r) => r.km)),
    scoreBuckets: buckets,
  };
}

function previousDate(dateISO: string): string {
  return addDays(dateISO, -1);
}

/** Continents and countries, lifetime, with this game's cities added. */
function addPlaces(stats: MapGameStats, rounds: RoundResult[]): { continents: string[]; countries: string[] } {
  const continents = new Set(stats.continents);
  const countries = new Set(stats.countries);
  for (const r of rounds) {
    const { continent, cc } = placeOf(r.cityId);
    if (continent) continents.add(continent);
    if (cc) countries.add(cc);
  }
  return { continents: [...continents].sort(), countries: [...countries].sort() };
}

/** Stats after a finished daily on `dateISO`. Finishing the same date twice changes nothing. */
export function withDailyGame(
  stats: MapGameStats,
  rounds: RoundResult[],
  dateISO: string,
  rightCountry: boolean[] = [],
): MapGameStats {
  const d = stats.daily;
  if (d.lastPlayedDate === dateISO) return stats;
  const streak = d.lastPlayedDate === previousDate(dateISO) ? d.currentStreak + 1 : 1;
  return {
    ...stats,
    daily: {
      ...addGame(d, rounds, rightCountry),
      currentStreak: streak,
      bestStreak: Math.max(d.bestStreak, streak),
      lastPlayedDate: dateISO,
    },
    ...addPlaces(stats, rounds),
  };
}

/** Stats after a finished Quick Play game. */
export function withQuickPlayGame(
  stats: MapGameStats,
  rounds: RoundResult[],
  rightCountry: boolean[] = [],
): MapGameStats {
  const q = stats.quickplay;
  // "Hot Streak" counts games of 800 or more (plan 11.2).
  const run = gameTotal(rounds) >= 800 ? q.over800Run + 1 : 0;
  return {
    ...stats,
    quickplay: {
      ...addGame(q, rounds, rightCountry),
      over800Run: run,
      bestOver800Run: Math.max(q.bestOver800Run, run),
    },
    ...addPlaces(stats, rounds),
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
    rightCountryPins: a.rightCountryPins + b.rightCountryPins,
    longestMissKm: Math.max(a.longestMissKm, b.longestMissKm),
    scoreBuckets: SCORE_BUCKETS.map((_, i) => (a.scoreBuckets[i] ?? 0) + (b.scoreBuckets[i] ?? 0)),
  };
}

/** Average miss per pin in km (5 pins a game); 0 before the first game. */
export function averageMissKm(m: ModeStats): number {
  const pins = m.gamesPlayed * ROUNDS_PER_GAME;
  return pins ? Math.round(m.totalKm / pins) : 0;
}

/** Share of pins inside the right country, 0 to 100; 0 before the first game. */
export function rightCountryPercent(m: ModeStats): number {
  const pins = m.gamesPlayed * ROUNDS_PER_GAME;
  return pins ? Math.round((100 * m.rightCountryPins) / pins) : 0;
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

/**
 * The daily score distribution rebuilt from the daily history, for stats
 * saved before the distribution existed (plan 11.3). Pure.
 */
export function withDailyBucketsFromHistory(stats: MapGameStats, history: DailyHistory): MapGameStats {
  const buckets = emptyBuckets();
  for (const e of Object.values(history)) if (typeof e?.score === 'number') buckets[scoreBucket(e.score)] += 1;
  return { ...stats, daily: { ...stats.daily, scoreBuckets: buckets } };
}

/** Saved stats with defaults for anything added since they were saved. */
function withDefaults(parsed: Partial<MapGameStats>): MapGameStats {
  const base = emptyStats();
  const mode = <T extends ModeStats>(b: T, p: Partial<T> | undefined): T => {
    const m = { ...b, ...p } as T;
    if (!Array.isArray(m.scoreBuckets) || m.scoreBuckets.length !== SCORE_BUCKETS.length) m.scoreBuckets = emptyBuckets();
    return m;
  };
  return {
    daily: mode(base.daily, parsed.daily),
    quickplay: mode(base.quickplay, parsed.quickplay),
    continents: Array.isArray(parsed.continents) ? parsed.continents : [],
    countries: Array.isArray(parsed.countries) ? parsed.countries : [],
  };
}

export async function loadMapGameStats(): Promise<MapGameStats> {
  try {
    const raw = await AsyncStorage.getItem(STATS_KEY);
    if (!raw) return emptyStats();
    const stats = withDefaults(JSON.parse(raw) as Partial<MapGameStats>);
    // Saved before the distribution existed: rebuild the daily one from history.
    const counted = stats.daily.scoreBuckets.reduce((a, b) => a + b, 0);
    if (counted < stats.daily.gamesPlayed) return withDailyBucketsFromHistory(stats, await loadDailyHistory());
    return stats;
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
  rightCountry: boolean[] = [],
): Promise<{ before: MapGameStats; after: MapGameStats }> {
  const before = await loadMapGameStats();
  const after =
    mode === 'daily'
      ? withDailyGame(before, rounds, dateISO, rightCountry)
      : withQuickPlayGame(before, rounds, rightCountry);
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
