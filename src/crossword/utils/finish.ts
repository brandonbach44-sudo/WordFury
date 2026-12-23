// What happens when a crossword daily ends: stats and history, the Game
// Center board and Fury points (CROSSWORD_PLAN.md 8), and the cross-game
// follow-ups the other games do after a daily (reminder refresh, review
// prompt, reminder opt-in).
import { submitDaily } from '../../shared/leaderboards/submit';
import { recordFinish } from '../../shared/leaderboards/ledger';
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { REAL_ATTEMPT_MAX_ASSISTS } from '../engine/scoring';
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
    if (r.solved && r.finalSeconds !== null && !r.rerun) {
      // Records the Fury finish (real with 3 assists or fewer) even when
      // signed out, and posts the time to wf.daily.crossword.
      submitDaily('crossword', { finalSeconds: r.finalSeconds, assists: r.assists }, r.dateISO);
    } else {
      // A reveal or a rerun finishes the day (streak, Today card, Perfect
      // Day) and earns finishing points, but is never posted (plan 6.1, 8).
      // A rerun solve with 3 assists or fewer is still a real attempt.
      recordFinish('crossword', r.dateISO, r.solved && r.finalSeconds !== null && r.assists <= REAL_ATTEMPT_MAX_ASSISTS).catch(() => {});
    }
    const streak = after.daily.currentStreak;
    maybeRequestReview(streak);
    maybeFlagReminderOptIn(streak);
  }
  syncDailyReminder();
  return { before, after, firstTime };
}
