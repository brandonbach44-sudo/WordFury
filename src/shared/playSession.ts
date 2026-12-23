// Small rules the daily play screens (Sudoku, Crossword) share, kept pure so
// they can be tested without rendering a screen.

/**
 * A one-way latch: the first claim wins. A game finishes exactly once, even
 * when two finishing actions arrive before React re-renders (a quick tap
 * just after the solve, or a reveal racing a solve).
 */
export interface FinishLatch {
  claim(): boolean;
  readonly done: boolean;
}

export function createFinishLatch(alreadyDone: boolean = false): FinishLatch {
  let done = alreadyDone;
  return {
    claim() {
      if (done) return false;
      done = true;
      return true;
    },
    get done() {
      return done;
    },
  };
}

/** The Paused panel covers the board only while a game is being played, never once it is finished. */
export function showPausePanel(paused: boolean, finished: boolean): boolean {
  return paused && !finished;
}

/**
 * Whether a letter, digit or delete may change the board. `finishedState` is
 * the rendered state and `finishedNow` the latch or ref set the moment the
 * game ends, which a tap in the same frame as the solve can see before the
 * state catches up.
 */
export function acceptsPlayInput(p: { paused: boolean; finishedState: boolean; finishedNow: boolean }): boolean {
  return !p.paused && !p.finishedState && !p.finishedNow;
}

/**
 * Whether a daily screen should swap to the new day's puzzle when the app
 * comes back to the front. Only a game still in progress moves on by itself;
 * a finished game (saved finished, or finished in this session) stays on its
 * results, and the new puzzle starts when the player opens it from the menu.
 */
export function shouldLoadNewDay(loadedDateISO: string, todayISO: string, finished: boolean): boolean {
  return loadedDateISO !== todayISO && !finished;
}
