// src/shared/addedWords.ts
//
// Words Brandon approved from player reports (Suggest a word, or the missing-
// word prompt). words.ts adds them to VALID_WORDS when it loads, so every game
// that uses the shared dictionary accepts them: Word Grid, Wordsmith, Hex Hive,
// Word Ladder and Anagrams. Furdle has its own guess list and does not read
// this file.
//
// They are accepted as answers only. They are kept out of every daily puzzle
// choice (see BASE_WORDS in words.ts), so adding a word never changes which
// puzzle a date gets, and players on different versions keep the same dailies
// and the same leaderboards. In Hex Hive an added word that fits a day's
// letters counts toward that day's word total and rank thresholds, the same
// list the game accepts.
//
// How to add one: lowercase letters only, one per line, with a short comment
// giving the date it was approved and the game it was reported from. Keep the
// list alphabetical. The tests check the format and that a word is not
// already in the main list.
//
//   'florp', // 2026-12-02, Hex Hive

export const ADDED_WORDS: readonly string[] = [
];
