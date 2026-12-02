// ADDED_WORDS (src/shared/addedWords.ts): words approved from player reports.
// They must be accepted by every game that uses the shared dictionary, and
// must never change which daily puzzle a date gets.
import { ADDED_WORDS } from '../addedWords';
import { BASE_WORDS, VALID_WORDS } from '../words';
import { PROFANITY_BLOCKLIST } from '../profanityBlocklist';

/** Made-up words, so the tests never depend on what the real list holds. */
const FAKE_ADDED = ['brait', 'florp'];

// Every three-letter string not already a word: enough to make almost any
// letter set "playable", so any leak of added words into Wordsmith's daily
// letter check would move its dailies.
function everyMissingThreeLetterString(): string[] {
  const out: string[] = [];
  const a = 'abcdefghijklmnopqrstuvwxyz';
  for (const x of a) for (const y of a) for (const z of a) {
    const w = x + y + z;
    if (!BASE_WORDS.has(w)) out.push(w);
  }
  return out;
}

type Games = {
  words: typeof import('../words');
  wordgridValidator: typeof import('../../wordgrid/utils/validator');
  wordgridDaily: typeof import('../../wordgrid/utils/dailyChallenge');
  hexGenerator: typeof import('../../hexhive/utils/generator');
  hexValidator: typeof import('../../hexhive/utils/validator');
  wordFinder: typeof import('../../wordbuilder/utils/wordFinder');
  dailyLetters: typeof import('../../wordbuilder/utils/dailyLetters');
  ladderGraph: typeof import('../../wordladder/utils/wordGraph');
  ladderGenerator: typeof import('../../wordladder/utils/generator');
  anagrams: typeof import('../../anagrams/utils/generator');
};

/** Loads the games' modules fresh, with ADDED_WORDS replaced by `added`. */
function loadGamesWith(added: readonly string[]): Games {
  let games!: Games;
  jest.isolateModules(() => {
    jest.doMock('../addedWords', () => ({ ADDED_WORDS: added }));
    // A fresh copy of each module per call needs require, not import.
    /* eslint-disable @typescript-eslint/no-require-imports */
    games = {
      words: require('../words'),
      wordgridValidator: require('../../wordgrid/utils/validator'),
      wordgridDaily: require('../../wordgrid/utils/dailyChallenge'),
      hexGenerator: require('../../hexhive/utils/generator'),
      hexValidator: require('../../hexhive/utils/validator'),
      wordFinder: require('../../wordbuilder/utils/wordFinder'),
      dailyLetters: require('../../wordbuilder/utils/dailyLetters'),
      ladderGraph: require('../../wordladder/utils/wordGraph'),
      ladderGenerator: require('../../wordladder/utils/generator'),
      anagrams: require('../../anagrams/utils/generator'),
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  jest.dontMock('../addedWords');
  return games;
}

const HIVE = { letters: ['a', 'e', 'f', 'l', 'o', 'p', 'r'], center: 'o', wordCount: 0 };

describe('ADDED_WORDS format', () => {
  it('holds lowercase letters only, no repeats, nothing already in the main list, no profanity', () => {
    expect(ADDED_WORDS.every((w) => /^[a-z]{3,}$/.test(w))).toBe(true);
    expect(new Set(ADDED_WORDS).size).toBe(ADDED_WORDS.length);
    expect(ADDED_WORDS.filter((w) => BASE_WORDS.has(w))).toEqual([]);
    expect(ADDED_WORDS.filter((w) => PROFANITY_BLOCKLIST.has(w))).toEqual([]);
  });

  it('is part of VALID_WORDS', () => {
    expect(ADDED_WORDS.every((w) => VALID_WORDS.has(w))).toBe(true);
  });
});

describe('an added word is accepted in each game', () => {
  const without = loadGamesWith([]);
  const withAdded = loadGamesWith(FAKE_ADDED);

  it('is in VALID_WORDS but not BASE_WORDS', () => {
    expect(without.words.VALID_WORDS.has('florp')).toBe(false);
    expect(withAdded.words.VALID_WORDS.has('florp')).toBe(true);
    expect(withAdded.words.BASE_WORDS.has('florp')).toBe(false);
  });

  it('Word Grid', () => {
    expect(without.wordgridValidator.isValidWord('FLORP')).toBe(false);
    expect(withAdded.wordgridValidator.isValidWord('FLORP')).toBe(true);
  });

  it('Hex Hive: accepted, and counted in the word total and max score the ranks use', () => {
    expect(without.hexValidator.checkGuess('florp', HIVE, new Set()).status).toBe('not_a_word');
    expect(withAdded.hexValidator.checkGuess('florp', HIVE, new Set())).toEqual({ status: 'valid', isPangram: false });

    const before = without.hexGenerator.getPuzzleSolution(HIVE);
    const after = withAdded.hexGenerator.getPuzzleSolution(HIVE);
    expect(before.words).not.toContain('florp');
    expect(after.words).toContain('florp');
    expect(after.words).toHaveLength(before.words.length + 1);
    expect(after.maxScore).toBe(before.maxScore + 5);
  });

  it('Wordsmith: accepted and listed among the possible words', () => {
    // app/wordbuilder/index.tsx accepts a word with VALID_WORDS.has.
    expect(withAdded.words.VALID_WORDS.has('florp')).toBe(true);
    const letters = ['F', 'L', 'O', 'R', 'P', 'E'];
    expect(without.wordFinder.findAllPossibleWords(letters).map((w) => w.word)).not.toContain('FLORP');
    expect(withAdded.wordFinder.findAllPossibleWords(letters).map((w) => w.word)).toContain('FLORP');
  });

  it('Word Ladder: accepted as a move', () => {
    expect(without.ladderGraph.isValidWord('brait')).toBe(false);
    expect(withAdded.ladderGraph.isValidWord('brait')).toBe(true);
    expect(withAdded.ladderGraph.getNeighbors('braid')).toContain('brait');
  });

  it('Anagrams', () => {
    expect(without.anagrams.isValidAnagramGuess('florp', ['P', 'R', 'O', 'L', 'F'])).toBe(false);
    expect(withAdded.anagrams.isValidAnagramGuess('florp', ['P', 'R', 'O', 'L', 'F'])).toBe(true);
  });
});

describe('added words never change a daily puzzle', () => {
  it('today and the next 30 days are identical with and without them', () => {
    const without = loadGamesWith([]);
    const withAdded = loadGamesWith([...FAKE_ADDED, ...everyMissingThreeLetterString()]);
    // Sanity: the big list really would make Wordsmith letter sets playable.
    expect(withAdded.words.VALID_WORDS.size).toBeGreaterThan(without.words.VALID_WORDS.size + 10000);

    const today = new Date();
    for (let i = 0; i <= 30; i++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
      const daily = (g: Games) => ({
        wordsmith: g.dailyLetters.generateDailyLetters(date),
        hexhive: g.hexGenerator.getDailyPuzzle(date),
        wordladder: g.ladderGenerator.generateDailyLadder(date),
        wordgrid: g.wordgridDaily.generateDailyGrid(date),
        anagrams: g.anagrams.generateDailyAnagrams(date).rounds.map((r) => r.word),
      });
      expect({ day: i, ...daily(withAdded) }).toEqual({ day: i, ...daily(without) });
    }
  });

  // Wordsmith is the one daily the dictionary can move: it retries letter
  // sets until one is playable, about 25 times in three years. Few of those
  // fall in any 31-day window, so check three years of Wordsmith dailies.
  it('Wordsmith letters are identical for the next three years', () => {
    const without = loadGamesWith([]);
    const withAdded = loadGamesWith([...FAKE_ADDED, ...everyMissingThreeLetterString()]);
    const today = new Date();
    const differ: number[] = [];
    for (let i = 0; i < 365 * 3; i++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
      const a = without.dailyLetters.generateDailyLetters(date).join('');
      const b = withAdded.dailyLetters.generateDailyLetters(date).join('');
      if (a !== b) differ.push(i);
    }
    expect(differ).toEqual([]);
  });
});
