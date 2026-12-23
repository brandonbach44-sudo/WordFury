// Sudoku game state and every player action, as pure functions
// (SUDOKU_PLAN.md 7.3 to 7.6). The player sees Pen (answers), Pencil
// (notes) and Auto Pencil; in code Auto Pencil is `autoCandidates`, the
// name saved games use. The play screen keeps a GameState, calls these,
// saves the result, and turns the returned events into haptics and ripples.

import {
  allCandidates,
  bit,
  candidatesAt,
  digitCounts,
  isSolved,
  PEERS,
  Unit,
  unitsCompletedBy,
} from './board';
import type { Hint } from './hints';

/** One undo step: the cells it changed, as they were before. */
export interface UndoEntry {
  cells: { i: number; value: number; notes: number }[];
  /** Auto candidates before the step, when the step changed it. */
  autoCandidates?: boolean;
}

export interface Assists {
  hints: number;
  checks: number;
  /** Wrong entries flagged while Highlight Mistakes was on. */
  mistakes: number;
}

export interface GameState {
  /** Givens and player entries, 0 for empty. */
  values: number[];
  /** Notes per cell, a 9-bit mask. */
  notes: number[];
  autoCandidates: boolean;
  /** Ever turned on in this game (saved with the result, plan 7.3). */
  usedAutoCandidates: boolean;
  undo: UndoEntry[];
  assists: Assists;
  /** "cell:value" of wrong entries already counted as flagged mistakes. */
  flagged: string[];
  /** Cells marked wrong by the last Check, until they change. */
  checkMarks: number[];
  /** Lifetime counters this game adds to (plan 10.1). */
  digitsPlaced: number;
  notesWritten: number;
  unitsCompleted: number;
}

export interface Settings {
  autoRemoveNotes: boolean;
  highlightMistakes: boolean;
}

/** The fixed parts of a game: what was given, and the answer. */
export interface GameContext {
  givens: number[];
  solution: number[];
}

/** What an action did, for haptics, ripples and the solve. */
export interface ActionEvents {
  changed: boolean;
  placed?: number;
  completedUnits: Unit[];
  /** A digit whose 9th copy just went on the board. */
  digitDone?: number;
  /** A wrong entry newly flagged by Highlight Mistakes. */
  mistakeFlagged?: boolean;
  solved: boolean;
}

export interface ActionResult {
  state: GameState;
  events: ActionEvents;
}

const NO_EVENTS: ActionEvents = { changed: false, completedUnits: [], solved: false };

export function newGame(ctx: GameContext): GameState {
  return {
    values: ctx.givens.slice(),
    notes: new Array(81).fill(0),
    autoCandidates: false,
    usedAutoCandidates: false,
    undo: [],
    assists: { hints: 0, checks: 0, mistakes: 0 },
    flagged: [],
    checkMarks: [],
    digitsPlaced: 0,
    notesWritten: 0,
    unitsCompleted: 0,
  };
}

export function totalAssists(a: Assists): number {
  return a.hints + a.checks + a.mistakes;
}

/** Cells with a wrong player entry. */
export function wrongCells(state: GameState, ctx: GameContext): number[] {
  const out: number[] = [];
  for (let i = 0; i < 81; i++) {
    const v = state.values[i];
    if (v && !ctx.givens[i] && v !== ctx.solution[i]) out.push(i);
  }
  return out;
}

/** Records the cells about to change, so one undo step can restore them. */
function recorder(state: GameState) {
  const seen = new Map<number, { i: number; value: number; notes: number }>();
  return {
    touch(i: number) {
      if (!seen.has(i)) seen.set(i, { i, value: state.values[i], notes: state.notes[i] });
    },
    entry(extra?: Partial<UndoEntry>): UndoEntry {
      return { cells: [...seen.values()], ...extra };
    },
  };
}

/**
 * Auto Pencil: a digit just left `cell`, so it is a note again in the cell
 * and in every empty peer where it can now go.
 */
function restoreNotes(state: GameState, cell: number, digit: number, rec: ReturnType<typeof recorder>) {
  state.notes[cell] = candidatesAt(state.values, cell);
  const b = bit(digit);
  for (const p of PEERS[cell]) {
    if (state.values[p] === 0 && !(state.notes[p] & b) && candidatesAt(state.values, p) & b) {
      rec.touch(p);
      state.notes[p] |= b;
    }
  }
}

/** Place a digit (or clear it, if it is already there). */
function place(
  state: GameState,
  ctx: GameContext,
  settings: Settings,
  cell: number,
  digit: number,
  rec: ReturnType<typeof recorder>,
): ActionEvents {
  const values = state.values;
  const notes = state.notes;
  rec.touch(cell);
  if (values[cell] === digit) {
    values[cell] = 0;
    // In Auto Pencil the cleared digit comes back as a note where it fits.
    if (state.autoCandidates) restoreNotes(state, cell, digit, rec);
    else notes[cell] = 0;
    return { changed: true, completedUnits: [], solved: false };
  }
  values[cell] = digit;
  notes[cell] = 0;
  if (settings.autoRemoveNotes || state.autoCandidates) {
    const b = bit(digit);
    for (const p of PEERS[cell]) {
      if (notes[p] & b) {
        rec.touch(p);
        notes[p] &= ~b;
      }
    }
  }
  state.digitsPlaced++;
  const completedUnits = unitsCompletedBy(values, ctx.solution, cell);
  state.unitsCompleted += completedUnits.length;
  const digitDone = digitCounts(values)[digit] === 9 ? digit : undefined;
  let mistakeFlagged = false;
  if (settings.highlightMistakes && digit !== ctx.solution[cell]) {
    const key = `${cell}:${digit}`;
    if (!state.flagged.includes(key)) {
      state.flagged = [...state.flagged, key];
      state.assists = { ...state.assists, mistakes: state.assists.mistakes + 1 };
      mistakeFlagged = true;
    }
  }
  return {
    changed: true,
    placed: digit,
    completedUnits,
    digitDone,
    mistakeFlagged,
    solved: isSolved(values, ctx.solution),
  };
}

function clone(state: GameState): GameState {
  return { ...state, values: state.values.slice(), notes: state.notes.slice() };
}

function clearCheckMark(state: GameState, cell: number) {
  if (state.checkMarks.includes(cell)) state.checkMarks = state.checkMarks.filter((c) => c !== cell);
}

/** Tap a digit on a selected cell in normal mode. */
export function enterDigit(
  prev: GameState,
  ctx: GameContext,
  settings: Settings,
  cell: number,
  digit: number,
): ActionResult {
  if (ctx.givens[cell]) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  const rec = recorder(prev);
  const events = place(state, ctx, settings, cell, digit, rec);
  clearCheckMark(state, cell);
  state.undo = [...prev.undo, rec.entry()];
  return { state, events };
}

/** Toggle one note in an empty cell (Notes mode, or a long press). */
export function toggleNote(prev: GameState, ctx: GameContext, cell: number, digit: number): ActionResult {
  if (ctx.givens[cell] || prev.values[cell]) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  const rec = recorder(prev);
  rec.touch(cell);
  const adding = !(state.notes[cell] & bit(digit));
  state.notes[cell] ^= bit(digit);
  if (adding) state.notesWritten++;
  state.undo = [...prev.undo, rec.entry()];
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/** Erase: the player's entry, or else the cell's notes. */
export function erase(prev: GameState, ctx: GameContext, cell: number): ActionResult {
  if (ctx.givens[cell]) return { state: prev, events: NO_EVENTS };
  if (!prev.values[cell] && !prev.notes[cell]) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  const rec = recorder(prev);
  rec.touch(cell);
  if (state.values[cell]) {
    const digit = state.values[cell];
    state.values[cell] = 0;
    if (state.autoCandidates) restoreNotes(state, cell, digit, rec);
    else state.notes[cell] = 0;
  } else {
    state.notes[cell] = 0;
  }
  clearCheckMark(state, cell);
  state.undo = [...prev.undo, rec.entry()];
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/**
 * Auto Pencil on: every empty cell's notes become the digits that can still
 * go there, and they follow each answer placed or erased. Off: the notes
 * stay as ordinary notes. One undo step.
 */
export function setAutoCandidates(prev: GameState, on: boolean): ActionResult {
  if (prev.autoCandidates === on) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  const rec = recorder(prev);
  if (on) {
    const cand = allCandidates(state.values);
    for (let i = 0; i < 81; i++) {
      if (state.values[i] === 0 && state.notes[i] !== cand[i]) {
        rec.touch(i);
        state.notes[i] = cand[i];
      }
    }
    state.usedAutoCandidates = true;
  }
  state.autoCandidates = on;
  state.undo = [...prev.undo, rec.entry({ autoCandidates: prev.autoCandidates })];
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/** Apply a hint from findHint. Counts one assist. */
export function applyHint(prev: GameState, ctx: GameContext, settings: Settings, hint: Hint): ActionResult {
  const state = clone(prev);
  const rec = recorder(prev);
  let events: ActionEvents;
  if (hint.kind === 'wrong') {
    rec.touch(hint.cell);
    const digit = state.values[hint.cell];
    state.values[hint.cell] = 0;
    if (state.autoCandidates) restoreNotes(state, hint.cell, digit, rec);
    else state.notes[hint.cell] = 0;
    events = { ...NO_EVENTS, changed: true };
  } else {
    // A hint is never itself a flagged mistake.
    events = place(state, ctx, { ...settings, highlightMistakes: false }, hint.cell, hint.digit, rec);
  }
  clearCheckMark(state, hint.cell);
  state.assists = { ...state.assists, hints: state.assists.hints + 1 };
  state.undo = [...prev.undo, rec.entry()];
  return { state, events };
}

/** Check: mark every wrong entry once. Counts one assist. */
export function check(prev: GameState, ctx: GameContext): ActionResult {
  const state = { ...prev };
  state.checkMarks = wrongCells(prev, ctx);
  state.assists = { ...state.assists, checks: state.assists.checks + 1 };
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/**
 * Highlight Mistakes was just turned on: wrong entries already on the board
 * are now flagged too, and each counts once.
 */
export function flagExistingMistakes(prev: GameState, ctx: GameContext): ActionResult {
  const keys = wrongCells(prev, ctx)
    .map((i) => `${i}:${prev.values[i]}`)
    .filter((k) => !prev.flagged.includes(k));
  if (keys.length === 0) return { state: prev, events: NO_EVENTS };
  return {
    state: {
      ...prev,
      flagged: [...prev.flagged, ...keys],
      assists: { ...prev.assists, mistakes: prev.assists.mistakes + keys.length },
    },
    events: { ...NO_EVENTS, changed: true, mistakeFlagged: true },
  };
}

/** Step back one action. Assists already used stay counted. */
export function undo(prev: GameState): ActionResult {
  const entry = prev.undo[prev.undo.length - 1];
  if (!entry) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  for (const c of entry.cells) {
    state.values[c.i] = c.value;
    state.notes[c.i] = c.notes;
  }
  if (entry.autoCandidates !== undefined) state.autoCandidates = entry.autoCandidates;
  state.undo = prev.undo.slice(0, -1);
  state.checkMarks = state.checkMarks.filter((i) => !entry.cells.some((c) => c.i === i));
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/** The full solution on the board, for Reveal Solution. */
export function reveal(prev: GameState, ctx: GameContext): GameState {
  return { ...prev, values: ctx.solution.slice(), notes: new Array(81).fill(0), checkMarks: [] };
}
