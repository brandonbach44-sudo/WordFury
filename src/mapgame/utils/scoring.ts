// Map game scoring (MAP_GAME_PLAN.md 6.3, 6.5 item 2, 11.1). Every scoring
// number lives in this file.
//
// FINAL as of version 1.2.0. Round points fall off as exp(-km / 3000), any
// pin within 25 km is a perfect 100, and a game is the round points times
// 1, 1, 2, 3, 3 (max 1,000). Changing any number here after release breaks
// leaderboard comparisons (daily scores are posted to Game Center) and the
// achievement thresholds built on these scores: it needs Brandon's sign-off
// and a new leaderboard. Guard tests in __tests__/scoring.test.ts pin every
// number down.

import { LatLng, haversineKm } from './geo';

export type Tier = 'easy' | 'medium' | 'hard';

export const ROUNDS_PER_GAME = 5;

/** Round tiers and multipliers, for both daily and Quick Play (plan section 2). */
export const ROUND_TIERS: readonly Tier[] = ['easy', 'easy', 'medium', 'hard', 'hard'];
export const ROUND_MULTIPLIERS: readonly number[] = [1, 1, 2, 3, 3];

/** Round points fall off as exp(-km / DECAY_KM). */
export const DECAY_KM = 3000;
/** A pin this close (or closer) scores a perfect 100. */
export const PERFECT_KM = 25;
export const MAX_ROUND_POINTS = 100;

/** Highest possible game score: 100 * (1 + 1 + 2 + 3 + 3) = 1,000. */
export const MAX_GAME_SCORE = MAX_ROUND_POINTS * ROUND_MULTIPLIERS.reduce((a, b) => a + b, 0);

export const TIER_LABELS: Record<Tier, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** Distance in km between the pin and the city. */
export function distanceKm(pin: LatLng, city: LatLng): number {
  return haversineKm(pin, city);
}

/** Round points before the multiplier: 0 to 100. */
export function roundPoints(km: number): number {
  if (!(km >= 0)) return 0;
  if (km <= PERFECT_KM) return MAX_ROUND_POINTS;
  return Math.round(MAX_ROUND_POINTS * Math.exp(-km / DECAY_KM));
}

/**
 * A round's colour band, on its points before the multiplier. The one source
 * for the reveal card, round strip, results rows and share squares (11.1):
 * green 90+ (up to 332 km), yellow 60 to 89 (333 to 1,557 km), orange 30 to
 * 59 (1,558 to 3,662 km), red under 30 (3,663 km and more).
 */
export type RoundBand = 'green' | 'yellow' | 'orange' | 'red';

export function roundBand(points: number): RoundBand {
  if (points >= 90) return 'green';
  if (points >= 60) return 'yellow';
  if (points >= 30) return 'orange';
  return 'red';
}

/** Points a round adds to the game score (round points times its multiplier). */
export function roundScore(roundIndex: number, km: number): number {
  return roundPoints(km) * (ROUND_MULTIPLIERS[roundIndex] ?? 1);
}

/** Game score from each round's distance in km. */
export function gameScore(kmPerRound: readonly number[]): number {
  return kmPerRound.reduce((sum, km, i) => sum + roundScore(i, km), 0);
}
