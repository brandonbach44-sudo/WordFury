// Adding words to src/shared/words.ts must never change a daily puzzle, so
// players on different versions get the same dailies and leaderboards. This
// loads every game with a test word (and, to make any leak show, every
// three-letter string not already a word) added to the dictionary, and checks
// today and the next 30 days of every daily against the real dictionary.
import { VALID_WORDS } from '../words';

const TEST_WORD = 'florp';

function everyMissingThreeLetterString(): string[] {
  const out: string[] = [];
  const a = 'abcdefghijklmnopqrstuvwxyz';
  for (const x of a) for (const y of a) for (const z of a) {
    if (!VALID_WORDS.has(x + y + z)) out.push(x + y + z);
  }
  return out;
}

type Games = {
  words: typeof import('../words');
  hexhive: typeof import('../../hexhive/utils/generator');
  wordladder: typeof import('../../wordladder/utils/generator');
  wordsmith: typeof import('../../wordbuilder/utils/dailyLetters');
  wordgrid: typeof import('../../wordgrid/utils/dailyChallenge');
  anagrams: typeof import('../../anagrams/utils/generator');
};

/** Loads the games fresh, with `extra` added to the shared dictionary. */
function loadGamesWith(extra: string[]): Games {
  let games!: Games;
  jest.isolateModules(() => {
    jest.doMock('../words', () => {
      const actual = jest.requireActual('../words');
      return { ...actual, VALID_WORDS: new Set([...actual.VALID_WORDS, ...extra]) };
    });
    // A fresh copy of each module per call needs require, not import.
    /* eslint-disable @typescript-eslint/no-require-imports */
    games = {
      words: require('../words'),
      hexhive: require('../../hexhive/utils/generator'),
      wordladder: require('../../wordladder/utils/generator'),
      wordsmith: require('../../wordbuilder/utils/dailyLetters'),
      wordgrid: require('../../wordgrid/utils/dailyChallenge'),
      anagrams: require('../../anagrams/utils/generator'),
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  jest.dontMock('../words');
  return games;
}

function daily(g: Games, date: Date) {
  const hive = g.hexhive.getDailyPuzzle(date);
  const solution = g.hexhive.getPuzzleSolution(hive);
  const ladder = g.wordladder.generateDailyLadder(date);
  return {
    hexhive: { hive, words: solution.words, maxScore: solution.maxScore },
    wordladder: { start: ladder.start, end: ladder.end, par: ladder.par, path: ladder.solutionPath },
    wordsmith: g.wordsmith.generateDailyLetters(date).join(''),
    wordgrid: g.wordgrid.generateDailyGrid(date).map((row) => row.join('')),
    anagrams: g.anagrams.generateDailyAnagrams(date).rounds,
  };
}

describe('a dictionary addition changes no daily', () => {
  const real = loadGamesWith([]);
  const added = loadGamesWith([TEST_WORD, ...everyMissingThreeLetterString()]);

  it('the test word really is in the dictionary', () => {
    expect(real.words.VALID_WORDS.has(TEST_WORD)).toBe(false);
    expect(added.words.VALID_WORDS.has(TEST_WORD)).toBe(true);
    // And it reaches the games: a hive whose letters fit it now accepts it.
    const hive = { letters: ['a', 'e', 'f', 'l', 'o', 'p', 'r'], center: 'o', wordCount: 0 };
    expect(real.hexhive.getPuzzleSolution(hive).words).not.toContain(TEST_WORD);
    expect(added.hexhive.getPuzzleSolution(hive).words).toContain(TEST_WORD);
  });

  it('Hex Hive, Word Ladder, Wordsmith, Word Grid and Anagrams: today and the next 30 days', () => {
    const today = new Date();
    for (let i = 0; i <= 30; i++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
      expect({ day: i, ...daily(added, date) }).toEqual({ day: i, ...daily(real, date) });
    }
  });

  // Wordsmith retries a letter set on about 25 days in three years, the only
  // place the dictionary could reach a daily, and few fall in any 31 days.
  it('Wordsmith: the next three years', () => {
    const today = new Date();
    const differ: number[] = [];
    for (let i = 0; i < 365 * 3; i++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
      if (added.wordsmith.generateDailyLetters(date).join('') !== real.wordsmith.generateDailyLetters(date).join('')) {
        differ.push(i);
      }
    }
    expect(differ).toEqual([]);
  });
});
