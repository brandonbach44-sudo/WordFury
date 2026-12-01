// src/wordladder/utils/generator.ts
// Generates Word Ladder puzzles.
//
// Practice mode: fully random, generated fresh on-device each time.
// Daily mode: seeded by the calendar date so every player gets the exact
// same start/end pair on a given day (no backend required — the dictionary
// and algorithm are identical for everyone, so a date seed is enough).

import { WordGraph, dailyGraph, liveGraph } from './wordGraph';
import { PROFANITY_BLOCKLIST } from '../../shared/profanityBlocklist';

export type LadderDifficulty = 'easy' | 'medium' | 'hard';

export interface DifficultyConfig {
  wordLength: number;
  minSteps: number;
  maxSteps: number;
  label: string;
}

export const DIFFICULTY_CONFIG: Record<LadderDifficulty, DifficultyConfig> = {
  easy: { wordLength: 4, minSteps: 2, maxSteps: 4, label: 'Easy' },
  medium: { wordLength: 5, minSteps: 3, maxSteps: 5, label: 'Medium' },
  hard: { wordLength: 6, minSteps: 4, maxSteps: 7, label: 'Hard' },
};

export const DIFFICULTY_ORDER: LadderDifficulty[] = ['easy', 'medium', 'hard'];

export interface LadderPuzzle {
  start: string;
  end: string;
  par: number; // shortest possible number of steps
  wordLength: number;
  difficulty: LadderDifficulty;
  solutionPath: string[]; // one valid shortest path, used for hints/give-up
}

// Mulberry32 PRNG — same algorithm used by Furdle's daily word selection.
// Consecutive integer seeds produce statistically independent sequences,
// unlike the old LCG (1103515245 multiplier) which caused 2-day repeat cycles
// when seeded with consecutive yyyymmdd integers.
function mulberry32(seed: number): () => number {
  return function (): number {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRandom<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

// Words with zero neighbors can never appear in a ladder — filter once per length.
// Quick Play builds from the live dictionary (liveGraph); the daily from the
// frozen list (dailyGraph, data/dailyLadderWords.ts), so dictionary additions
// never change a daily.
const connectedPoolCache = new Map<WordGraph, Map<number, string[]>>();
function getConnectedPool(graph: WordGraph, length: number): string[] {
  let byLength = connectedPoolCache.get(graph);
  if (!byLength) {
    byLength = new Map();
    connectedPoolCache.set(graph, byLength);
  }
  const cached = byLength.get(length);
  if (cached) return cached;
  const pool = graph
    .getWordsOfLength(length)
    .filter((w) => graph.getNeighbors(w).length > 0 && !PROFANITY_BLOCKLIST.has(w));
  byLength.set(length, pool);
  return pool;
}

function buildPuzzle(
  config: DifficultyConfig,
  difficulty: LadderDifficulty,
  rand: () => number,
  graph: WordGraph
): LadderPuzzle {
  const pool = getConnectedPool(graph, config.wordLength);
  const maxAttempts = 400;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const start = pickRandom(pool, rand);
    const end = pickRandom(pool, rand);
    if (start === end) continue;
    const path = graph.findShortestPath(start, end, config.maxSteps + 2);
    if (!path) continue;
    const steps = path.length - 1;
    if (steps >= config.minSteps && steps <= config.maxSteps) {
      return {
        start,
        end,
        par: steps,
        wordLength: config.wordLength,
        difficulty,
        solutionPath: path,
      };
    }
  }

  // Fallback: random-walk from a starting word to guarantee a solvable pair
  // even if random start/end sampling didn't land in the target step range.
  const targetSteps = Math.round((config.minSteps + config.maxSteps) / 2);
  let current = pickRandom(pool, rand);
  const walk = [current];
  for (let i = 0; i < targetSteps; i++) {
    const neighbors = graph.getNeighbors(current).filter((n) => !walk.includes(n));
    if (neighbors.length === 0) break;
    current = pickRandom(neighbors, rand);
    walk.push(current);
  }
  const verifiedPath = graph.findShortestPath(walk[0], current, 12) || walk;
  return {
    start: walk[0],
    end: current,
    par: verifiedPath.length - 1,
    wordLength: config.wordLength,
    difficulty,
    solutionPath: verifiedPath,
  };
}

export function generatePracticeLadder(difficulty: LadderDifficulty): LadderPuzzle {
  return buildPuzzle(DIFFICULTY_CONFIG[difficulty], difficulty, Math.random, liveGraph);
}

export function dateToSeed(date: Date): number {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return year * 10000 + month * 100 + day;
}

/** Daily puzzles always use medium (5-letter) difficulty — mirrors Wordle's fixed length. */
export function generateDailyLadder(date: Date = new Date()): LadderPuzzle {
  const seed = dateToSeed(date);
  return buildPuzzle(DIFFICULTY_CONFIG.medium, 'medium', mulberry32(seed), dailyGraph);
}

/**
 * Re-derives a fresh shortest path from wherever the player currently is to
 * the target. `usedWords` (the player's chain so far) is excluded from the
 * search so a hint never suggests a word that would immediately fail the
 * "already used that word" check.
 */
export function getHintPath(currentWord: string, target: string, usedWords?: string[]): string[] | null {
  // Live dictionary: a hint may use any valid word, new ones included.
  return liveGraph.findShortestPath(currentWord, target, 12, usedWords);
}
