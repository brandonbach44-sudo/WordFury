import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createTapCounter,
  loadShowPlayerCounts,
  resetPlayerCountsForTests,
  toggleShowPlayerCounts,
  TOGGLE_TAPS,
} from '../playerCounts';

describe('hidden player count switch', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetPlayerCountsForTests();
  });

  it('is off by default, as on a new install', async () => {
    expect(await loadShowPlayerCounts()).toBe(false);
  });

  it('7 taps within 3 seconds toggle; 6 do not', () => {
    let t = 0;
    const counter = createTapCounter(() => t);
    const results: boolean[] = [];
    for (let i = 0; i < TOGGLE_TAPS; i++) {
      results.push(counter.tap());
      t += 300;
    }
    expect(results.slice(0, 6)).toEqual([false, false, false, false, false, false]);
    expect(results[6]).toBe(true);
  });

  it('slow taps never toggle', () => {
    let t = 0;
    const counter = createTapCounter(() => t);
    for (let i = 0; i < 20; i++) {
      expect(counter.tap()).toBe(false);
      t += 600; // 7 taps take 3.6 s
    }
  });

  it('counts again from zero after a toggle', () => {
    let t = 0;
    const counter = createTapCounter(() => t);
    for (let i = 0; i < TOGGLE_TAPS; i++) counter.tap();
    t += 100;
    expect(counter.tap()).toBe(false);
  });

  it('toggles on, survives a restart, toggles off', async () => {
    expect(await toggleShowPlayerCounts()).toBe(true);
    resetPlayerCountsForTests(); // as if the app was closed and reopened
    expect(await loadShowPlayerCounts()).toBe(true);
    expect(await toggleShowPlayerCounts()).toBe(false);
    resetPlayerCountsForTests();
    expect(await loadShowPlayerCounts()).toBe(false);
  });
});
