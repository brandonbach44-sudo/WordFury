// What happens when a map game ends: stats and history, and for the daily
// the Game Center board (plan 7.2) and the cross-game follow-ups the other
// games do after a daily (reminder refresh, review prompt, reminder opt-in).
import { submitDaily } from '../../shared/leaderboards/submit';
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { MapGameStats, RoundResult, gameTotal, recordFinishedGame } from './storage';
import { Achievement, GameUnlocks, checkGameAchievements } from './achievements';
import { isNearCountry } from './countryLookup';
import type { City } from './generator';
import { loadCountryMap } from '../globe/countryMap';

export interface FinishOutcome {
  before: MapGameStats;
  after: MapGameStats;
  /** False when this daily date was already recorded (a reopened finished daily). */
  firstTime: boolean;
  /** Achievements this game unlocked to show as popups (at most 2, hardest first). */
  newAchievements: Achievement[];
  /** Also unlocked by this game, without a popup ("+N more achievements"). */
  quietAchievements: Achievement[];
}

const NONE: GameUnlocks = { popups: [], quiet: [] };

/** Per round: the pin is inside, or within 3 pixels of, its city's country (plan 4.9). */
async function pinsInRightCountry(rounds: RoundResult[], cities: City[]): Promise<boolean[]> {
  try {
    const map = await loadCountryMap();
    return rounds.map((r, i) => {
      const mapId = cities[i]?.mapId;
      return mapId != null && isNearCountry(map, r.pin.lat, r.pin.lng, mapId);
    });
  } catch {
    return rounds.map(() => false);
  }
}

async function achievementsFor(
  mode: 'daily' | 'practice',
  rounds: RoundResult[],
  cities: City[],
  after: MapGameStats,
  rightCountry: boolean[],
): Promise<GameUnlocks> {
  try {
    const allInRightCountry = rounds.length > 0 && rightCountry.every(Boolean);
    return await checkGameAchievements({ mode, rounds, cities, stats: after, allInRightCountry });
  } catch (e) {
    console.warn('mapgame: achievements check failed', e);
    return NONE;
  }
}

export async function finishDaily(rounds: RoundResult[], cities: City[], dateISO: string): Promise<FinishOutcome> {
  const rightCountry = await pinsInRightCountry(rounds, cities);
  const { before, after } = await recordFinishedGame('daily', rounds, dateISO, rightCountry);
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
  const unlocks = firstTime ? await achievementsFor('daily', rounds, cities, after, rightCountry) : NONE;
  return { before, after, firstTime, newAchievements: unlocks.popups, quietAchievements: unlocks.quiet };
}

export async function finishQuickPlay(rounds: RoundResult[], cities: City[]): Promise<FinishOutcome> {
  const rightCountry = await pinsInRightCountry(rounds, cities);
  const { before, after } = await recordFinishedGame('practice', rounds, undefined, rightCountry);
  const unlocks = await achievementsFor('practice', rounds, cities, after, rightCountry);
  return { before, after, firstTime: true, newAchievements: unlocks.popups, quietAchievements: unlocks.quiet };
}
