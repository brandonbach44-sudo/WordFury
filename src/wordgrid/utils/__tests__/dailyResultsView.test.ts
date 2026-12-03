// Word Grid's menu "View Results" shows today's finished Daily from storage,
// never the in-memory round (a Quick Play, or nothing after an app restart).
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildWordGridDailyResultsView,
  loadWordGridDailyResultWords,
  saveWordGridDailyResultWords,
  type DailyWordGridStats,
} from '../dailyChallenge';

const TODAY = '2026-12-03';
const stats = (over: Partial<DailyWordGridStats> = {}): DailyWordGridStats => ({
  lastPlayedDate: TODAY,
  lastScore: 142,
  lastWordsCount: 3,
  streak: 4,
  bestStreak: 9,
  gamesPlayed: 30,
  totalDailyScore: 3000,
  bestDailyScore: 260,
  ...over,
});
const words = [
  { word: 'stone', points: 60 },
  { word: 'notes', points: 50 },
  { word: 'tone', points: 32 },
];

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('Word Grid View Results', () => {
  it("shows today's Daily score, word count and saved words", () => {
    expect(buildWordGridDailyResultsView(stats(), { dateISO: TODAY, foundWords: words }, TODAY)).toEqual({
      score: 142,
      wordsCount: 3,
      foundWords: words,
      streak: 4,
    });
  });

  it('a Daily finished before words were saved: score and count, no word list', () => {
    const view = buildWordGridDailyResultsView(stats(), null, TODAY);
    expect(view).toEqual({ score: 142, wordsCount: 3, foundWords: null, streak: 4 });
  });

  it("ignores words saved on another day", () => {
    const view = buildWordGridDailyResultsView(stats(), { dateISO: '2026-12-02', foundWords: words }, TODAY);
    expect(view?.foundWords).toBeNull();
  });

  it("is null when today's Daily isn't finished", () => {
    expect(buildWordGridDailyResultsView(stats({ lastPlayedDate: '2026-12-02' }), null, TODAY)).toBeNull();
  });

  it('saves and loads the found words', async () => {
    expect(await loadWordGridDailyResultWords()).toBeNull();
    await saveWordGridDailyResultWords({ dateISO: TODAY, foundWords: words });
    expect(await loadWordGridDailyResultWords()).toEqual({ dateISO: TODAY, foundWords: words });
  });
});
