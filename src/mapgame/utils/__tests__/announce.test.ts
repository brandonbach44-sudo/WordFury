import AsyncStorage from '@react-native-async-storage/async-storage';
import { ANNOUNCE_KEY, INSTALLED_VERSION_KEY, takeMapGameAnnouncement } from '../announce';

describe('map game announcement', () => {
  beforeEach(() => AsyncStorage.clear());

  it('shows once to a player who has played before', async () => {
    await AsyncStorage.setItem('hexhive_stats_v1', '{}');
    expect(await takeMapGameAnnouncement('1.2.0')).toBe(true);
    expect(await takeMapGameAnnouncement('1.2.0')).toBe(false);
    expect(await AsyncStorage.getItem(INSTALLED_VERSION_KEY)).toBe('before-1.2.0');
  });

  it('never shows to a brand-new install, even after it starts playing', async () => {
    expect(await takeMapGameAnnouncement('1.2.0')).toBe(false);
    expect(await AsyncStorage.getItem(ANNOUNCE_KEY)).toBe('skipped-new-install');
    expect(await AsyncStorage.getItem(INSTALLED_VERSION_KEY)).toBe('1.2.0');
    await AsyncStorage.setItem('wordle_stats_v1', '{}');
    expect(await takeMapGameAnnouncement('1.2.0')).toBe(false);
  });

  it('does not count settings as having played', async () => {
    await AsyncStorage.setItem('wordgame_dark_mode', 'true');
    await AsyncStorage.setItem('wordgames_haptics_enabled', 'false');
    await AsyncStorage.setItem('leaderboard_fix_112_v1', '1');
    expect(await takeMapGameAnnouncement('1.2.0')).toBe(false);
  });

  it('keeps the first installed version', async () => {
    await AsyncStorage.setItem(INSTALLED_VERSION_KEY, '1.2.0');
    await takeMapGameAnnouncement('1.3.0');
    expect(await AsyncStorage.getItem(INSTALLED_VERSION_KEY)).toBe('1.2.0');
  });
});
