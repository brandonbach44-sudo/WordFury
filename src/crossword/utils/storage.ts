// Crossword saved state (CROSSWORD_PLAN.md 7.5 and 10.1).
//
// - Settings, per device.
// - The daily in progress, keyed by date, saved after every action so leaving
//   resumes exactly where it was. It keeps its own puzzle id.
// - Stats. Best and average times are kept per grid size ("5" for the
//   Monday to Saturday 5x5, "7" for the Sunday 7x7), so a time is only ever
//   compared with the same size. Reruns never set a best time. The update
//   functions are pure so they can be tested; the async functions only load
//   and save. Every field has a default so older saves load.
// - Daily history, one entry per date, for the calendar and Your Fury.
// - The Perfect Day grace period for a new game, as Sudoku has.
//
// The shared ritual and reminder code reads this file at app launch, so it
// must not import the puzzle bank (engine/puzzles.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Assists, GameState } from '../engine/game';

const SETTINGS_KEY = 'crossword_settings_v1';
const DAILY_GAME_KEY = 'crossword_daily_game_v1';
const STATS_KEY = 'crossword_stats_v1';
const HISTORY_KEY = 'crossword_daily_history_v1';
const FIRST_SEEN_KEY = 'crossword_first_seen_v1';

// ── Dates ───────────────────────────────────────────────────────────────────

/** Local date as YYYY-MM-DD (not UTC), the key every game uses. */
export function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayDateString(): string {
  return toLocalDateString(new Date());
}

export function addDays(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  return toLocalDateString(new Date(y, m - 1, d + days));
}

/** The local Date for a YYYY-MM-DD string (noon, clear of any DST edge). */
export function dateFromISO(dateISO: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** 0 for Monday to 6 for Sunday. */
export function weekdayIndex(dateISO: string): number {
  return (dateFromISO(dateISO).getDay() + 6) % 7;
}

async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (e) {
    console.warn(`crossword: could not load ${key}`, e);
    return null;
  }
}

async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`crossword: could not save ${key}`, e);
  }
}

// ── Settings (plan 7.3) ─────────────────────────────────────────────────────

export interface CrosswordSettings {
  skipFilled: boolean;
  jumpToNextClue: boolean;
  showTimer: boolean;
}

export const DEFAULT_SETTINGS: CrosswordSettings = {
  skipFilled: true,
  jumpToNextClue: true,
  showTimer: true,
};

export async function loadSettings(): Promise<CrosswordSettings> {
  const saved = (await readJSON<Partial<CrosswordSettings>>(SETTINGS_KEY)) ?? {};
  const out = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof CrosswordSettings)[]) {
    if (typeof saved[k] === 'boolean') out[k] = saved[k];
  }
  return out;
}

export async function saveSettings(s: CrosswordSettings): Promise<void> {
  await writeJSON(SETTINGS_KEY, s);
}

// ── The daily in progress (plan 7.5) ────────────────────────────────────────

export interface FinishedGame {
  solved: boolean;
  /** Clock seconds when it ended. */
  clockSeconds: number;
  /** Clock plus the assist penalty; null for a reveal. */
  finalSeconds: number | null;
  assists: number;
  finishedAt: number;
}

export interface SavedGame {
  v: 1;
  dateISO: string;
  puzzleId: string;
  /** Replayed from 364 days earlier (past the end of the bank): never posted. */
  rerun: boolean;
  state: GameState;
  /** Seconds on the clock. */
  elapsed: number;
  startedAt: number;
  /** Set once the game ends (solved or revealed); a finished daily is locked. */
  finished?: FinishedGame;
}

export async function loadDailyGame(dateISO: string = getTodayDateString()): Promise<SavedGame | null> {
  const g = await readJSON<SavedGame>(DAILY_GAME_KEY);
  if (!g || g.v !== 1 || g.dateISO !== dateISO || typeof g.puzzleId !== 'string' || !g.state) return null;
  return g;
}

export async function saveGame(g: SavedGame): Promise<void> {
  await writeJSON(DAILY_GAME_KEY, g);
}

// ── Stats (plan 10.1) ───────────────────────────────────────────────────────

export interface SizeStats {
  played: number;
  solved: number;
  revealed: number;
  /** Solved with no assists. */
  clean: number;
  /** Best final time, seconds; null before a solve. Reruns never count. */
  bestTime: number | null;
  /** Sum of final times of solved games, for the average. */
  totalTime: number;
  /** Last 30 solve times, oldest first. */
  recent: number[];
}

export interface WeekdayStats {
  solved: number;
  totalTime: number;
}

export interface CrosswordStats {
  daily: {
    currentStreak: number;
    bestStreak: number;
    /** YYYY-MM-DD of the last finished daily, '' before the first. */
    lastPlayedDate: string;
  };
  /** Keyed by grid size: "5", "7". */
  sizes: Record<string, SizeStats>;
  /** Solve times by weekday, Monday first (7 entries). */
  weekdays: WeekdayStats[];
  /** Assists by type, all games. */
  assists: Assists;
  /** Solves in a row with no help, and the longest such run. */
  noHelp: { current: number; best: number };
  lifetime: {
    puzzles: number;
    solved: number;
    wordsFilled: number;
    /** Clock seconds across every finished daily. */
    totalSeconds: number;
  };
}

export function emptySize(): SizeStats {
  return { played: 0, solved: 0, revealed: 0, clean: 0, bestTime: null, totalTime: 0, recent: [] };
}

function emptyAssists(): Assists {
  return { checkWord: 0, checkPuzzle: 0, revealLetter: 0, revealWord: 0 };
}

export function emptyStats(): CrosswordStats {
  return {
    daily: { currentStreak: 0, bestStreak: 0, lastPlayedDate: '' },
    sizes: {},
    weekdays: Array.from({ length: 7 }, () => ({ solved: 0, totalTime: 0 })),
    assists: emptyAssists(),
    noHelp: { current: 0, best: 0 },
    lifetime: { puzzles: 0, solved: 0, wordsFilled: 0, totalSeconds: 0 },
  };
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Fill any field an older or damaged save is missing. */
export function normaliseStats(raw: Partial<CrosswordStats> | null): CrosswordStats {
  const base = emptyStats();
  if (!raw || typeof raw !== 'object') return base;
  const sizes: Record<string, SizeStats> = {};
  for (const [k, v] of Object.entries(raw.sizes ?? {})) {
    if (v && typeof v === 'object') {
      sizes[k] = { ...emptySize(), ...v, recent: Array.isArray(v.recent) ? v.recent.slice(-30) : [] };
    }
  }
  const wd = Array.isArray(raw.weekdays) ? raw.weekdays : [];
  return {
    daily: {
      currentStreak: num(raw.daily?.currentStreak),
      bestStreak: num(raw.daily?.bestStreak),
      lastPlayedDate: typeof raw.daily?.lastPlayedDate === 'string' ? raw.daily.lastPlayedDate : '',
    },
    sizes,
    weekdays: base.weekdays.map((d, i) => ({ solved: num(wd[i]?.solved), totalTime: num(wd[i]?.totalTime) })),
    assists: {
      checkWord: num(raw.assists?.checkWord),
      checkPuzzle: num(raw.assists?.checkPuzzle),
      revealLetter: num(raw.assists?.revealLetter),
      revealWord: num(raw.assists?.revealWord),
    },
    noHelp: { current: num(raw.noHelp?.current), best: num(raw.noHelp?.best) },
    lifetime: {
      puzzles: num(raw.lifetime?.puzzles),
      solved: num(raw.lifetime?.solved),
      wordsFilled: num(raw.lifetime?.wordsFilled),
      totalSeconds: num(raw.lifetime?.totalSeconds),
    },
  };
}

/** One finished daily, as stats and history need it. */
export interface GameResult {
  dateISO: string;
  puzzleId: string;
  /** The grid size key, "5" or "7". */
  size: string;
  rerun: boolean;
  solved: boolean;
  clockSeconds: number;
  /** Null for a reveal. */
  finalSeconds: number | null;
  assists: number;
  assistsByType: Assists;
  /** Words entirely right when it ended. */
  wordsFilled: number;
}

function withSizeGame(s: SizeStats, r: GameResult): SizeStats {
  const out = { ...s, played: s.played + 1 };
  if (!r.solved || r.finalSeconds === null) return { ...out, revealed: s.revealed + 1 };
  const t = r.finalSeconds;
  return {
    ...out,
    solved: s.solved + 1,
    clean: s.clean + (r.assists === 0 ? 1 : 0),
    // A rerun may have been solved before, so it never sets a best time.
    bestTime: r.rerun ? s.bestTime : s.bestTime === null ? t : Math.min(s.bestTime, t),
    totalTime: s.totalTime + t,
    recent: [...s.recent, t].slice(-30),
  };
}

/** Pure: stats after one finished daily. A date already recorded changes nothing. */
export function withGame(stats: CrosswordStats, r: GameResult): CrosswordStats {
  if (stats.daily.lastPlayedDate === r.dateISO) return stats;
  const d = stats.daily;
  // A reveal still finishes the day for the streak, like Sudoku.
  const streak = d.lastPlayedDate === addDays(r.dateISO, -1) ? d.currentStreak + 1 : 1;
  const solvedClean = r.solved && r.finalSeconds !== null && r.assists === 0;
  const run = solvedClean ? stats.noHelp.current + 1 : 0;
  const weekdays = stats.weekdays.map((w, i) =>
    i === weekdayIndex(r.dateISO) && r.solved && r.finalSeconds !== null
      ? { solved: w.solved + 1, totalTime: w.totalTime + r.finalSeconds }
      : w,
  );
  const a = stats.assists;
  const b = r.assistsByType;
  return {
    daily: { currentStreak: streak, bestStreak: Math.max(d.bestStreak, streak), lastPlayedDate: r.dateISO },
    sizes: { ...stats.sizes, [r.size]: withSizeGame(stats.sizes[r.size] ?? emptySize(), r) },
    weekdays,
    assists: {
      checkWord: a.checkWord + b.checkWord,
      checkPuzzle: a.checkPuzzle + b.checkPuzzle,
      revealLetter: a.revealLetter + b.revealLetter,
      revealWord: a.revealWord + b.revealWord,
    },
    noHelp: { current: run, best: Math.max(stats.noHelp.best, run) },
    lifetime: {
      puzzles: stats.lifetime.puzzles + 1,
      solved: stats.lifetime.solved + (r.solved ? 1 : 0),
      wordsFilled: stats.lifetime.wordsFilled + r.wordsFilled,
      totalSeconds: stats.lifetime.totalSeconds + Math.max(0, Math.round(r.clockSeconds)),
    },
  };
}

/** The streak as of today: one whose last daily was before yesterday is broken. */
export function liveStreak(stats: CrosswordStats, today: string = getTodayDateString()): number {
  const last = stats.daily.lastPlayedDate;
  return last === today || last === addDays(today, -1) ? stats.daily.currentStreak : 0;
}

/** All sizes together. Best time is the best of any size (for a quick look only). */
export function totalOfSizes(stats: CrosswordStats): SizeStats {
  return Object.values(stats.sizes).reduce(
    (acc, s) => ({
      played: acc.played + s.played,
      solved: acc.solved + s.solved,
      revealed: acc.revealed + s.revealed,
      clean: acc.clean + s.clean,
      bestTime: s.bestTime === null ? acc.bestTime : acc.bestTime === null ? s.bestTime : Math.min(acc.bestTime, s.bestTime),
      totalTime: acc.totalTime + s.totalTime,
      recent: [],
    }),
    emptySize(),
  );
}

export function sizeStats(stats: CrosswordStats, size: string): SizeStats {
  return stats.sizes[size] ?? emptySize();
}

/** Average solve time in seconds, or null before a solve. */
export function averageTime(s: { solved: number; totalTime: number }): number | null {
  return s.solved > 0 ? Math.round(s.totalTime / s.solved) : null;
}

export async function loadStats(): Promise<CrosswordStats> {
  return normaliseStats(await readJSON<Partial<CrosswordStats>>(STATS_KEY));
}

export async function saveStats(stats: CrosswordStats): Promise<void> {
  await writeJSON(STATS_KEY, stats);
}

// ── Daily history ───────────────────────────────────────────────────────────

export interface DailyHistoryEntry {
  dateISO: string;
  puzzleId: string;
  size: string;
  rerun: boolean;
  solved: boolean;
  /** Final time (clock plus penalty); null for a reveal. */
  seconds: number | null;
  clockSeconds: number;
  assists: number;
}

export type DailyHistory = Record<string, DailyHistoryEntry>;

export async function loadDailyHistory(): Promise<DailyHistory> {
  return (await readJSON<DailyHistory>(HISTORY_KEY)) ?? {};
}

export function historyEntry(r: GameResult): DailyHistoryEntry {
  return {
    dateISO: r.dateISO,
    puzzleId: r.puzzleId,
    size: r.size,
    rerun: r.rerun,
    solved: r.solved,
    seconds: r.finalSeconds,
    clockSeconds: r.clockSeconds,
    assists: r.assists,
  };
}

/** Record a finished daily: stats and its history entry. */
export async function recordFinishedGame(r: GameResult): Promise<{ before: CrosswordStats; after: CrosswordStats }> {
  const before = await loadStats();
  const after = withGame(before, r);
  if (after !== before) {
    await saveStats(after);
    const history = await loadDailyHistory();
    history[r.dateISO] = historyEntry(r);
    await writeJSON(HISTORY_KEY, history);
  }
  return { before, after };
}

/** True when today's daily is finished. */
export async function hasPlayedTodayDaily(today: string = getTodayDateString()): Promise<boolean> {
  const [stats, game] = await Promise.all([loadStats(), loadDailyGame(today)]);
  return stats.daily.lastPlayedDate === today || !!game?.finished;
}

// ── Perfect Day grace period ────────────────────────────────────────────────
// The same rule as Sudoku and the map game: a player's Perfect Day only needs
// the crossword once they have finished one crossword daily, or 7 days after
// they first opened a build with it, whichever comes first.

export const PERFECT_DAY_GRACE_DAYS = 7;

/** Pure: whether the crossword counts toward this player's Perfect Day today. */
export function crosswordRequiredForPerfectDay(
  firstSeenISO: string | null,
  hasFinishedADaily: boolean,
  today: string,
): boolean {
  if (hasFinishedADaily) return true;
  if (!firstSeenISO) return false;
  return today >= addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS);
}

/** The first date this player opened a build with the crossword (saved on first call). */
export async function ensureCrosswordFirstSeen(today: string = getTodayDateString()): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(FIRST_SEEN_KEY);
    if (saved) return saved;
    await AsyncStorage.setItem(FIRST_SEEN_KEY, today);
  } catch (e) {
    console.warn('crossword: could not save first-seen date', e);
  }
  return today;
}

export async function isCrosswordRequiredForPerfectDay(today: string = getTodayDateString()): Promise<boolean> {
  const [firstSeen, stats] = await Promise.all([ensureCrosswordFirstSeen(today), loadStats()]);
  return crosswordRequiredForPerfectDay(firstSeen, stats.daily.lastPlayedDate !== '', today);
}

export async function loadCrosswordFirstSeen(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(FIRST_SEEN_KEY);
  } catch {
    return null;
  }
}

/** Pure: the first date the crossword counts toward this player's Perfect Day, or null. */
export function crosswordRequiredFrom(firstSeenISO: string | null, firstDailyISO: string | null): string | null {
  const graceEnd = firstSeenISO ? addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS) : null;
  if (graceEnd && firstDailyISO) return graceEnd < firstDailyISO ? graceEnd : firstDailyISO;
  return graceEnd ?? firstDailyISO;
}
