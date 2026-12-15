// Which puzzle to play: the bank, the daily pick, Quick Play, and the hidden
// word (SUDOKU_PLAN.md sections 4, 5 and 6).
//
// The bank and word list ship as data. Every player must have the same bank
// and list for a given day, so change them only in an app update, add new
// puzzles at the end, and bump the bank's version.

import bankJson from '../data/bank.json';
import wordsJson from '../data/hiddenWords.json';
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
export const HIDDEN_WORDS = wordsJson as string[];

/** Everything needed to rebuild a puzzle exactly; this is what gets saved. */
export interface PuzzleId {
  level: Level;
  /** Index into that level's bank list. */
  index: number;
  transform: Transform;
  /** Index into HIDDEN_WORDS. */
  word: number;
}

export interface Puzzle {
  id: PuzzleId;
  givens: number[];
  solution: number[];
  /** The hidden word, 9 different capital letters. */
  word: string;
  /** letters[d - 1] is the letter for digit d. */
  letters: string[];
}

/**
 * Map each digit to a letter of the word: the solved grid's middle row (row 5)
 * is a permutation of 1 to 9, so the digit in column c becomes the word's
 * letter c, and row 5 spells the word left to right (plan 4.1).
 */
export function lettersFor(solution: number[], word: string): string[] {
  const letters = new Array<string>(9);
  for (let c = 0; c < 9; c++) letters[solution[4 * 9 + c] - 1] = word[c];
  return letters;
}

export function buildPuzzle(id: PuzzleId): Puzzle {
  const entry = BANK[id.level][id.index];
  const givens = applyTransform(parseBoard(entry.p), id.transform);
  const solution = applyTransform(parseBoard(entry.s), id.transform);
  const word = HIDDEN_WORDS[id.word];
  return { id, givens, solution, word, letters: lettersFor(solution, word) };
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

// Fixed shuffles, so consecutive days walk the whole list before anything
// repeats: no Medium puzzle comes back for 800 days, no word for as many
// days as the list is long.
const DAILY_PUZZLE_ORDER = seededOrder(BANK.medium.length, 0x5d0c4);
const DAILY_WORD_ORDER = seededOrder(HIDDEN_WORDS.length, 0x3a9e1);

const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * The daily for a local date. Always Medium (plan 6.1).
 * Draw order, which every future daily depends on:
 *   1. bank index: DAILY_PUZZLE_ORDER at the day number
 *   2. hidden word: DAILY_WORD_ORDER at the day number
 *   3. transform: randomTransform(mulberry32(YYYYMMDD))
 */
export function dailyPuzzleId(date: Date): PuzzleId {
  const day = dayNumber(date);
  return {
    level: 'medium',
    index: DAILY_PUZZLE_ORDER[mod(day, DAILY_PUZZLE_ORDER.length)],
    word: DAILY_WORD_ORDER[mod(day, DAILY_WORD_ORDER.length)],
    transform: randomTransform(mulberry32(dateToSeed(date))),
  };
}

/** A random Quick Play puzzle at a level. */
export function quickPlayPuzzleId(level: Level, random: () => number = Math.random): PuzzleId {
  const list = BANK[level];
  return {
    level,
    index: Math.floor(random() * list.length),
    word: Math.floor(random() * HIDDEN_WORDS.length),
    transform: randomTransform(random),
  };
}
