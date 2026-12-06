import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkAchievements, getUnlockedAchievements, SCORE_THRESHOLDS } from '../achievements';

const game = (score: number) => ({ score, words: [], gamesPlayed: 1, totalWordsFound: 0, totalScore: 0 });
const scoreIds = (list: { id: string }[]) => list.map((a) => a.id).filter((id) => id.startsWith('score_'));

describe('Word Grid score achievements', () => {
  beforeEach(() => AsyncStorage.clear());

  it('use the 1.2.1 thresholds, keeping the original ids', () => {
    expect(SCORE_THRESHOLDS).toEqual([
      [1000, 'score_500'],
      [2000, 'score_1000'],
      [3000, 'score_2000'],
      [5000, 'score_4000'],
      [7500, 'score_6000'],
      [10000, 'score_10000'],
    ]);
  });

  it('a 2,999 round earns only the first two', async () => {
    expect(scoreIds(await checkAchievements(game(2999)))).toEqual(['score_500', 'score_1000']);
  });

  it('keeps an unlock earned under the old thresholds', async () => {
    await AsyncStorage.setItem(
      'wordgrid_achievements',
      JSON.stringify({ unlocked: [{ id: 'score_6000', unlockedAt: '2026-11-01T00:00:00.000Z' }] })
    );
    await checkAchievements(game(1200));
    expect(scoreIds(await getUnlockedAchievements()).sort()).toEqual(['score_500', 'score_6000']);
  });
});
