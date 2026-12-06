// src/wordgrid/utils/hotStreak.ts
//
// Hot Streak: find 4+ letter words quickly and each one is worth a little more.
// A 4+ letter word within 4 seconds of the previous one raises the multiplier
// by 0.1 (x1.1, x1.2 ... up to x1.5) and that word scores at the new value.
// A gap of more than 4 seconds starts again at x1.0. 3-letter words are left
// out: they neither build the streak, nor get the multiplier, nor break it
// (the 4 seconds count from the last 4+ letter word).
//
// Kept in tenths so the steps add up exactly.

export const STREAK_WINDOW_MS = 4000;
export const STREAK_MIN_LENGTH = 4;
export const STREAK_MAX_STEPS = 5; // x1.5

export type HotStreak = {
  steps: number; // 0..STREAK_MAX_STEPS; the multiplier is 1 + steps / 10
  lastAt: number | null; // ms of the last 4+ letter word, null before the first
};

export const NO_STREAK: HotStreak = { steps: 0, lastAt: null };

export function streakMultiplier(steps: number): number {
  return (10 + steps) / 10;
}

/** "x1.3" */
export function formatMultiplier(steps: number): string {
  return `x${streakMultiplier(steps).toFixed(1)}`;
}

/**
 * The streak after a valid new word of this length found at `now`, and the
 * steps that word scores at (0 for a 3-letter word).
 */
export function advanceHotStreak(
  streak: HotStreak,
  wordLength: number,
  now: number
): { streak: HotStreak; steps: number } {
  if (wordLength < STREAK_MIN_LENGTH) return { streak, steps: 0 };
  const inTime = streak.lastAt !== null && now - streak.lastAt <= STREAK_WINDOW_MS;
  const steps = inTime ? Math.min(STREAK_MAX_STEPS, streak.steps + 1) : 0;
  return { streak: { steps, lastAt: now }, steps };
}

/** Whether the streak shown during play has run out by `now`. */
export function streakExpired(streak: HotStreak, now: number): boolean {
  return streak.lastAt === null || now - streak.lastAt > STREAK_WINDOW_MS;
}
