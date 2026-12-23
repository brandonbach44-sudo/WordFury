// Which puzzle to play: the bank, the daily pick and Quick Play
// (SUDOKU_PLAN.md sections 5 and 6).
//
// The bank ships as data. Every player must have the same bank for a given
// day, so change it only in an app update, add new puzzles at the end, and
// bump the bank's version.

import bankJson from '../data/bank.json';
import { Level, parseBoard } from './board';
import { applyTransform, randomTransform, Transform } from './transform';

interface BankEntry {
  /** Puzzle, 81 characters, '.' for empty. */
  p: string;
  /** Solution, 81 digits. */
  s: string;
  /** Difficulty score inside its level (sum of technique weights). */
  t: number;
}

interface Bank {
  version: number;
  easy: BankEntry[];
  medium: BankEntry[];
  hard: BankEntry[];
}

export const BANK = bankJson as Bank;

/** Everything needed to rebuild a puzzle exactly; this is what gets saved. */
export interface PuzzleId {
  level: Level;
  /** Index into that level's bank list. */
  index: number;
  transform: Transform;
}

export interface Puzzle {
  id: PuzzleId;
  givens: number[];
  solution: number[];
}

/**
 * Only the fields a puzzle needs. Saves from builds with the hidden word
 * carry an extra `word` index; this drops it so it is never saved again.
 */
export function cleanPuzzleId(id: PuzzleId): PuzzleId {
  return { level: id.level, index: id.index, transform: id.transform };
}

export function buildPuzzle(id: PuzzleId): Puzzle {
  const entry = BANK[id.level][id.index];
  const givens = applyTransform(parseBoard(entry.p), id.transform);
  const solution = applyTransform(parseBoard(entry.s), id.transform);
  return { id, givens, solution };
}

// ── Daily (plan 6.2) ────────────────────────────────────────────────────────

/** mulberry32, the seeded generator shared by the Word Fury daily modes. */
export function mulberry32(seed: number): () => number {
  return function (): number {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** YYYYMMDD from the local date, the seed every Word Fury daily uses. */
export function dateToSeed(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Whole days from 1 January 2026 to the local date. */
export function dayNumber(date: Date): number {
  const utc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((utc - Date.UTC(2026, 0, 1)) / 86400000);
}

function seededOrder(count: number, seed: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  const random = mulberry32(seed);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// A fixed shuffle, so consecutive days walk the whole list before anything
// repeats: no Medium puzzle comes back for 800 days.
const DAILY_PUZZLE_ORDER = seededOrder(BANK.medium.length, 0x5d0c4);

const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * The daily for a local date. Always Medium (plan 6.1).
 * Draw order, which every future daily depends on:
 *   1. bank index: DAILY_PUZZLE_ORDER at the day number
 *   2. transform: randomTransform(mulberry32(YYYYMMDD))
 * (Builds with the hidden word also drew a word, from its own order; the
 * puzzle for every date is unchanged without it.)
 */
export function dailyPuzzleId(date: Date): PuzzleId {
  const day = dayNumber(date);
  return {
    level: 'medium',
    index: DAILY_PUZZLE_ORDER[mod(day, DAILY_PUZZLE_ORDER.length)],
    transform: randomTransform(mulberry32(dateToSeed(date))),
  };
}

/** A random Quick Play puzzle at a level. */
export function quickPlayPuzzleId(level: Level, random: () => number = Math.random): PuzzleId {
  const list = BANK[level];
  return {
    level,
    index: Math.floor(random() * list.length),
    transform: randomTransform(random),
  };
}
