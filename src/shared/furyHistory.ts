// src/shared/furyHistory.ts
//
// The cross-game history behind the "Your Fury" screen.
//
// ── Derived, never stored ───────────────────────────────────────────────────
// Nothing here is persisted. All ten games already keep their own daily
// history, so "how many of the nine did I clear on August 12" is a question
// their existing records can already answer — it just needed asking. This is
// the same rule dailyRitual.ts follows for "played today", extended backwards
// over time, and it means this screen cannot desync from the games it reports
// on and cannot corrupt a streak it only reads.
//
// ── The one file that knows every game's shape ──────────────────────────────
// Mirrors the GAME_STATE pattern in dailyReminders.ts: one adapter per game,
// and this is the only module that has to know every storage shape at once.
// Every game keeps knowing only its own.
//
// ── Perfect Day per date ────────────────────────────────────────────────────
// A game added after launch (the map game, then Sudoku and Crossword) only counts toward a
// player's Perfect Day from the date it became required for them (its first
// daily, or 7 days after they first saw it). Days before that keep the
// smaller Perfect Day, so adding a game never takes a Perfect Day away from
// history. isPerfectHistoryDay is the one check for that.

import { ALL_GAME_IDS, GAME_LABELS, type GameId } from './dailyReminders';

import { loadWordsmithDailyHistory } from '../wordbuilder/utils/storage';
import { loadWordleDailyHistory } from '../wordle/storage/wordleStorage';
import { loadHangmanDailyHistory } from '../hangman/utils/dailyChallenge';
import { loadWordGridDailyHistory } from '../wordgrid/utils/dailyChallenge';
import { loadWSDailyHistory } from '../wordsearch/utils/wsStorage';
import { loadLadderDailyHistory } from '../wordladder/utils/ladderStorage';
import { loadDailyHistory as loadHexHiveDailyHistory } from '../hexhive/utils/storage';
import { loadAnagramsDailyHistory } from '../anagrams/utils/anagramsStorage';
import {
  loadDailyHistory as loadMapGameDailyHistory,
  loadMapGameFirstSeen,
  mapGameRequiredFrom,
} from '../mapgame/utils/storage';
import {
  loadDailyHistory as loadSudokuDailyHistory,
  loadSudokuFirstSeen,
  sudokuRequiredFrom,
} from '../sudoku/utils/storage';
import {
  crosswordRequiredFrom,
  loadCrosswordFirstSeen,
  loadDailyHistory as loadCrosswordDailyHistory,
} from '../crossword/utils/storage';
import { formatClock } from './leaderboards/boards';

/** How one game's day reads on the cross-game screen. */
export interface FuryDayGameEntry {
  /**
   * Not every game has a win/lose state — Wordsmith and Word Grid are score
   * races — so 'played' is a first-class outcome, not a fallback.
   */
  result: 'won' | 'lost' | 'played';
  /** That game's own phrasing, e.g. "3/6 guesses" or "1,240 pts · 12 words". */
  detail: string;
}

export interface FuryDay {
  dateISO: string;
  /** How many of the eight were cleared. 0 is never rendered as a failure. */
  count: number;
  /** Only games with a record for this day appear. */
  games: Partial<Record<GameId, FuryDayGameEntry>>;
}

export type FuryHistory = Record<string, FuryDay>;

/**
 * The first date each game has any record for — i.e. when it started keeping a
 * history at all.
 *
 * This exists because the calendar cannot otherwise tell "you didn't play" from
 * "nothing was recording yet", and it showed both as an empty row. Hex Hive has
 * kept a history since early July; the other seven only started in mid-August.
 * So a day in early August honestly shows one game out of eight — and reads,
 * to the person who actually played six of them, as the screen being broken.
 *
 * A game absent from this map has no history at all.
 */
export type FuryFirstRecorded = Partial<Record<GameId, string>>;

/**
 * A normalised view of one game's whole history: dateISO -> entry.
 *
 * Seven of the eight games already store exactly { dateISO, result, detail },
 * so their adapters are a pass-through. Hex Hive is the exception and gets
 * converted below.
 */
type NormalisedHistory = Record<string, FuryDayGameEntry>;

function passthrough(
  raw: Record<string, { result?: string; detail?: string } | undefined>,
): NormalisedHistory {
  const out: NormalisedHistory = {};
  for (const [dateISO, entry] of Object.entries(raw)) {
    if (!entry) continue;
    const result =
      entry.result === 'won' || entry.result === 'lost' ? entry.result : 'played';
    out[dateISO] = { result, detail: entry.detail ?? '' };
  }
  return out;
}

/**
 * One loader per game. Each returns that game's history already normalised, so
 * the merge below is shape-agnostic.
 */
const HISTORY_LOADERS: Record<GameId, () => Promise<NormalisedHistory>> = {
  wordsmith: async () => passthrough(await loadWordsmithDailyHistory()),
  furdle: async () => passthrough(await loadWordleDailyHistory()),
  hangman: async () => passthrough(await loadHangmanDailyHistory()),
  wordgrid: async () => passthrough(await loadWordGridDailyHistory()),
  wordsearch: async () => passthrough(await loadWSDailyHistory()),
  wordladder: async () => passthrough(await loadLadderDailyHistory()),

  // Hex Hive is the one outlier. It stores a structured record — score,
  // wordsFound/totalWords, rankName, fullyCleared — with no result or detail
  // field at all, so both are synthesised here for display.
  //
  // Normalising its stored shape to match the other seven would mean a
  // migration on a shipped storage key to gain nothing but tidiness, which is
  // a bad trade for a read-only screen. The adaptation stays at the read edge.
  hexhive: async () => {
    const raw = await loadHexHiveDailyHistory();
    const out: NormalisedHistory = {};
    for (const [dateISO, entry] of Object.entries(raw)) {
      if (!entry) continue;
      const words =
        typeof entry.wordsFound === 'number' && typeof entry.totalWords === 'number'
          ? `${entry.wordsFound}/${entry.totalWords} words`
          : '';
      const rank = entry.rankName ? String(entry.rankName) : '';
      out[dateISO] = {
        result: entry.fullyCleared ? 'won' : 'played',
        detail: [rank, words].filter(Boolean).join(' · '),
      };
    }
    return out;
  },

  anagrams: async () => passthrough(await loadAnagramsDailyHistory()),

  // The map game stores { dateISO, score, rounds }; a finished daily always
  // counts as played, with its score out of 1,000 as the detail.
  mapgame: async () => {
    const raw = await loadMapGameDailyHistory();
    const out: NormalisedHistory = {};
    for (const [dateISO, entry] of Object.entries(raw)) {
      if (!entry || typeof entry.score !== 'number') continue;
      out[dateISO] = { result: 'played', detail: `${Math.round(entry.score).toLocaleString('en-US')} / 1,000` };
    }
    return out;
  },

  // Sudoku: a solve is a win with its final time, a reveal is a loss (like a
  // Furdle loss, it still finishes the day).
  sudoku: async () => {
    const raw = await loadSudokuDailyHistory();
    const out: NormalisedHistory = {};
    for (const [dateISO, entry] of Object.entries(raw)) {
      if (!entry) continue;
      out[dateISO] =
        entry.solved && typeof entry.seconds === 'number'
          ? { result: 'won', detail: formatClock(entry.seconds) + (entry.assists ? ` · ${entry.assists} ${entry.assists === 1 ? 'hint' : 'hints'}` : '') }
          : { result: 'lost', detail: 'Revealed' };
    }
    return out;
  },

  // Crossword: like Sudoku, a solve is a win with its final time and a
  // reveal is a loss that still finishes the day.
  crossword: async () => {
    const raw = await loadCrosswordDailyHistory();
    const out: NormalisedHistory = {};
    for (const [dateISO, entry] of Object.entries(raw)) {
      if (!entry) continue;
      out[dateISO] =
        entry.solved && typeof entry.seconds === 'number'
          ? {
              result: 'won',
              detail:
                formatClock(entry.seconds) +
                (entry.assists ? ` · ${entry.assists} ${entry.assists === 1 ? 'assist' : 'assists'}` : ''),
            }
          : { result: 'lost', detail: 'Revealed' };
    }
    return out;
  },
};

/**
 * Games added after launch, and per game the first date it counts toward
 * this player's Perfect Day (null: not yet). Every other game always counts.
 */
export const LATE_GAMES: readonly GameId[] = ['mapgame', 'sudoku', 'crossword'];
export type RequiredFrom = Partial<Record<GameId, string | null>>;

function countsOn(id: GameId, dateISO: string, requiredFrom: RequiredFrom): boolean {
  if (!LATE_GAMES.includes(id)) return true;
  const from = requiredFrom[id];
  return from != null && dateISO >= from;
}

/**
 * Merge all eight histories into one date-keyed map.
 *
 * A single game's storage failing degrades that game's rows to absent rather
 * than blanking the whole screen — the same defensive shape
 * loadDailyCompletionMap already uses. An empty day is indistinguishable from
 * a day before that game's history store existed, which is exactly why the UI
 * renders a zero-count day as neutral and never as a miss.
 */
export interface FuryHistoryResult {
  history: FuryHistory;
  firstRecorded: FuryFirstRecorded;
  /** Per game added after launch, the first date it counts toward this player's Perfect Day. */
  requiredFrom: RequiredFrom;
}

export async function loadFuryHistory(): Promise<FuryHistoryResult> {
  const perGame = await Promise.all(
    ALL_GAME_IDS.map(async (id) => {
      try {
        return [id, await HISTORY_LOADERS[id]()] as const;
      } catch (e) {
        console.warn(`loadFuryHistory: ${id} history unavailable`, e);
        return [id, {} as NormalisedHistory] as const;
      }
    }),
  );

  const merged: FuryHistory = {};
  const firstRecorded: FuryFirstRecorded = {};
  for (const [id, history] of perGame) {
    for (const [dateISO, entry] of Object.entries(history)) {
      // Guard the key itself: a corrupt store shouldn't put junk dates on a
      // calendar. Anything that isn't YYYY-MM-DD is dropped.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) continue;
      const day = merged[dateISO] ?? { dateISO, count: 0, games: {} };
      day.games[id] = entry;
      day.count += 1;
      merged[dateISO] = day;
      // ISO dates sort lexicographically, so plain string comparison is enough.
      const seen = firstRecorded[id];
      if (!seen || dateISO < seen) firstRecorded[id] = dateISO;
    }
  }
  // A failed read falls back to the game's first daily alone.
  const [mapSeen, sudokuSeen, crosswordSeen] = await Promise.all([
    loadMapGameFirstSeen().catch(() => null),
    loadSudokuFirstSeen().catch(() => null),
    loadCrosswordFirstSeen().catch(() => null),
  ]);
  return {
    history: merged,
    firstRecorded,
    requiredFrom: {
      mapgame: mapGameRequiredFrom(mapSeen, firstRecorded.mapgame ?? null),
      sudoku: sudokuRequiredFrom(sudokuSeen, firstRecorded.sudoku ?? null),
      crossword: crosswordRequiredFrom(crosswordSeen, firstRecorded.crossword ?? null),
    },
  };
}

/** How many dailies a Perfect Day needed on a date (8 before the map game counted, then 9, 10 and 11). */
export function perfectDayCountFor(dateISO: string, requiredFrom: RequiredFrom): number {
  return ALL_GAME_IDS.filter((id) => countsOn(id, dateISO, requiredFrom)).length;
}

/**
 * Was this a Perfect Day: every daily it needed cleared (see perfectDayCountFor).
 * A new game's daily on a day it was still optional is a bonus, not a requirement.
 */
export function isPerfectHistoryDay(day: FuryDay, requiredFrom: RequiredFrom): boolean {
  return neededClearedOn(day, requiredFrom) === perfectDayCountFor(day.dateISO, requiredFrom);
}

/** How many of the dailies a Perfect Day needed that date were cleared (an optional game is not counted). */
export function neededClearedOn(day: FuryDay, requiredFrom: RequiredFrom): number {
  return ALL_GAME_IDS.filter((id) => countsOn(id, day.dateISO, requiredFrom) && !!day.games[id]).length;
}

/**
 * Was this game keeping a history on this date?
 *
 * False means the blank row is a gap in our records, not a day the player
 * skipped, and the UI must say so — labelling it the same as a miss is what
 * made the screen look wrong to someone who knew they'd played.
 */
export function wasRecording(
  firstRecorded: FuryFirstRecorded,
  gameId: GameId,
  dateISO: string
): boolean {
  const first = firstRecorded[gameId];
  return !!first && dateISO >= first;
}

export interface FuryTotals {
  /** Days with at least one daily completed. A floor, not a lifetime total. */
  daysPlayed: number;
  /** Every daily ever completed, across all the games. */
  dailiesDone: number;
  /** Perfect Days (every needed daily cleared), as visible in the history. */
  perfectDaysInHistory: number;
}

/**
 * Lifetime totals straight off the merged map.
 *
 * These are floors rather than true lifetime figures, because history only goes
 * back to whenever each game's history store shipped. The UI labels them
 * plainly so they can never contradict what the calendar shows.
 *
 * perfectDaysInHistory is deliberately separate from RitualState.perfectDays:
 * the stored counter is authoritative (it has counted every Perfect Day since
 * the ritual shipped), while this one is only what the histories can prove.
 * Showing the stored number and deriving this one keeps both honest instead of
 * quietly picking whichever is larger.
 */
export function summariseFuryHistory(history: FuryHistory, requiredFrom: RequiredFrom = {}): FuryTotals {
  let daysPlayed = 0;
  let dailiesDone = 0;
  let perfectDaysInHistory = 0;

  for (const day of Object.values(history)) {
    if (day.count > 0) daysPlayed += 1;
    dailiesDone += day.count;
    if (isPerfectHistoryDay(day, requiredFrom)) perfectDaysInHistory += 1;
  }

  return { daysPlayed, dailiesDone, perfectDaysInHistory };
}

/** Display label for a game id, re-exported so the screen has one import. */
export function labelForGame(id: GameId): string {
  return GAME_LABELS[id];
}
