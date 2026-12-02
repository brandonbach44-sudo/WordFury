import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearWordReports, loadPendingReports } from '../wordReports';

const KEY = 'wordfury_word_reports_v1';

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('pending word reports', () => {
  it('are always offered, even from a store the old once-a-day prompt marked as offered today', async () => {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({
        reports: [{ word: 'FLORP', gameId: 'hexhive', dateISO: '2026-12-02' }],
        lastOfferedDateISO: '2099-01-01',
      }),
    );
    expect((await loadPendingReports()).map((r) => r.word)).toEqual(['FLORP']);
  });

  it('are cleared by a send', async () => {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ reports: [{ word: 'FLORP', gameId: 'hexhive', dateISO: '2026-12-02' }] }),
    );
    await clearWordReports();
    expect(await loadPendingReports()).toEqual([]);
  });

  it('start empty', async () => {
    expect(await loadPendingReports()).toEqual([]);
  });
});
