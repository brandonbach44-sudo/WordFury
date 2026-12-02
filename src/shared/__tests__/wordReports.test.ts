import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearWordReports,
  dismissReportPrompt,
  loadPendingReports,
  loadReportsToOffer,
  recordRejectedWord,
  subscribeWordReports,
} from '../wordReports';
import { SUGGEST_WORD_PREFILL, suggestWordMessage } from '../SuggestWordLink';

jest.mock('../../../FeedbackForm', () => () => null);

const words = (list: { word: string }[]) => list.map((r) => r.word);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('word reports', () => {
  it('records plausible rejected words once and skips noise', async () => {
    await recordRejectedWord('hexhive', 'florp');
    await recordRejectedWord('hexhive', 'FLORP');
    await recordRejectedWord('hexhive', 'cat');
    await recordRejectedWord('hexhive', 'zzzk');
    expect(words(await loadPendingReports())).toEqual(['FLORP']);
  });

  it('shows on every screen while words are pending, with no once-a-day limit', async () => {
    await recordRejectedWord('hexhive', 'florp');
    expect(words(await loadReportsToOffer('hexhive'))).toEqual(['FLORP']);
    expect(words(await loadReportsToOffer('wordgrid'))).toEqual(['FLORP']);
    expect(words(await loadReportsToOffer('home'))).toEqual(['FLORP']);
  });

  it('dismissing hides it on that screen only', async () => {
    await recordRejectedWord('hexhive', 'florp');
    await dismissReportPrompt('hexhive');
    expect(await loadReportsToOffer('hexhive')).toEqual([]);
    expect(words(await loadReportsToOffer('home'))).toEqual(['FLORP']);
    expect(words(await loadReportsToOffer('anagrams'))).toEqual(['FLORP']);
  });

  it('a new rejected word in another game brings it back where it was dismissed', async () => {
    await recordRejectedWord('hexhive', 'florp');
    await dismissReportPrompt('hexhive');
    await dismissReportPrompt('home');
    await recordRejectedWord('wordgrid', 'grumbo');
    expect(words(await loadReportsToOffer('wordgrid'))).toEqual(['FLORP', 'GRUMBO']);
    expect(words(await loadReportsToOffer('hexhive'))).toEqual(['FLORP', 'GRUMBO']);
    expect(words(await loadReportsToOffer('home'))).toEqual(['FLORP', 'GRUMBO']);
  });

  it('a repeat of a word already pending does not bring it back', async () => {
    await recordRejectedWord('hexhive', 'florp');
    await dismissReportPrompt('hexhive');
    await recordRejectedWord('hexhive', 'florp');
    expect(await loadReportsToOffer('hexhive')).toEqual([]);
  });

  it('a send clears the words everywhere', async () => {
    await recordRejectedWord('hexhive', 'florp');
    await dismissReportPrompt('home');
    await clearWordReports();
    expect(await loadPendingReports()).toEqual([]);
    expect(await loadReportsToOffer('hexhive')).toEqual([]);
    // The next new word shows everywhere again, home included.
    await recordRejectedWord('wordladder', 'blime');
    expect(words(await loadReportsToOffer('home'))).toEqual(['BLIME']);
  });

  it('ignores the old once-a-day flag from stores written before 1.2.0', async () => {
    await AsyncStorage.setItem(
      'wordfury_word_reports_v1',
      JSON.stringify({
        reports: [{ word: 'FLORP', gameId: 'hexhive', dateISO: '2026-12-01' }],
        lastOfferedDateISO: '2099-01-01',
      }),
    );
    expect(words(await loadReportsToOffer('hexhive'))).toEqual(['FLORP']);
  });

  it('tells subscribers about changes', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeWordReports(listener);
    await recordRejectedWord('hexhive', 'florp');
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    await clearWordReports();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('Suggest a word prefill', () => {
  it('uses the plain sentence when nothing is pending', () => {
    expect(suggestWordMessage([])).toBe(SUGGEST_WORD_PREFILL);
    expect(SUGGEST_WORD_PREFILL).toBe('Words I think should be accepted: ');
  });

  it('lists pending words by game when there are some', () => {
    const msg = suggestWordMessage([
      { word: 'FLORP', gameId: 'hexhive', dateISO: '2026-12-02' },
      { word: 'GRUMBO', gameId: 'wordgrid', dateISO: '2026-12-02' },
    ]);
    expect(msg).toContain('Hex Hive: FLORP');
    expect(msg).toContain('Word Grid: GRUMBO');
  });
});
