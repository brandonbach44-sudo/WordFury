// What happens when a map game ends: stats and history, and for the daily
// the Game Center board (plan 7.2) and the cross-game follow-ups the other
// games do after a daily (reminder refresh, review prompt, reminder opt-in).
import { submitDaily } from '../../shared/leaderboards/submit';
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { MapGameStats, RoundResult, gameTotal, recordFinishedGame } from './storage';

export interface FinishOutcome {
  before: MapGameStats;
  after: MapGameStats;
  /** False when this daily date was already recorded (a reopened finished daily). */
  firstTime: boolean;
}

export async function finishDaily(rounds: RoundResult[], dateISO: string): Promise<FinishOutcome> {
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
  return { before, after, firstTime };
}

export async function finishQuickPlay(rounds: RoundResult[]): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame('practice', rounds);
  return { before, after, firstTime: true };
}
