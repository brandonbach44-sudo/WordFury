// Map game scoring (MAP_GAME_PLAN.md 6.3). Placeholder numbers: Brandon will
// finalize the curve and any Word Fury bonuses. Every scoring number lives in
// this file so it can be tuned in one place.

import { LatLng, haversineKm } from './geo';

export type Tier = 'easy' | 'medium' | 'hard';

export const ROUNDS_PER_GAME = 5;

/** Round tiers and multipliers, for both daily and Quick Play (plan section 2). */
export const ROUND_TIERS: readonly Tier[] = ['easy', 'easy', 'medium', 'hard', 'hard'];
export const ROUND_MULTIPLIERS: readonly number[] = [1, 1, 2, 3, 3];

/** Round points fall off as exp(-km / DECAY_KM). 4,800 matched MapTap in testing. */
export const DECAY_KM = 4800;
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
  return Math.round(MAX_ROUND_POINTS * Math.exp(-km / DECAY_KM));
}

/** Points a round adds to the game score (round points times its multiplier). */
export function roundScore(roundIndex: number, km: number): number {
  return roundPoints(km) * (ROUND_MULTIPLIERS[roundIndex] ?? 1);
}

/** Game score from each round's distance in km. */
export function gameScore(kmPerRound: readonly number[]): number {
  return kmPerRound.reduce((sum, km, i) => sum + roundScore(i, km), 0);
}
