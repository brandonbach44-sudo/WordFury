// Map game achievements (plan 7.4). A FIRST DRAFT for Brandon to edit: the
// list, names and descriptions are placeholders in Word Fury's voice.
// Follows src/hexhive/utils/achievements.ts: an id per achievement, the
// unlocked ids stored with their date, and checks that return only what is
// newly unlocked, for the popup. The rules are a pure function so they can
// be tested.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { City } from './generator';
import { MapGameStats, PERFECT_POINTS, RoundResult, gameTotal } from './storage';
import { ROUND_MULTIPLIERS } from './scoring';

const ACHIEVEMENTS_KEY = 'mapgame_achievements_v1';

export type MapGameAchievementCategory = 'milestone' | 'volume' | 'streak' | 'skill' | 'daily' | 'practice';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: MapGameAchievementCategory;
}

export interface UnlockedAchievement {
  id: string;
  unlockedAt: string;
}

export const MAPGAME_ACHIEVEMENTS: readonly Achievement[] = [
  // Milestones
  { id: 'mg_first_daily', name: 'First Daily', description: 'Finish your first Map Game daily', category: 'milestone' },
  { id: 'mg_first_quick', name: 'Warm-Up Lap', description: 'Finish your first Quick Play game', category: 'milestone' },
  { id: 'mg_first_perfect', name: 'Bullseye', description: 'Score a perfect pin (100 points)', category: 'milestone' },
  { id: 'mg_first_900', name: 'Cartographer', description: 'Score 900 or more in one game', category: 'milestone' },
  { id: 'mg_first_1000', name: 'Flawless Atlas', description: 'Score a perfect 1,000', category: 'milestone' },
  // Volume
  { id: 'mg_daily_10', name: 'Regular Traveler', description: 'Finish 10 dailies', category: 'daily' },
  { id: 'mg_daily_50', name: 'Frequent Flyer', description: 'Finish 50 dailies', category: 'daily' },
  { id: 'mg_daily_100', name: 'World Citizen', description: 'Finish 100 dailies', category: 'daily' },
  { id: 'mg_quick_25', name: 'Explorer', description: 'Finish 25 Quick Play games', category: 'practice' },
  { id: 'mg_quick_100', name: 'Globetrotter', description: 'Finish 100 Quick Play games', category: 'practice' },
  { id: 'mg_quick_500', name: 'Atlas Master', description: 'Finish 500 Quick Play games', category: 'practice' },
  { id: 'mg_perfect_10', name: 'Sharpshooter', description: 'Score 10 perfect pins', category: 'volume' },
  { id: 'mg_perfect_50', name: 'Eagle Eye', description: 'Score 50 perfect pins', category: 'volume' },
  { id: 'mg_perfect_100', name: 'Pinpoint Legend', description: 'Score 100 perfect pins', category: 'volume' },
  // Streaks
  { id: 'mg_streak_3', name: 'Three-Day Trip', description: 'Reach a 3-day daily streak', category: 'streak' },
  { id: 'mg_streak_7', name: 'Week Abroad', description: 'Reach a 7-day daily streak', category: 'streak' },
  { id: 'mg_streak_30', name: 'Month on the Map', description: 'Reach a 30-day daily streak', category: 'streak' },
  { id: 'mg_streak_100', name: 'Hundred-Day Voyage', description: 'Reach a 100-day daily streak', category: 'streak' },
  // Skill
  { id: 'mg_all_500', name: 'Never Lost', description: 'Pin every round of a game within 500 km', category: 'skill' },
  { id: 'mg_triple_25', name: 'Long Shot', description: 'Pin a x3 round within 25 km', category: 'skill' },
  {
    id: 'mg_right_country_5',
    name: 'Border Patrol',
    description: 'Pin inside the right country on all 5 rounds',
    category: 'skill',
  },
  { id: 'mg_five_continents', name: 'World Tour', description: 'Play a game whose cities span 5 continents', category: 'skill' },
  // Quick Play
  { id: 'mg_quick_800_x3', name: 'Hot Streak', description: 'Score over 800 in 3 Quick Play games in a row', category: 'practice' },
];

const BY_ID = new Map(MAPGAME_ACHIEVEMENTS.map((a) => [a.id, a]));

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
  const earned: string[] = [];
  const add = (id: string, ok: boolean) => ok && earned.push(id);
  const score = gameTotal(g.rounds);
  const d = g.stats.daily;
  const q = g.stats.quickplay;
  const perfectPins = d.perfectPins + q.perfectPins;

  add('mg_first_daily', d.gamesPlayed >= 1);
  add('mg_first_quick', q.gamesPlayed >= 1);
  add('mg_first_perfect', perfectPins >= 1);
  add('mg_first_900', d.gamesOver900 + q.gamesOver900 >= 1);
  add('mg_first_1000', score >= 1000 || d.bestScore >= 1000 || q.bestScore >= 1000);

  add('mg_daily_10', d.gamesPlayed >= 10);
  add('mg_daily_50', d.gamesPlayed >= 50);
  add('mg_daily_100', d.gamesPlayed >= 100);
  add('mg_quick_25', q.gamesPlayed >= 25);
  add('mg_quick_100', q.gamesPlayed >= 100);
  add('mg_quick_500', q.gamesPlayed >= 500);
  add('mg_perfect_10', perfectPins >= 10);
  add('mg_perfect_50', perfectPins >= 50);
  add('mg_perfect_100', perfectPins >= 100);

  add('mg_streak_3', d.bestStreak >= 3);
  add('mg_streak_7', d.bestStreak >= 7);
  add('mg_streak_30', d.bestStreak >= 30);
  add('mg_streak_100', d.bestStreak >= 100);

  const full = g.rounds.length >= ROUND_MULTIPLIERS.length;
  add('mg_all_500', full && g.rounds.every((r) => r.km <= 500));
  add('mg_triple_25', g.rounds.some((r, i) => (ROUND_MULTIPLIERS[i] ?? 1) === 3 && r.points >= PERFECT_POINTS));
  add('mg_right_country_5', full && g.allInRightCountry);
  add('mg_five_continents', new Set(g.cities.map((c) => c.continent)).size >= 5);
  add('mg_quick_800_x3', q.bestOver800Run >= 3);
  return earned;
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

/** Every unlocked achievement, with when. */
export async function getUnlockedAchievements(): Promise<(Achievement & { unlockedAt: string })[]> {
  const unlocked = await loadUnlocked();
  return unlocked
    .map((u) => {
      const a = BY_ID.get(u.id);
      return a ? { ...a, unlockedAt: u.unlockedAt } : null;
    })
    .filter((a): a is Achievement & { unlockedAt: string } => a !== null);
}

/** Unlock what this game earned; returns only the newly unlocked ones (for the popup). */
export async function checkGameAchievements(g: FinishedGame): Promise<Achievement[]> {
  const unlocked = await loadUnlocked();
  const have = new Set(unlocked.map((u) => u.id));
  const now = new Date().toISOString();
  const fresh = achievementsEarned(g).filter((id) => !have.has(id));
  if (fresh.length === 0) return [];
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
