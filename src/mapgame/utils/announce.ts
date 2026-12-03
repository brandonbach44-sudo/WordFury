// The one-time "new game" pop-up for existing players (plan 7.5).
//
// Shown once per device, to players who played before this build, never to a
// brand-new install (Brandon's decision). The app has no install tracking
// before this, so "played before" means saved game data exists: keys that
// only appear after someone has played (stats, streaks, histories, the
// cross-game ritual, the intro-seen flag). Keys written on every launch or by
// settings (theme, haptics, motion, reminders, Game Center, migrations, the
// ledger) are deliberately not on the list. This build also starts saving
// the version each install began on, so future announcements can tell new
// and existing players apart directly.

import AsyncStorage from '@react-native-async-storage/async-storage';

export const ANNOUNCE_KEY = 'mapgame_announce_v1';
export const INSTALLED_VERSION_KEY = 'wordfury_installed_version';

/** Keys that only exist once someone has played one of the eight earlier games. */
export const PLAYED_BEFORE_KEYS: readonly string[] = [
  'wordbuilder_stats',
  'wordbuilder_daily',
  'wordsmith_daily_history_v1',
  'wordle_stats_v1',
  'wordle_daily_history_v1',
  'hangman_stats',
  'hangman_daily_challenge_stats',
  'hangman_daily_history_v1',
  'wordgrid_stats',
  'wordgrid_daily_challenge_stats',
  'wordgrid_daily_history_v1',
  'wordsearch_stats',
  'wordsearch_daily_stats',
  'wordsearch_daily_history_v1',
  'game_stats',
  'game_daily_stats',
  'wordladder_stats_v1',
  'wordladder_daily_history_v1',
  'hexhive_stats_v1',
  'hexhive_daily_history_v1',
  'anagrams_stats_v1',
  'anagrams_daily_history_v1',
  'wordfury_daily_ritual_v1',
  'wordfury_intro_seen_v1',
];

export const ANNOUNCEMENT = {
  title: 'New game: Map Fury',
  message: 'Spin the globe and pin the city. Five cities a day, and the closer your pin, the bigger your score.',
  confirmText: 'Play now',
  cancelText: 'Later',
};

/** Pure: show the pop-up only if it has never been decided and the player has played before. */
export function shouldAnnounce(alreadyDecided: boolean, playedBefore: boolean): boolean {
  return !alreadyDecided && playedBefore;
}

/**
 * Decide once per device whether to announce the map game. Marks the
 * decision immediately either way, so the pop-up can never show twice,
 * whichever button is pressed, and a new install never sees it.
 */
export async function takeMapGameAnnouncement(appVersion: string): Promise<boolean> {
  try {
    const [decided, installed, ...played] = await Promise.all([
      AsyncStorage.getItem(ANNOUNCE_KEY),
      AsyncStorage.getItem(INSTALLED_VERSION_KEY),
      ...PLAYED_BEFORE_KEYS.map((k) => AsyncStorage.getItem(k)),
    ]);
    const playedBefore = played.some((v) => v !== null);
    if (!installed) {
      // Saved once. An existing player began on an earlier version we never
      // recorded, so they get "before-" plus this version, never a version
      // they did not install.
      await AsyncStorage.setItem(INSTALLED_VERSION_KEY, playedBefore ? `before-${appVersion}` : appVersion);
    }
    if (decided) return false;
    await AsyncStorage.setItem(ANNOUNCE_KEY, playedBefore ? 'shown' : 'skipped-new-install');
    return shouldAnnounce(false, playedBefore);
  } catch {
    return false;
  }
}
