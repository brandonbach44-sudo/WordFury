// src/wordladder/utils/outcome.ts
//
// How a ladder ended, for every label that describes it. "Gave up" is said
// only when the player tapped Give Up: finishGame('gave_up') runs only from
// the Give Up confirm (leaving mid-ladder pauses it, since August 2026).
// Anything else that isn't a win (a ladder still being played, or a saved
// result missing or unreadable) is "Not finished", never "Gave up".

export type LadderOutcome = 'won' | 'gave_up' | 'unfinished';

export function ladderOutcome(result: unknown): LadderOutcome {
  if (result === 'won') return 'won';
  if (result === 'gave_up') return 'gave_up';
  return 'unfinished';
}

/** "Gave up" or "Not finished", for a ladder that wasn't won. */
export function notWonLabel(outcome: LadderOutcome): string {
  return outcome === 'gave_up' ? 'Gave up' : 'Not finished';
}
