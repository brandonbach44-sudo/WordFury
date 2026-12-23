// The one pop-up for Sudoku and Crossword, which ship in the same update
// (CROSSWORD_PLAN.md 11.2): one pop-up for both, never two in a row. The same
// rule as the map game's (src/mapgame/utils/announce.ts): once per device, to
// players who played before this build, never to a new install. It has its
// own storage key, so testers who saw the earlier Sudoku-only pop-up see this
// one too.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { INSTALLED_VERSION_KEY, PLAYED_BEFORE_KEYS } from '../mapgame/utils/announce';

export const NEW_GAMES_ANNOUNCE_KEY = 'newgames_sudoku_crossword_announce_v1';

/** The map game's own keys count as having played before, too. */
const PLAYED_KEYS: readonly string[] = [...PLAYED_BEFORE_KEYS, 'mapgame_stats_v1', 'mapgame_daily_history_v1'];

export const NEW_GAMES_ANNOUNCEMENT = {
  title: 'Two new games',
  message: 'Two new games: Sudoku and Crossword. A fresh puzzle in each, every day.',
  confirmText: 'Take a look',
  cancelText: 'Later',
};

/** Pure: show it only if it was never decided, the player played before, and this is not the version they installed. */
export function shouldAnnounceNewGames(
  decided: boolean,
  playedBefore: boolean,
  installedVersion: string | null,
  appVersion: string,
): boolean {
  return !decided && playedBefore && installedVersion !== appVersion;
}

/**
 * Decide once per device whether to announce the two games. The decision is
 * saved at once either way, so it can never show twice. Call it after the
 * map game's announcement, which records the version an install began on.
 */
export async function takeNewGamesAnnouncement(appVersion: string): Promise<boolean> {
  try {
    const [decided, installed, ...played] = await Promise.all([
      AsyncStorage.getItem(NEW_GAMES_ANNOUNCE_KEY),
      AsyncStorage.getItem(INSTALLED_VERSION_KEY),
      ...PLAYED_KEYS.map((k) => AsyncStorage.getItem(k)),
    ]);
    if (decided) return false;
    const show = shouldAnnounceNewGames(false, played.some((v) => v !== null), installed, appVersion);
    await AsyncStorage.setItem(NEW_GAMES_ANNOUNCE_KEY, show ? 'shown' : 'skipped');
    return show;
  } catch {
    return false;
  }
}
