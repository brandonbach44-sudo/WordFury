// Crossword game state and every player action, as pure functions
// (CROSSWORD_PLAN.md 7.3 and 7.4). The play screen keeps a GameState, calls
// these, saves the result, and turns the returned events into haptics and
// messages.
//
// Typing rules:
// - Play starts on the first square of 1-Across.
// - Tapping a square selects it; tapping the selected square switches
//   between Across and Down.
// - A letter fills the square and moves to the next EMPTY square in the word
//   (with Skip Filled Squares on). Typing over a filled square moves one
//   square instead.
// - At the end of a word: if the word still has an empty square, go to it.
//   Otherwise, with Jump to Next Clue on, go to the next unfinished clue,
//   Across first, then Down.
// - Delete clears the current square. If it is already empty, it steps back
//   one square in the word and clears that.
// - The previous and next clue arrows go to the first empty square of that
//   clue, or its first square if it is full.
// - Revealed squares are locked: typing and deleting skip them.
// - A full grid that is wrong reports `almost` once per fill: again only
//   after a letter changes.

import { Direction, Grid, Slot, firstCell, slotAt } from './grid';

export interface Assists {
  checkWord: number;
  checkPuzzle: number;
  revealLetter: number;
  /** Letters filled in by Reveal Word (each one is an assist). */
  revealWord: number;
}

export interface GameState {
  /** The player's letter per cell, '' for empty (always '' on a black square). */
  letters: string[];
  /** Squares filled in by a reveal: locked, and marked with a dot. */
  revealed: boolean[];
  /** Squares marked wrong by Check, until they change. */
  wrong: number[];
  cursor: number;
  dir: Direction;
  assists: Assists;
  /** "Almost" was already shown for the grid as it is now full. */
  almostShown: boolean;
}

export interface Settings {
  skipFilled: boolean;
  jumpToNextClue: boolean;
}

export const DEFAULT_ENGINE_SETTINGS: Settings = { skipFilled: true, jumpToNextClue: true };

export interface ActionEvents {
  changed: boolean;
  /** A letter went in. */
  typed?: boolean;
  /** A word became full with this action. */
  wordFilled?: boolean;
  /** The grid is full but wrong (once per fill). */
  almost?: boolean;
  /** Squares Check marked wrong. */
  wrongMarked?: number;
  solved: boolean;
}

export interface ActionResult {
  state: GameState;
  events: ActionEvents;
}

const NO_EVENTS: ActionEvents = { changed: false, solved: false };

export function newGame(grid: Grid): GameState {
  const n = grid.size * grid.size;
  const start = firstCell(grid);
  return {
    letters: new Array(n).fill(''),
    revealed: new Array(n).fill(false),
    wrong: [],
    cursor: start,
    dir: grid.acrossOf[start] >= 0 ? 'across' : 'down',
    assists: { checkWord: 0, checkPuzzle: 0, revealLetter: 0, revealWord: 0 },
    almostShown: false,
  };
}

export function totalAssists(a: Assists): number {
  return a.checkWord + a.checkPuzzle + a.revealLetter + a.revealWord;
}

// ── Reading the state ───────────────────────────────────────────────────────

export function isFull(grid: Grid, state: GameState): boolean {
  return grid.black.every((b, i) => b || state.letters[i] !== '');
}

export function isSolved(grid: Grid, state: GameState): boolean {
  return grid.black.every((b, i) => b || state.letters[i] === grid.solution[i]);
}

export function slotIsFull(slot: Slot, state: GameState): boolean {
  return slot.cells.every((i) => state.letters[i] !== '');
}

export function slotIsCorrect(slot: Slot, grid: Grid, state: GameState): boolean {
  return slot.cells.every((i) => state.letters[i] === grid.solution[i]);
}

/** Words entirely correct, for the lifetime Words Filled count. */
export function correctWordCount(grid: Grid, state: GameState): number {
  return grid.slots.filter((s) => slotIsCorrect(s, grid, state)).length;
}

/** The index into grid.slots of the word the cursor is in. */
export function currentSlot(grid: Grid, state: GameState): number {
  const si = slotAt(grid, state.cursor, state.dir);
  if (si >= 0) return si;
  return slotAt(grid, state.cursor, state.dir === 'across' ? 'down' : 'across');
}

/** VoiceOver text for a square: "1 Across, letter 2 of 4, blank". */
export function cellDescription(grid: Grid, state: GameState, cell: number, dir: Direction = state.dir): string {
  let si = slotAt(grid, cell, dir);
  if (si < 0) si = slotAt(grid, cell, dir === 'across' ? 'down' : 'across');
  if (si < 0) return 'Black square';
  const slot = grid.slots[si];
  const pos = slot.cells.indexOf(cell) + 1;
  const letter = state.letters[cell];
  const parts = [
    `${slot.num} ${slot.dir === 'across' ? 'Across' : 'Down'}`,
    `letter ${pos} of ${slot.cells.length}`,
    letter ? letter : 'blank',
  ];
  if (state.revealed[cell]) parts.push('revealed');
  else if (state.wrong.includes(cell)) parts.push('marked wrong');
  return parts.join(', ');
}

// ── Moving ──────────────────────────────────────────────────────────────────

function locked(state: GameState, cell: number): boolean {
  return state.revealed[cell];
}

/** The first empty, unlocked square of a word, or null. */
function firstEmpty(slot: Slot, state: GameState): number | null {
  for (const i of slot.cells) if (!locked(state, i) && state.letters[i] === '') return i;
  return null;
}

/** Where the arrows and the clue list land in a word: its first empty square, else its first square. */
export function entryCell(slot: Slot, state: GameState): number {
  return firstEmpty(slot, state) ?? slot.cells[0];
}

/** The next unlocked square after `from` in the word (an empty one, if asked), or null. */
function nextInWord(slot: Slot, state: GameState, from: number, needEmpty: boolean): number | null {
  const at = slot.cells.indexOf(from);
  for (let k = at + 1; k < slot.cells.length; k++) {
    const i = slot.cells[k];
    if (locked(state, i)) continue;
    if (needEmpty && state.letters[i] !== '') continue;
    return i;
  }
  return null;
}

/** The previous unlocked square before `from` in the word, or null. */
function prevInWord(slot: Slot, state: GameState, from: number): number | null {
  const at = slot.cells.indexOf(from);
  for (let k = at - 1; k >= 0; k--) {
    const i = slot.cells[k];
    if (!locked(state, i)) return i;
  }
  return null;
}

/** The next clue after `si` with an empty square, Across then Down, wrapping round. */
function nextUnfinished(grid: Grid, state: GameState, si: number): number | null {
  const n = grid.slots.length;
  for (let k = 1; k <= n; k++) {
    const j = (si + k) % n;
    if (firstEmpty(grid.slots[j], state) !== null) return j;
  }
  return null;
}

/** After a letter in `cell` of word `si`: where the cursor goes. */
function advance(grid: Grid, state: GameState, settings: Settings, si: number, cell: number, overwrote: boolean): void {
  const slot = grid.slots[si];
  const next = nextInWord(slot, state, cell, settings.skipFilled && !overwrote);
  if (next !== null) {
    state.cursor = next;
    return;
  }
  // End of the word.
  const empty = firstEmpty(slot, state);
  if (empty !== null) {
    state.cursor = empty;
    return;
  }
  if (!settings.jumpToNextClue) return;
  const nj = nextUnfinished(grid, state, si);
  if (nj === null) return;
  const target = grid.slots[nj];
  state.cursor = entryCell(target, state);
  state.dir = target.dir;
}

function clone(state: GameState): GameState {
  return { ...state, letters: state.letters.slice(), revealed: state.revealed.slice(), wrong: state.wrong.slice() };
}

function clearMark(state: GameState, cell: number) {
  if (state.wrong.includes(cell)) state.wrong = state.wrong.filter((c) => c !== cell);
}

/** Words containing a cell that were not full before and are full now. */
function filledWord(grid: Grid, before: GameState, after: GameState, cells: number[]): boolean {
  const touched = new Set<number>();
  for (const c of cells) {
    if (grid.acrossOf[c] >= 0) touched.add(grid.acrossOf[c]);
    if (grid.downOf[c] >= 0) touched.add(grid.downOf[c]);
  }
  for (const si of touched) {
    const s = grid.slots[si];
    if (!slotIsFull(s, before) && slotIsFull(s, after)) return true;
  }
  return false;
}

/** The solved and full-but-wrong checks after letters change. */
function finishEvents(grid: Grid, state: GameState, events: ActionEvents): ActionEvents {
  if (isSolved(grid, state)) return { ...events, solved: true };
  if (isFull(grid, state)) {
    if (!state.almostShown) {
      state.almostShown = true;
      return { ...events, almost: true };
    }
  } else {
    state.almostShown = false;
  }
  return events;
}

// ── Actions ─────────────────────────────────────────────────────────────────

/** Type a letter at the cursor. */
export function typeLetter(prev: GameState, grid: Grid, settings: Settings, letter: string): ActionResult {
  const ch = letter.toUpperCase();
  if (!/^[A-Z]$/.test(ch)) return { state: prev, events: NO_EVENTS };
  const si = currentSlot(grid, prev);
  if (si < 0) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  state.dir = grid.slots[si].dir;
  const cell = prev.cursor;
  if (locked(prev, cell)) {
    // A revealed square keeps its letter; the cursor moves on as if typed over.
    advance(grid, state, settings, si, cell, true);
    return { state, events: { ...NO_EVENTS, changed: state.cursor !== prev.cursor || state.dir !== prev.dir } };
  }
  const overwrote = prev.letters[cell] !== '';
  // A changed letter in a full grid is a new fill, so "almost" can show again.
  if (overwrote && prev.letters[cell] !== ch) state.almostShown = false;
  state.letters[cell] = ch;
  clearMark(state, cell);
  advance(grid, state, settings, si, cell, overwrote);
  const events = finishEvents(grid, state, {
    changed: true,
    typed: true,
    wordFilled: filledWord(grid, prev, state, [cell]),
    solved: false,
  });
  return { state, events };
}

/** Delete: clear the square, or if it is empty step back one and clear that. */
export function deleteLetter(prev: GameState, grid: Grid): ActionResult {
  const si = currentSlot(grid, prev);
  if (si < 0) return { state: prev, events: NO_EVENTS };
  const cell = prev.cursor;
  const state = clone(prev);
  if (!locked(prev, cell) && prev.letters[cell] !== '') {
    state.letters[cell] = '';
    clearMark(state, cell);
  } else {
    const back = prevInWord(grid.slots[si], prev, cell);
    if (back === null) return { state: prev, events: NO_EVENTS };
    state.cursor = back;
    state.letters[back] = '';
    clearMark(state, back);
  }
  state.dir = grid.slots[si].dir;
  state.almostShown = false;
  return { state, events: { ...NO_EVENTS, changed: true } };
}

/** Tap a square: select it, or switch direction if it is already selected. */
export function tapCell(prev: GameState, grid: Grid, cell: number): ActionResult {
  if (cell < 0 || cell >= grid.black.length || grid.black[cell]) return { state: prev, events: NO_EVENTS };
  if (cell === prev.cursor) return toggleDirection(prev, grid);
  let dir = prev.dir;
  if (slotAt(grid, cell, dir) < 0) dir = dir === 'across' ? 'down' : 'across';
  return { state: { ...prev, cursor: cell, dir }, events: { ...NO_EVENTS, changed: true } };
}

/** Switch between Across and Down at the cursor (tap the square again, or the clue). */
export function toggleDirection(prev: GameState, grid: Grid): ActionResult {
  const other: Direction = prev.dir === 'across' ? 'down' : 'across';
  if (slotAt(grid, prev.cursor, other) < 0) return { state: prev, events: NO_EVENTS };
  return { state: { ...prev, dir: other }, events: { ...NO_EVENTS, changed: true } };
}

/** Go to a clue: its first empty square, or its first square if full. */
export function goToSlot(prev: GameState, grid: Grid, si: number): ActionResult {
  const slot = grid.slots[si];
  if (!slot) return { state: prev, events: NO_EVENTS };
  return { state: { ...prev, cursor: entryCell(slot, prev), dir: slot.dir }, events: { ...NO_EVENTS, changed: true } };
}

/** The previous (-1) or next (+1) clue, Across then Down, wrapping round. */
export function stepClue(prev: GameState, grid: Grid, delta: 1 | -1): ActionResult {
  const n = grid.slots.length;
  const si = currentSlot(grid, prev);
  return goToSlot(prev, grid, (((si + delta) % n) + n) % n);
}

function markWrong(prev: GameState, grid: Grid, cells: number[]): GameState {
  const state = clone(prev);
  const found = cells.filter(
    (i) => !prev.revealed[i] && prev.letters[i] !== '' && prev.letters[i] !== grid.solution[i],
  );
  state.wrong = [...new Set([...prev.wrong, ...found])];
  return state;
}

/** Check Word: mark the wrong letters in the current word. One assist. */
export function checkWord(prev: GameState, grid: Grid): ActionResult {
  const si = currentSlot(grid, prev);
  if (si < 0) return { state: prev, events: NO_EVENTS };
  const state = markWrong(prev, grid, grid.slots[si].cells);
  state.assists = { ...prev.assists, checkWord: prev.assists.checkWord + 1 };
  const wrongMarked = grid.slots[si].cells.filter((i) => state.wrong.includes(i)).length;
  return { state, events: { ...NO_EVENTS, changed: true, wrongMarked } };
}

/** Check Puzzle: mark every wrong letter. One assist. */
export function checkPuzzle(prev: GameState, grid: Grid): ActionResult {
  const all = grid.black.map((b, i) => (b ? -1 : i)).filter((i) => i >= 0);
  const state = markWrong(prev, grid, all);
  state.assists = { ...prev.assists, checkPuzzle: prev.assists.checkPuzzle + 1 };
  return { state, events: { ...NO_EVENTS, changed: true, wrongMarked: state.wrong.length } };
}

/** Reveal Letter: the square at the cursor, locked. One assist. */
export function revealLetter(prev: GameState, grid: Grid): ActionResult {
  const cell = prev.cursor;
  if (grid.black[cell] || prev.revealed[cell]) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  state.letters[cell] = grid.solution[cell];
  state.revealed[cell] = true;
  clearMark(state, cell);
  state.assists = { ...prev.assists, revealLetter: prev.assists.revealLetter + 1 };
  const events = finishEvents(grid, state, {
    changed: true,
    wordFilled: filledWord(grid, prev, state, [cell]),
    solved: false,
  });
  return { state, events };
}

/** Reveal Word: every letter of the current word that is not already right. One assist per letter. */
export function revealWord(prev: GameState, grid: Grid): ActionResult {
  const si = currentSlot(grid, prev);
  if (si < 0) return { state: prev, events: NO_EVENTS };
  const cells = grid.slots[si].cells.filter((i) => !prev.revealed[i] && prev.letters[i] !== grid.solution[i]);
  if (cells.length === 0) return { state: prev, events: NO_EVENTS };
  const state = clone(prev);
  for (const i of cells) {
    state.letters[i] = grid.solution[i];
    state.revealed[i] = true;
    clearMark(state, i);
  }
  state.assists = { ...prev.assists, revealWord: prev.assists.revealWord + cells.length };
  const events = finishEvents(grid, state, {
    changed: true,
    wordFilled: filledWord(grid, prev, state, cells),
    solved: false,
  });
  return { state, events };
}

/** How many letters Reveal Word would fill in (for the menu's note). */
export function revealWordCost(prev: GameState, grid: Grid): number {
  const si = currentSlot(grid, prev);
  if (si < 0) return 0;
  return grid.slots[si].cells.filter((i) => !prev.revealed[i] && prev.letters[i] !== grid.solution[i]).length;
}

/** Reveal Puzzle: the whole solution; squares that were not right are marked revealed. Ends the game. */
export function revealPuzzle(prev: GameState, grid: Grid): GameState {
  const state = clone(prev);
  for (let i = 0; i < grid.solution.length; i++) {
    if (grid.black[i]) continue;
    if (state.letters[i] !== grid.solution[i]) state.revealed[i] = true;
    state.letters[i] = grid.solution[i];
  }
  state.wrong = [];
  return state;
}

/** A saved state that fits this grid (an older or damaged save starts fresh). */
export function isUsableState(state: unknown, grid: Grid): state is GameState {
  const s = state as GameState | null;
  const n = grid.size * grid.size;
  return (
    !!s &&
    Array.isArray(s.letters) &&
    s.letters.length === n &&
    Array.isArray(s.revealed) &&
    s.revealed.length === n &&
    Array.isArray(s.wrong) &&
    typeof s.cursor === 'number' &&
    s.cursor >= 0 &&
    s.cursor < n &&
    !grid.black[s.cursor] &&
    (s.dir === 'across' || s.dir === 'down') &&
    !!s.assists
  );
}
