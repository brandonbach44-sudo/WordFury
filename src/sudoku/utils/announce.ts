// The one-time "new game" pop-up for Sudoku (SUDOKU_PLAN.md 11.3), the same
// rule as the map game's (src/mapgame/utils/announce.ts): once per device, to
// players who played before this build, never to a new install.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { INSTALLED_VERSION_KEY, PLAYED_BEFORE_KEYS } from '../../mapgame/utils/announce';

export const SUDOKU_ANNOUNCE_KEY = 'sudoku_announce_v1';

/** The map game's own keys count as having played before, too. */
const PLAYED_KEYS: readonly string[] = [...PLAYED_BEFORE_KEYS, 'mapgame_stats_v1', 'mapgame_daily_history_v1'];

export const SUDOKU_ANNOUNCEMENT = {
  title: 'New game: Sudoku',
  message:
    'The classic, Word Fury style. A new puzzle every day, the same Medium puzzle for everyone, with a daily leaderboard and streaks.',
  confirmText: 'Play now',
  cancelText: 'Later',
};

/**
 * Decide once per device whether to announce Sudoku. The decision is saved
 * at once either way, so it can never show twice. An install that began on
 * this version (recorded by the map game's announcement) never sees it.
 */
export async function takeSudokuAnnouncement(appVersion: string): Promise<boolean> {
  try {
    const [decided, installed, ...played] = await Promise.all([
      AsyncStorage.getItem(SUDOKU_ANNOUNCE_KEY),
      AsyncStorage.getItem(INSTALLED_VERSION_KEY),
      ...PLAYED_KEYS.map((k) => AsyncStorage.getItem(k)),
    ]);
    if (decided) return false;
    const playedBefore = played.some((v) => v !== null) && installed !== appVersion;
    await AsyncStorage.setItem(SUDOKU_ANNOUNCE_KEY, playedBefore ? 'shown' : 'skipped-new-install');
    return playedBefore;
  } catch {
    return false;
  }
}
