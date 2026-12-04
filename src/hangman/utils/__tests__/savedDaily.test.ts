// View Puzzle from Hangman's menu View Results rebuilds today's finished
// Daily from its saved stats.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadDailyStats, saveDailyResult, savedDailyDisplayWord } from '../dailyChallenge';

describe('Hangman saved Daily', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('saves the guessed letters with the result', async () => {
    await saveDailyResult('won', 'otter', 1, 30, ['o', 't', 'e', 'r', 'z']);
    expect((await loadDailyStats()).lastGuessedLetters).toEqual(['o', 't', 'e', 'r', 'z']);
  });

  it('stats saved before 1.2.0 load with no guessed letters', async () => {
    await AsyncStorage.setItem('hangman_daily_challenge_stats', JSON.stringify({ lastDailyWord: 'otter' }));
    expect((await loadDailyStats()).lastGuessedLetters).toEqual([]);
  });

  it('shows guessed letters, spaces and punctuation; blanks the rest', () => {
    expect(savedDailyDisplayWord("it's on", ['i', 't', 'o'], false)).toEqual(['i', 't', "'", '_', ' ', 'o', '_']);
  });

  it('an older won Daily with no saved letters shows the whole word', () => {
    expect(savedDailyDisplayWord('otter', [], true)).toEqual(['o', 't', 't', 'e', 'r']);
  });

  it('an older lost Daily with no saved letters leaves the word blank for the reveal', () => {
    expect(savedDailyDisplayWord('otter', [], false)).toEqual(['_', '_', '_', '_', '_']);
  });
});
