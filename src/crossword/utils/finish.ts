// What happens when a crossword daily ends: stats and history, and the
// cross-game follow-ups the other games do after a daily (reminder refresh,
// review prompt, reminder opt-in).
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { CrosswordStats, GameResult, recordFinishedGame } from './storage';

export interface FinishOutcome {
  before: CrosswordStats;
  after: CrosswordStats;
  /** False when this date was already recorded. */
  firstTime: boolean;
}

export async function finishDaily(r: GameResult): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame(r);
  const firstTime = before.daily.lastPlayedDate !== r.dateISO;
  if (firstTime) {
    const streak = after.daily.currentStreak;
    maybeRequestReview(streak);
    maybeFlagReminderOptIn(streak);
  }
  syncDailyReminder();
  return { before, after, firstTime };
}
