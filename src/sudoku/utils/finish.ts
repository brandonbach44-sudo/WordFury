// What happens when a Sudoku game ends: stats and history, and for the daily
// the Game Center board and Fury points (plan 8), and the cross-game
// follow-ups the other games do after a daily (reminder refresh, review
// prompt, reminder opt-in).
import { submitDaily } from '../../shared/leaderboards/submit';
import { recordFinish } from '../../shared/leaderboards/ledger';
import { maybeFlagReminderOptIn, syncDailyReminder } from '../../shared/dailyReminders';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { GameResult, SudokuStats, recordFinishedGame } from './storage';

export interface FinishOutcome {
  before: SudokuStats;
  after: SudokuStats;
  /** False when this daily date was already recorded. */
  firstTime: boolean;
}

export async function finishDaily(r: GameResult): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame(r);
  const date = r.dateISO!;
  const firstTime = before.daily.lastPlayedDate !== date;
  if (firstTime) {
    if (r.solved && r.finalSeconds !== null) {
      // Records the Fury finish (real with 3 assists or fewer) even when
      // signed out, and posts the time to wf.daily.sudoku.
      submitDaily('sudoku', { finalSeconds: r.finalSeconds, assists: r.assists }, date);
    } else {
      // A reveal finishes the day (streak, Today card, Perfect Day) and earns
      // throwaway Fury points, but has no time and is never posted (plan 8.1).
      recordFinish('sudoku', date, false).catch(() => {});
    }
    const streak = after.daily.currentStreak;
    maybeRequestReview(streak);
    maybeFlagReminderOptIn(streak);
  }
  syncDailyReminder();
  return { before, after, firstTime };
}

export async function finishQuickPlay(r: GameResult): Promise<FinishOutcome> {
  const { before, after } = await recordFinishedGame(r);
  return { before, after, firstTime: true };
}
