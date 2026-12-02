// Hex Hive's play screen (daily and Quick Play share one handleSubmit) sends a
// miss to recordRejectedWord only when checkGuess says 'not_a_word'. These
// pin which misses get that status: a word with the right letters, the center
// letter and 4+ letters that is not in the dictionary. Breaking the game's own
// rules (too short, no center letter, letters not in the hive) is not a
// dictionary gap and must never be reported.
import { checkGuess } from '../validator';
import { isPlausibleReport } from '../../../shared/wordReports';

const HIVE = { letters: ['a', 'e', 'f', 'l', 'o', 'p', 'r'], center: 'o', wordCount: 0 };

describe('Hex Hive misses and reporting', () => {
  it('a plausible non-word using the hive is not_a_word and plausible to report', () => {
    expect(checkGuess('florp', HIVE, new Set()).status).toBe('not_a_word');
    expect(checkGuess('FLORP', HIVE, new Set()).status).toBe('not_a_word');
    expect(isPlausibleReport('florp')).toBe(true);
  });

  it('missing the center letter is missing_center, even when it is not a word', () => {
    expect(checkGuess('flarp', HIVE, new Set()).status).toBe('missing_center');
  });

  it('letters outside the hive are invalid_letters', () => {
    expect(checkGuess('florb', HIVE, new Set()).status).toBe('invalid_letters');
  });

  it('three letters or fewer is too_short', () => {
    expect(checkGuess('fop', HIVE, new Set()).status).toBe('too_short');
  });

  it('a real word is valid, and already_found once found', () => {
    expect(checkGuess('roof', HIVE, new Set()).status).toBe('valid');
    expect(checkGuess('roof', HIVE, new Set(['roof'])).status).toBe('already_found');
  });
});
