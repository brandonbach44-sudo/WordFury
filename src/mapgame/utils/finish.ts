// What happens when a map game ends: stats and history, and for the daily
// the Game Center board (plan 7.2) and the cross-game follow-ups the other
// games do after a daily (reminder refresh, review prompt, reminder opt-in).
import { submitDaily } from '../../shared/leaderboards/submit';
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { MapGameStats, RoundResult, gameTotal, recordFinishedGame } from './storage';
import { Achievement, checkGameAchievements } from './achievements';
import { isNearCountry } from './countryLookup';
import type { City } from './generator';
import { loadCountryMap } from '../globe/countryMap';

export interface FinishOutcome {
  before: MapGameStats;
  after: MapGameStats;
  /** False when this daily date was already recorded (a reopened finished daily). */
  firstTime: boolean;
  /** Achievements this game unlocked, for the popup. */
  newAchievements: Achievement[];
}

/** Every pin inside, or within 3 pixels of, its city's country (plan 4.9). */
async function allPinsInRightCountry(rounds: RoundResult[], cities: City[]): Promise<boolean> {
  try {
    const map = await loadCountryMap();
    return rounds.every((r, i) => {
      const mapId = cities[i]?.mapId;
      return mapId != null && isNearCountry(map, r.pin.lat, r.pin.lng, mapId);
    });
  } catch {
    return false;
  }
}

async function achievementsFor(
  mode: 'daily' | 'practice',
  rounds: RoundResult[],
  cities: City[],
  after: MapGameStats,
): Promise<Achievement[]> {
  try {
    const allInRightCountry = await allPinsInRightCountry(rounds, cities);
    return await checkGameAchievements({ mode, rounds, cities, stats: after, allInRightCountry });
  } catch (e) {
    console.warn('mapgame: achievements check failed', e);
    return [];
  }
}

export async function finishDaily(rounds: RoundResult[], cities: City[], dateISO: string): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame('daily', rounds, dateISO);
  const firstTime = before.daily.lastPlayedDate !== dateISO;
  if (firstTime) {
    // Records the Fury finish (real at 250+) even when signed out, and posts
    // the score to wf.daily.mapgame when Game Center is available.
    submitDaily('mapgame', { score: gameTotal(rounds) }, dateISO);
    const streak = after.daily.currentStreak;
    maybeRequestReview(streak);
    maybeFlagReminderOptIn(streak);
  }
  syncDailyReminder();
  const newAchievements = firstTime ? await achievementsFor('daily', rounds, cities, after) : [];
  return { before, after, firstTime, newAchievements };
}

export async function finishQuickPlay(rounds: RoundResult[], cities: City[]): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame('practice', rounds);
  const newAchievements = await achievementsFor('practice', rounds, cities, after);
  return { before, after, firstTime: true, newAchievements };
}
