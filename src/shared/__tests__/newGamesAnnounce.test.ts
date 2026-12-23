import AsyncStorage from '@react-native-async-storage/async-storage';
import { NEW_GAMES_ANNOUNCEMENT, NEW_GAMES_ANNOUNCE_KEY, shouldAnnounceNewGames, takeNewGamesAnnouncement } from '../newGamesAnnounce';
import { INSTALLED_VERSION_KEY } from '../../mapgame/utils/announce';

describe('the Sudoku and Crossword pop-up', () => {
  beforeEach(() => AsyncStorage.clear());

  it('names both games in one pop-up', () => {
    expect(NEW_GAMES_ANNOUNCEMENT.message).toBe('Two new games: Sudoku and Crossword. A fresh puzzle in each, every day.');
    expect(NEW_GAMES_ANNOUNCEMENT.confirmText).toBe('Take a look');
    expect(NEW_GAMES_ANNOUNCEMENT.cancelText).toBe('Later');
  });

  it('shows once to an existing player, never to a new install', async () => {
    expect(shouldAnnounceNewGames(false, true, 'before-1.3.0', '1.3.0')).toBe(true);
    expect(shouldAnnounceNewGames(false, true, '1.3.0', '1.3.0')).toBe(false);
    expect(shouldAnnounceNewGames(false, false, 'before-1.3.0', '1.3.0')).toBe(false);
    expect(shouldAnnounceNewGames(true, true, 'before-1.3.0', '1.3.0')).toBe(false);

    await AsyncStorage.setItem('wordle_stats_v1', '{}');
    await AsyncStorage.setItem(INSTALLED_VERSION_KEY, 'before-1.3.0');
    expect(await takeNewGamesAnnouncement('1.3.0')).toBe(true);
    expect(await takeNewGamesAnnouncement('1.3.0')).toBe(false);
  });

  it('uses its own key, so a player who saw the Sudoku pop-up still sees it', async () => {
    await AsyncStorage.setItem('sudoku_announce_v1', 'shown');
    await AsyncStorage.setItem('wordle_stats_v1', '{}');
    await AsyncStorage.setItem(INSTALLED_VERSION_KEY, 'before-1.3.0');
    expect(NEW_GAMES_ANNOUNCE_KEY).not.toBe('sudoku_announce_v1');
    expect(await takeNewGamesAnnouncement('1.3.0')).toBe(true);
  });
});
