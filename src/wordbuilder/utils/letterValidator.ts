// Lightweight playability check for generated letter sets.
// Scans the dictionary for words formable from the given letters
// and returns true once MIN_WORDS unique words are found.
// Using the word Set directly rather than findAllPossibleWords
// so we avoid sorting overhead during generation retries.
//
// It reads BASE_WORDS, not VALID_WORDS: this check decides which letters the
// Wordsmith daily gets (generateDailyLetters retries until a set passes), so
// it must not see the words approved from player reports (addedWords.ts).
// Otherwise approving a word could change a date's daily letters, and players
// on different versions would get different dailies. The added words are
// still accepted as answers and listed among the possible words.

import { BASE_WORDS } from '../../shared/words';

const MIN_WORDS = 8; // minimum number of valid words required to accept a letter set

/**
 * Returns true if the letter set can form at least MIN_WORDS valid words.
 * Bails out early once the threshold is met for speed.
 */
export function isPlayable(letters: string[]): boolean {
  const pool = letters.map(l => l.toLowerCase());
  let count = 0;

  for (const word of BASE_WORDS) {
    if (word.length < 3 || word.length > letters.length) continue;

    // Check if word is formable from pool
    const remaining = [...pool];
    let formable = true;
    for (const ch of word) {
      const idx = remaining.indexOf(ch);
      if (idx === -1) { formable = false; break; }
      remaining.splice(idx, 1);
    }

    if (formable) {
      count++;
      if (count >= MIN_WORDS) return true;
    }
  }

  return false;
}
