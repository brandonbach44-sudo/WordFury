// Map game achievements: the final list of 38 (plan 11.2, approved by Brandon
// on December 1, 2026). Ids from the Phase 2 draft are kept where the
// achievement is unchanged.
//
// Rules:
// - A typical first game (400 to 700, no perfect pin, every miss under
//   10,000 km) unlocks exactly one: First Flight or Warm-Up Lap.
// - At most 2 popups after a game, hardest first; any more unlock quietly
//   and the game-over page says "+N more achievements".
// - Achievements that saved stats already earn (before this update) unlock
//   quietly when the menu loads, with no popups.
// The rules are pure functions so they can be tested.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { City } from './generator';
import { MapGameStats, PERFECT_POINTS, RoundResult, gameTotal, lifetimeStats } from './storage';
import { ROUND_MULTIPLIERS } from './scoring';

const ACHIEVEMENTS_KEY = 'mapgame_achievements_v1';

export type MapGameAchievementCategory =
  | 'milestone'
  | 'skill'
  | 'volume'
  | 'daily'
  | 'streak'
  | 'practice'
  | 'lifetime_score'
  | 'collection'
  | 'fun';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: MapGameAchievementCategory;
  /** 1 (easy) to 5 (rare): the hardest popups show first. */
  difficulty: number;
}

export interface UnlockedAchievement {
  id: string;
  unlockedAt: string;
}

/** At most this many popups after one game. */
export const MAX_POPUPS_PER_GAME = 2;

const A = (
  id: string,
  name: string,
  description: string,
  category: MapGameAchievementCategory,
  difficulty: number,
): Achievement => ({ id, name, description, category, difficulty });

export const MAPGAME_ACHIEVEMENTS: readonly Achievement[] = [
  // Getting started
  A('mg_first_daily', 'First Flight', 'Finish your first Map Fury daily', 'milestone', 1),
  A('mg_first_quick', 'Warm-Up Lap', 'Finish your first Quick Play game', 'milestone', 1),
  A('mg_first_perfect', 'Bullseye', 'Score a perfect pin (within 25 km)', 'milestone', 2),
  // Big games
  A('mg_score_700', 'Navigator', 'Score 700 or more in one game', 'skill', 2),
  A('mg_score_800', 'Cartographer', 'Score 800 or more in one game', 'skill', 3),
  A('mg_first_900', 'Human GPS', 'Score 900 or more in one game', 'skill', 4),
  A('mg_first_1000', 'Flawless Atlas', 'Score a perfect 1,000', 'skill', 5),
  // Sharp rounds
  A('mg_all_green', 'All Green', 'Score 90 or more on every round of a game', 'skill', 4),
  A('mg_all_1000km', 'Never Lost', 'Pin every round of a game within 1,000 km', 'skill', 2),
  A('mg_triple_25', 'Needle in a Haystack', 'Score a perfect pin on a x3 round', 'skill', 3),
  A('mg_double_perfect', 'Double Bullseye', 'Score 2 perfect pins in one game', 'skill', 3),
  A('mg_right_country_5', 'Border Patrol', 'Pin inside the right country on all 5 rounds', 'skill', 3),
  // Perfect pins
  A('mg_perfect_10', 'Sharpshooter', 'Score 10 perfect pins', 'volume', 2),
  A('mg_perfect_50', 'Hawkeye', 'Score 50 perfect pins', 'volume', 3),
  A('mg_perfect_100', 'Pinpoint Legend', 'Score 100 perfect pins', 'volume', 4),
  // Dailies
  A('mg_daily_10', 'Regular Traveler', 'Finish 10 dailies', 'daily', 2),
  A('mg_daily_50', 'Frequent Flyer', 'Finish 50 dailies', 'daily', 3),
  A('mg_daily_100', 'World Citizen', 'Finish 100 dailies', 'daily', 4),
  A('mg_daily_365', 'Around the Sun', 'Finish 365 dailies', 'daily', 5),
  // Streaks
  A('mg_streak_3', 'Three-Day Trip', 'Reach a 3-day daily streak', 'streak', 1),
  A('mg_streak_7', 'Week Abroad', 'Reach a 7-day daily streak', 'streak', 2),
  A('mg_streak_30', 'Month on the Map', 'Reach a 30-day daily streak', 'streak', 3),
  A('mg_streak_100', 'Hundred-Day Voyage', 'Reach a 100-day daily streak', 'streak', 4),
  A('mg_streak_365', 'Full Orbit', 'Reach a 365-day daily streak', 'streak', 5),
  // Quick Play
  A('mg_quick_25', 'Day Tripper', 'Finish 25 Quick Play games', 'practice', 2),
  A('mg_quick_100', 'Globetrotter', 'Finish 100 Quick Play games', 'practice', 3),
  A('mg_quick_500', 'Atlas Master', 'Finish 500 Quick Play games', 'practice', 4),
  A('mg_quick_800_x3', 'Hot Streak', 'Score 800 or more in 3 Quick Play games in a row', 'practice', 4),
  // Lifetime score (daily plus Quick Play)
  A('mg_lifetime_10000', 'Copper', 'Reach 10,000 lifetime score', 'lifetime_score', 2),
  A('mg_lifetime_50000', 'Bronze', 'Reach 50,000 lifetime score', 'lifetime_score', 3),
  A('mg_lifetime_100000', 'Silver', 'Reach 100,000 lifetime score', 'lifetime_score', 3),
  A('mg_lifetime_250000', 'Gold', 'Reach 250,000 lifetime score', 'lifetime_score', 4),
  A('mg_lifetime_500000', 'Diamond', 'Reach 500,000 lifetime score', 'lifetime_score', 5),
  // Collection (cities that came up, any mode, lifetime)
  A('mg_six_continents', 'World Tour', 'Play cities on all 6 continents', 'collection', 2),
  A('mg_countries_50', 'Passport Stamps', 'Play cities in 50 different countries', 'collection', 3),
  A('mg_countries_100', 'Full Passport', 'Play cities in 100 different countries', 'collection', 4),
  // Spectacular misses
  A('mg_miss_10000', 'Wrong Hemisphere', 'Miss a city by more than 10,000 km', 'fun', 1),
  A('mg_miss_18000', 'Antipodes', 'Miss a city by more than 18,000 km', 'fun', 3),
];

const BY_ID = new Map(MAPGAME_ACHIEVEMENTS.map((a) => [a.id, a]));
const ORDER = new Map(MAPGAME_ACHIEVEMENTS.map((a, i) => [a.id, i]));

/** The 6 continents the city list covers. */
export const ALL_CONTINENTS = 6;

/** Pure: every achievement the saved stats alone already earn. */
export function achievementsFromStats(stats: MapGameStats): string[] {
  const earned: string[] = [];
  const add = (id: string, ok: boolean) => ok && earned.push(id);
  const d = stats.daily;
  const q = stats.quickplay;
  const life = lifetimeStats(stats);
  const best = life.bestScore;

  add('mg_first_daily', d.gamesPlayed >= 1);
  add('mg_first_quick', q.gamesPlayed >= 1);
  add('mg_first_perfect', life.perfectPins >= 1);

  add('mg_score_700', best >= 700);
  add('mg_score_800', best >= 800);
  add('mg_first_900', best >= 900);
  add('mg_first_1000', best >= 1000);

  add('mg_perfect_10', life.perfectPins >= 10);
  add('mg_perfect_50', life.perfectPins >= 50);
  add('mg_perfect_100', life.perfectPins >= 100);

  add('mg_daily_10', d.gamesPlayed >= 10);
  add('mg_daily_50', d.gamesPlayed >= 50);
  add('mg_daily_100', d.gamesPlayed >= 100);
  add('mg_daily_365', d.gamesPlayed >= 365);

  add('mg_streak_3', d.bestStreak >= 3);
  add('mg_streak_7', d.bestStreak >= 7);
  add('mg_streak_30', d.bestStreak >= 30);
  add('mg_streak_100', d.bestStreak >= 100);
  add('mg_streak_365', d.bestStreak >= 365);

  add('mg_quick_25', q.gamesPlayed >= 25);
  add('mg_quick_100', q.gamesPlayed >= 100);
  add('mg_quick_500', q.gamesPlayed >= 500);
  add('mg_quick_800_x3', q.bestOver800Run >= 3);

  add('mg_lifetime_10000', life.totalScore >= 10000);
  add('mg_lifetime_50000', life.totalScore >= 50000);
  add('mg_lifetime_100000', life.totalScore >= 100000);
  add('mg_lifetime_250000', life.totalScore >= 250000);
  add('mg_lifetime_500000', life.totalScore >= 500000);

  add('mg_six_continents', stats.continents.length >= ALL_CONTINENTS);
  add('mg_countries_50', stats.countries.length >= 50);
  add('mg_countries_100', stats.countries.length >= 100);

  add('mg_miss_10000', life.longestMissKm > 10000);
  add('mg_miss_18000', life.longestMissKm > 18000);
  return earned;
}

export interface FinishedGame {
  mode: 'daily' | 'practice';
  rounds: RoundResult[];
  cities: City[];
  /** Stats after this game was recorded. */
  stats: MapGameStats;
  /** Every pin inside (or within 3 px of) its city's country (plan 4.9). */
  allInRightCountry: boolean;
}

/** Pure: every achievement this finished game and the stats now satisfy. */
export function achievementsEarned(g: FinishedGame): string[] {
  const earned = new Set(achievementsFromStats(g.stats));
  const add = (id: string, ok: boolean) => ok && earned.add(id);
  const full = g.rounds.length >= ROUND_MULTIPLIERS.length;
  const perfect = g.rounds.filter((r) => r.points >= PERFECT_POINTS).length;
  const score = gameTotal(g.rounds);

  // From this game itself (the stats cover them too, but this is exact).
  add('mg_first_perfect', perfect >= 1);
  add('mg_score_700', score >= 700);
  add('mg_score_800', score >= 800);
  add('mg_first_900', score >= 900);
  add('mg_first_1000', score >= 1000);
  add('mg_miss_10000', g.rounds.some((r) => r.km > 10000));
  add('mg_miss_18000', g.rounds.some((r) => r.km > 18000));

  // Only from a single game.
  add('mg_all_green', full && g.rounds.every((r) => r.points >= 90));
  add('mg_all_1000km', full && g.rounds.every((r) => r.km <= 1000));
  add('mg_triple_25', g.rounds.some((r, i) => (ROUND_MULTIPLIERS[i] ?? 1) === 3 && r.points >= PERFECT_POINTS));
  add('mg_double_perfect', perfect >= 2);
  add('mg_right_country_5', full && g.allInRightCountry);

  return MAPGAME_ACHIEVEMENTS.map((a) => a.id).filter((id) => earned.has(id));
}

/** Hardest first, then list order: the order popups show in. */
export function byDifficulty(list: Achievement[]): Achievement[] {
  return [...list].sort((a, b) => b.difficulty - a.difficulty || ORDER.get(a.id)! - ORDER.get(b.id)!);
}

async function loadUnlocked(): Promise<UnlockedAchievement[]> {
  try {
    const raw = await AsyncStorage.getItem(ACHIEVEMENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as { unlocked?: UnlockedAchievement[] }) : null;
    return Array.isArray(parsed?.unlocked) ? parsed!.unlocked : [];
  } catch (e) {
    console.warn('mapgame: could not load achievements', e);
    return [];
  }
}

/** Every unlocked achievement in the final list, with when. */
export async function getUnlockedAchievements(): Promise<(Achievement & { unlockedAt: string })[]> {
  const unlocked = await loadUnlocked();
  return unlocked
    .map((u) => {
      const a = BY_ID.get(u.id);
      return a ? { ...a, unlockedAt: u.unlockedAt } : null;
    })
    .filter((a): a is Achievement & { unlockedAt: string } => a !== null);
}

/** Save these ids as unlocked now; returns the ones that were new. */
async function unlock(ids: string[]): Promise<Achievement[]> {
  const unlocked = await loadUnlocked();
  const have = new Set(unlocked.map((u) => u.id));
  const fresh = ids.filter((id) => !have.has(id) && BY_ID.has(id));
  if (fresh.length === 0) return [];
  const now = new Date().toISOString();
  try {
    await AsyncStorage.setItem(
      ACHIEVEMENTS_KEY,
      JSON.stringify({ unlocked: [...unlocked, ...fresh.map((id) => ({ id, unlockedAt: now }))] }),
    );
  } catch (e) {
    console.warn('mapgame: could not save achievements', e);
  }
  return fresh.map((id) => BY_ID.get(id)!);
}

export interface GameUnlocks {
  /** Up to MAX_POPUPS_PER_GAME, hardest first: show these as popups. */
  popups: Achievement[];
  /** Also unlocked by this game, without a popup ("+N more achievements"). */
  quiet: Achievement[];
}

/** Unlock what this game earned; split into popups (at most 2, hardest first) and quiet ones. */
export async function checkGameAchievements(g: FinishedGame): Promise<GameUnlocks> {
  const fresh = byDifficulty(await unlock(achievementsEarned(g)));
  return { popups: fresh.slice(0, MAX_POPUPS_PER_GAME), quiet: fresh.slice(MAX_POPUPS_PER_GAME) };
}

/**
 * Unlock, with no popups, everything the saved stats already earn: for
 * players who played before this list existed (plan 11.2 "unlocking on
 * update"). Safe to call on every menu load; it only adds.
 */
export async function syncAchievementsFromStats(stats: MapGameStats): Promise<void> {
  await unlock(achievementsFromStats(stats));
}
