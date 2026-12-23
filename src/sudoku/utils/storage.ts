// Sudoku saved state (SUDOKU_PLAN.md 7.7, 7.8 and 10.1).
//
// - Settings, per device.
// - In-progress games: the daily (keyed by date) and one Quick Play game per
//   level, saved after every action so leaving resumes exactly where it was.
// - Stats: daily and Quick Play, per level, plus lifetime counters. The
//   update functions are pure so they can be tested; the async functions
//   only load and save. Every field has a default so older saves load.
//   Saves from builds with the hidden word also carry word fields (the
//   game's `spotted`, its puzzle id's `word`, stats' `wordsSeen` and
//   `wordsSpotted`, history's `word` and `spotted`); they are ignored on
//   load and dropped the next time each save is written.
// - Daily history, one entry per date, for the calendar and Your Fury.
// - The Perfect Day grace period for a new game, as the map game has.
//
// The shared ritual and reminder code reads this file at app launch, so it
// must not import the puzzle bank (engine/puzzle.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Level } from '../engine/board';
import type { GameState } from '../engine/game';
import type { PuzzleId } from '../engine/puzzle';

const SETTINGS_KEY = 'sudoku_settings_v1';
const DAILY_GAME_KEY = 'sudoku_daily_game_v1';
const QUICK_GAME_KEY = (level: Level) => `sudoku_quick_${level}_v1`;
const STATS_KEY = 'sudoku_stats_v1';
const HISTORY_KEY = 'sudoku_daily_history_v1';
const FIRST_SEEN_KEY = 'sudoku_first_seen_v1';

const LEVEL_LIST: Level[] = ['easy', 'medium', 'hard'];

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

async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (e) {
    console.warn(`sudoku: could not load ${key}`, e);
    return null;
  }
}

async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`sudoku: could not save ${key}`, e);
  }
}

// ── Settings (plan 7.7) ─────────────────────────────────────────────────────

export interface SudokuSettings {
  highlightMistakes: boolean;
  autoRemoveNotes: boolean;
  highlightSameNumbers: boolean;
  showTimer: boolean;
}

export const DEFAULT_SETTINGS: SudokuSettings = {
  highlightMistakes: false,
  autoRemoveNotes: true,
  highlightSameNumbers: true,
  showTimer: true,
};

export async function loadSettings(): Promise<SudokuSettings> {
  const saved = (await readJSON<Partial<SudokuSettings>>(SETTINGS_KEY)) ?? {};
  const out = { ...DEFAULT_SETTINGS };
  // Only known keys, so an old Letter Mode setting is not saved again.
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof SudokuSettings)[]) {
    if (typeof saved[k] === 'boolean') out[k] = saved[k];
  }
  return out;
}

export async function saveSettings(s: SudokuSettings): Promise<void> {
  await writeJSON(SETTINGS_KEY, s);
}

// ── In-progress games (plan 7.8) ────────────────────────────────────────────

export type SudokuMode = 'daily' | 'quickplay';

export interface SavedGame {
  v: 1;
  mode: SudokuMode;
  /** The daily's date; absent for Quick Play. */
  dateISO?: string;
  id: PuzzleId;
  state: GameState;
  /** Seconds on the clock. */
  elapsed: number;
  startedAt: number;
  /** Set once the game ends (solved or revealed); a finished daily is locked. */
  finished?: FinishedGame;
}

export interface FinishedGame {
  solved: boolean;
  /** Clock seconds when it ended. */
  clockSeconds: number;
  /** Clock plus the assist penalty; null for a reveal. */
  finalSeconds: number | null;
  assists: number;
  finishedAt: number;
}

export async function loadDailyGame(dateISO: string = getTodayDateString()): Promise<SavedGame | null> {
  const g = await readJSON<SavedGame>(DAILY_GAME_KEY);
  if (!g || g.v !== 1 || g.dateISO !== dateISO || !g.state || !Array.isArray(g.state.values)) return null;
  return g;
}

export async function loadQuickGame(level: Level): Promise<SavedGame | null> {
  const g = await readJSON<SavedGame>(QUICK_GAME_KEY(level));
  if (!g || g.v !== 1 || g.finished || !g.state || !Array.isArray(g.state.values)) return null;
  return g;
}

export async function saveGame(g: SavedGame): Promise<void> {
  await writeJSON(g.mode === 'daily' ? DAILY_GAME_KEY : QUICK_GAME_KEY(g.id.level), g);
}

export async function clearQuickGame(level: Level): Promise<void> {
  try {
    await AsyncStorage.removeItem(QUICK_GAME_KEY(level));
  } catch {
    // Nothing to clear.
  }
}

/** Which Quick Play levels have a game in progress. */
export async function loadQuickInProgress(): Promise<Record<Level, boolean>> {
  const games = await Promise.all(LEVEL_LIST.map((l) => loadQuickGame(l)));
  return { easy: !!games[0], medium: !!games[1], hard: !!games[2] };
}

// ── Stats (plan 10.1) ───────────────────────────────────────────────────────

export interface LevelStats {
  played: number;
  solved: number;
  revealed: number;
  /** Solved with no assists. */
  clean: number;
  /** Best final time (clock plus penalty), seconds; null before a solve. */
  bestTime: number | null;
  /** Sum of final times of solved games, for the average. */
  totalTime: number;
  totalAssists: number;
  /** Solved games that used auto candidates. */
  autoCandidateSolves: number;
  /** Last 30 solve times, oldest first. */
  recent: number[];
}

export interface SudokuStats {
  daily: {
    levels: Record<Level, LevelStats>;
    currentStreak: number;
    bestStreak: number;
    /** YYYY-MM-DD of the last finished daily, '' before the first. */
    lastPlayedDate: string;
  };
  quickplay: { levels: Record<Level, LevelStats> };
  lifetime: {
    solved: number;
    digitsPlaced: number;
    notesWritten: number;
    unitsCompleted: number;
  };
}

export function emptyLevel(): LevelStats {
  return {
    played: 0,
    solved: 0,
    revealed: 0,
    clean: 0,
    bestTime: null,
    totalTime: 0,
    totalAssists: 0,
    autoCandidateSolves: 0,
    recent: [],
  };
}

function emptyLevels(): Record<Level, LevelStats> {
  return { easy: emptyLevel(), medium: emptyLevel(), hard: emptyLevel() };
}

export function emptyStats(): SudokuStats {
  return {
    daily: { levels: emptyLevels(), currentStreak: 0, bestStreak: 0, lastPlayedDate: '' },
    quickplay: { levels: emptyLevels() },
    lifetime: { solved: 0, digitsPlaced: 0, notesWritten: 0, unitsCompleted: 0 },
  };
}

/** Fill any field an older save is missing. */
export function normaliseStats(raw: Partial<SudokuStats> | null): SudokuStats {
  const base = emptyStats();
  if (!raw) return base;
  const levels = (src?: Partial<Record<Level, Partial<LevelStats>>>) =>
    Object.fromEntries(LEVEL_LIST.map((l) => [l, { ...emptyLevel(), ...(src?.[l] ?? {}) }])) as Record<Level, LevelStats>;
  return {
    daily: { ...base.daily, ...(raw.daily ?? {}), levels: levels(raw.daily?.levels) },
    quickplay: { levels: levels(raw.quickplay?.levels) },
    lifetime: {
      solved: raw.lifetime?.solved ?? 0,
      digitsPlaced: raw.lifetime?.digitsPlaced ?? 0,
      notesWritten: raw.lifetime?.notesWritten ?? 0,
      unitsCompleted: raw.lifetime?.unitsCompleted ?? 0,
    },
  };
}

/** One finished game, as stats and history need it. */
export interface GameResult {
  mode: SudokuMode;
  level: Level;
  dateISO?: string;
  solved: boolean;
  clockSeconds: number;
  /** Null for a reveal. */
  finalSeconds: number | null;
  assists: number;
  autoCandidates: boolean;
  digitsPlaced: number;
  notesWritten: number;
  unitsCompleted: number;
}

function withLevelGame(s: LevelStats, r: GameResult): LevelStats {
  const out = { ...s, played: s.played + 1, totalAssists: s.totalAssists + r.assists };
  if (!r.solved || r.finalSeconds === null) return { ...out, revealed: s.revealed + 1 };
  return {
    ...out,
    solved: s.solved + 1,
    clean: s.clean + (r.assists === 0 ? 1 : 0),
    bestTime: s.bestTime === null ? r.finalSeconds : Math.min(s.bestTime, r.finalSeconds),
    totalTime: s.totalTime + r.finalSeconds,
    autoCandidateSolves: s.autoCandidateSolves + (r.autoCandidates ? 1 : 0),
    recent: [...s.recent, r.finalSeconds].slice(-30),
  };
}

/** Pure: stats after one finished game. A daily for a date already recorded changes nothing. */
export function withGame(stats: SudokuStats, r: GameResult): SudokuStats {
  if (r.mode === 'daily' && r.dateISO && stats.daily.lastPlayedDate === r.dateISO) return stats;
  const lifetime = {
    ...stats.lifetime,
    solved: stats.lifetime.solved + (r.solved ? 1 : 0),
    digitsPlaced: stats.lifetime.digitsPlaced + r.digitsPlaced,
    notesWritten: stats.lifetime.notesWritten + r.notesWritten,
    unitsCompleted: stats.lifetime.unitsCompleted + r.unitsCompleted,
  };
  if (r.mode === 'quickplay') {
    const levels = { ...stats.quickplay.levels, [r.level]: withLevelGame(stats.quickplay.levels[r.level], r) };
    return { ...stats, quickplay: { levels }, lifetime };
  }
  const d = stats.daily;
  const date = r.dateISO ?? getTodayDateString();
  // A reveal is a finish for the streak, like a Furdle loss (plan 6.3).
  const streak = d.lastPlayedDate === addDays(date, -1) ? d.currentStreak + 1 : 1;
  return {
    ...stats,
    daily: {
      levels: { ...d.levels, [r.level]: withLevelGame(d.levels[r.level], r) },
      currentStreak: streak,
      bestStreak: Math.max(d.bestStreak, streak),
      lastPlayedDate: date,
    },
    lifetime,
  };
}

/** The streak as of today: one whose last daily was before yesterday is broken. */
export function liveStreak(stats: SudokuStats, today: string = getTodayDateString()): number {
  const last = stats.daily.lastPlayedDate;
  return last === today || last === addDays(today, -1) ? stats.daily.currentStreak : 0;
}

/** Sum of the three levels. */
export function totalOf(levels: Record<Level, LevelStats>): LevelStats {
  return LEVEL_LIST.reduce((acc, l) => {
    const s = levels[l];
    return {
      played: acc.played + s.played,
      solved: acc.solved + s.solved,
      revealed: acc.revealed + s.revealed,
      clean: acc.clean + s.clean,
      bestTime: s.bestTime === null ? acc.bestTime : acc.bestTime === null ? s.bestTime : Math.min(acc.bestTime, s.bestTime),
      totalTime: acc.totalTime + s.totalTime,
      totalAssists: acc.totalAssists + s.totalAssists,
      autoCandidateSolves: acc.autoCandidateSolves + s.autoCandidateSolves,
      recent: [],
    };
  }, emptyLevel());
}

/** Average solve time in seconds, or null before a solve. */
export function averageTime(s: LevelStats): number | null {
  return s.solved > 0 ? Math.round(s.totalTime / s.solved) : null;
}

export async function loadStats(): Promise<SudokuStats> {
  return normaliseStats(await readJSON<Partial<SudokuStats>>(STATS_KEY));
}

export async function saveStats(stats: SudokuStats): Promise<void> {
  await writeJSON(STATS_KEY, stats);
}

// ── Daily history ───────────────────────────────────────────────────────────

export interface DailyHistoryEntry {
  dateISO: string;
  level: Level;
  solved: boolean;
  /** Final time (clock plus penalty); null for a reveal. */
  seconds: number | null;
  clockSeconds: number;
  assists: number;
  autoCandidates: boolean;
}

export type DailyHistory = Record<string, DailyHistoryEntry>;

export async function loadDailyHistory(): Promise<DailyHistory> {
  return (await readJSON<DailyHistory>(HISTORY_KEY)) ?? {};
}

export function historyEntry(r: GameResult): DailyHistoryEntry {
  return {
    dateISO: r.dateISO ?? getTodayDateString(),
    level: r.level,
    solved: r.solved,
    seconds: r.finalSeconds,
    clockSeconds: r.clockSeconds,
    assists: r.assists,
    autoCandidates: r.autoCandidates,
  };
}

/** Pure: a history without the word fields older builds saved in each entry. */
export function withoutWordFields(history: DailyHistory): DailyHistory {
  const out: DailyHistory = {};
  for (const [date, e] of Object.entries(history)) {
    if (!e) continue;
    const { word: _word, spotted: _spotted, ...rest } = e as DailyHistoryEntry & { word?: unknown; spotted?: unknown };
    out[date] = rest;
  }
  return out;
}

/** Record a finished game: stats, and for the daily its history entry. */
export async function recordFinishedGame(r: GameResult): Promise<{ before: SudokuStats; after: SudokuStats }> {
  const before = await loadStats();
  const after = withGame(before, r);
  if (after !== before) {
    await saveStats(after);
    if (r.mode === 'daily') {
      const history = withoutWordFields(await loadDailyHistory());
      const entry = historyEntry(r);
      history[entry.dateISO] = entry;
      await writeJSON(HISTORY_KEY, history);
    }
  }
  return { before, after };
}

/** True when today's daily is finished. */
export async function hasPlayedTodayDaily(today: string = getTodayDateString()): Promise<boolean> {
  const [stats, game] = await Promise.all([loadStats(), loadDailyGame(today)]);
  return stats.daily.lastPlayedDate === today || !!game?.finished;
}

// ── Perfect Day grace period ────────────────────────────────────────────────
// The same rule as the map game: a player's Perfect Day only needs Sudoku
// once they have finished one Sudoku daily, or 7 days after they first opened
// a build with it, whichever comes first. Until then home shows it as new.

export const PERFECT_DAY_GRACE_DAYS = 7;

/** Pure: whether Sudoku counts toward this player's Perfect Day today. */
export function sudokuRequiredForPerfectDay(firstSeenISO: string | null, hasFinishedADaily: boolean, today: string): boolean {
  if (hasFinishedADaily) return true;
  if (!firstSeenISO) return false;
  return today >= addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS);
}

/** The first date this player opened a build with Sudoku (saved on first call). */
export async function ensureSudokuFirstSeen(today: string = getTodayDateString()): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(FIRST_SEEN_KEY);
    if (saved) return saved;
    await AsyncStorage.setItem(FIRST_SEEN_KEY, today);
  } catch (e) {
    console.warn('sudoku: could not save first-seen date', e);
  }
  return today;
}

export async function isSudokuRequiredForPerfectDay(today: string = getTodayDateString()): Promise<boolean> {
  const [firstSeen, stats] = await Promise.all([ensureSudokuFirstSeen(today), loadStats()]);
  return sudokuRequiredForPerfectDay(firstSeen, stats.daily.lastPlayedDate !== '', today);
}

export async function loadSudokuFirstSeen(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(FIRST_SEEN_KEY);
  } catch {
    return null;
  }
}

/** Pure: the first date Sudoku counts toward this player's Perfect Day, or null. */
export function sudokuRequiredFrom(firstSeenISO: string | null, firstDailyISO: string | null): string | null {
  const graceEnd = firstSeenISO ? addDays(firstSeenISO, PERFECT_DAY_GRACE_DAYS) : null;
  if (graceEnd && firstDailyISO) return graceEnd < firstDailyISO ? graceEnd : firstDailyISO;
  return graceEnd ?? firstDailyISO;
}
