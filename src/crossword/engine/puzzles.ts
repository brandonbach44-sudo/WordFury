// The crossword bank (CROSSWORD_PLAN.md 5 and 6): one puzzle per date,
// looked up by the player's local date, never picked by a seed.
//
// Outside the bank's dates (plan 6.1):
// - Before the first date (testing before launch): the puzzle from 364 days
//   later, the same weekday. It plays, scores and posts like any daily.
// - After the last date (a player who never updates): the puzzle from 364
//   days earlier, labelled a rerun. A rerun counts for the streak and Fury
//   finishing points but is never posted to the leaderboard.
// 364 is 52 weeks, so a Sunday always gets a themed Sunday puzzle.

import bank from '../data/puzzles.json';
import { Grid, Slot, buildGrid } from './grid';

export interface PuzzleData {
  id: string;
  /** YYYY-MM-DD. */
  date: string;
  /** The theme on Sundays, otherwise null. */
  title: string | null;
  /** The solution, one string per row; '#' is a black square. */
  rows: string[];
  /** Clues keyed by number. */
  across: Record<string, string>;
  down: Record<string, string>;
}

export interface Puzzle extends PuzzleData {
  grid: Grid;
  /** The clue for each of grid.slots, by slot index. */
  clues: string[];
}

export const PUZZLES: readonly PuzzleData[] = (bank as unknown as { puzzles: PuzzleData[] }).puzzles;

export const FIRST_DATE = PUZZLES[0].date;
export const LAST_DATE = PUZZLES[PUZZLES.length - 1].date;

/** 52 weeks: the shift that keeps the weekday. */
export const RERUN_SHIFT_DAYS = 364;

const BY_DATE = new Map(PUZZLES.map((p) => [p.date, p]));
const BY_ID = new Map(PUZZLES.map((p) => [p.id, p]));

/** Whole days from 1970-01-01 for a YYYY-MM-DD date (calendar days, no time zone). */
function dayNumber(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function fromDayNumber(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

export interface DailyPick {
  id: string;
  /** Past the end of the bank: replayed from 364 days earlier, never posted. */
  rerun: boolean;
}

/** The puzzle a date plays (plan 6.1). */
export function dailyFor(dateISO: string): DailyPick {
  const exact = BY_DATE.get(dateISO);
  if (exact) return { id: exact.id, rerun: false };
  const day = dayNumber(dateISO);
  const first = dayNumber(FIRST_DATE);
  const last = dayNumber(LAST_DATE);
  if (day < first) {
    // Before launch: forward in steps of 364 days until inside the bank.
    const steps = Math.ceil((first - day) / RERUN_SHIFT_DAYS);
    const p = BY_DATE.get(fromDayNumber(day + steps * RERUN_SHIFT_DAYS));
    if (p) return { id: p.id, rerun: false };
  } else {
    // Past the end: back in steps of 364 days until inside the bank.
    const steps = Math.ceil((day - last) / RERUN_SHIFT_DAYS);
    const p = BY_DATE.get(fromDayNumber(day - steps * RERUN_SHIFT_DAYS));
    if (p) return { id: p.id, rerun: true };
  }
  // Only reachable if the bank has a gap, which the data test rules out.
  return { id: PUZZLES[0].id, rerun: day > last };
}

/** Whether the bank has a puzzle with this id. */
export function hasPuzzle(id: string): boolean {
  return BY_ID.has(id);
}

const built = new Map<string, Puzzle>();

/** The full puzzle for an id, with its grid and clues (cached). */
export function puzzleById(id: string): Puzzle {
  const hit = built.get(id);
  if (hit) return hit;
  const data = BY_ID.get(id) ?? PUZZLES[0];
  const grid = buildGrid(data.rows);
  const clues = grid.slots.map((s: Slot) => (s.dir === 'across' ? data.across : data.down)[String(s.num)] ?? '');
  const p: Puzzle = { ...data, grid, clues };
  built.set(id, p);
  return p;
}

/** The key stats keep times under: the grid size, "5" or "7" (plan 10.1). */
export function sizeKey(p: { rows: readonly string[] }): string {
  return String(p.rows.length);
}
