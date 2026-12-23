import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  GameResult,
  loadDailyGame,
  loadQuickGame,
  loadSettings,
  emptyStats,
  historyEntry,
  liveStreak,
  normaliseStats,
  sudokuRequiredForPerfectDay,
  sudokuRequiredFrom,
  totalOf,
  withGame,
  withoutWordFields,
} from '../storage';
import { buildShareText, placedLine, shareDate, timeBreakdown } from '../share';

const base: GameResult = {
  mode: 'daily',
  level: 'medium',
  dateISO: '2026-12-17',
  solved: true,
  clockSeconds: 372,
  finalSeconds: 402,
  assists: 1,
  autoCandidates: false,
  digitsPlaced: 50,
  notesWritten: 20,
  unitsCompleted: 27,
};

describe('sudoku stats', () => {
  it('records a daily solve and builds a streak', () => {
    let s = withGame(emptyStats(), base);
    expect(s.daily.levels.medium).toMatchObject({ played: 1, solved: 1, bestTime: 402, clean: 0, totalAssists: 1 });
    expect(s.daily.currentStreak).toBe(1);
    s = withGame(s, { ...base, dateISO: '2026-12-18', finalSeconds: 300, assists: 0 });
    expect(s.daily.currentStreak).toBe(2);
    expect(s.daily.levels.medium.bestTime).toBe(300);
    expect(s.daily.levels.medium.clean).toBe(1);
    expect(s.lifetime.digitsPlaced).toBe(100);
    expect(s.lifetime).toEqual({ solved: 2, digitsPlaced: 100, notesWritten: 40, unitsCompleted: 54 });
  });

  it('ignores a second record of the same daily', () => {
    const s = withGame(emptyStats(), base);
    expect(withGame(s, base)).toBe(s);
  });

  it('counts a reveal for the streak but not as a solve', () => {
    const s = withGame(emptyStats(), { ...base, solved: false, finalSeconds: null });
    expect(s.daily.currentStreak).toBe(1);
    expect(s.daily.levels.medium).toMatchObject({ played: 1, solved: 0, revealed: 1, bestTime: null });
    expect(s.lifetime.solved).toBe(0);
  });

  it('breaks the streak after a missed day', () => {
    let s = withGame(emptyStats(), base);
    s = withGame(s, { ...base, dateISO: '2026-12-19' });
    expect(s.daily.currentStreak).toBe(1);
    expect(s.daily.bestStreak).toBe(1);
    expect(liveStreak(s, '2026-12-21')).toBe(0);
    expect(liveStreak(s, '2026-12-20')).toBe(1);
  });

  it('keeps Quick Play separate per level', () => {
    const s = withGame(emptyStats(), { ...base, mode: 'quickplay', level: 'hard', dateISO: undefined });
    expect(s.quickplay.levels.hard.solved).toBe(1);
    expect(s.daily.currentStreak).toBe(0);
    expect(totalOf(s.quickplay.levels).solved).toBe(1);
  });

  it('fills fields missing from an older save', () => {
    const s = normaliseStats({ daily: { currentStreak: 4 } } as never);
    expect(s.daily.currentStreak).toBe(4);
    expect(s.daily.levels.easy.recent).toEqual([]);
    expect(s.lifetime).toEqual({ solved: 0, digitsPlaced: 0, notesWritten: 0, unitsCompleted: 0 });
  });

  it('loads stats saved with the hidden word, and drops the word fields', () => {
    const old = {
      daily: { currentStreak: 3, bestStreak: 5, lastPlayedDate: '2026-12-20', levels: { medium: { played: 4, solved: 4 } } },
      lifetime: { solved: 9, digitsPlaced: 400, notesWritten: 80, unitsCompleted: 90, wordsSeen: ['HYDRAULIC'], wordsSpotted: 2 },
    };
    const s = normaliseStats(old as never);
    expect(s.daily.currentStreak).toBe(3);
    expect(s.daily.levels.medium.solved).toBe(4);
    expect(s.lifetime).toEqual({ solved: 9, digitsPlaced: 400, notesWritten: 80, unitsCompleted: 90 });
    const after = withGame(s, { ...base, dateISO: '2026-12-21' });
    expect(after.daily.currentStreak).toBe(4);
    expect(JSON.stringify(after)).not.toMatch(/word/i);
  });

  it('drops the word fields from older daily history entries', () => {
    const old = {
      '2026-12-20': { ...historyEntry(base), dateISO: '2026-12-20', word: 'HYDRAULIC', spotted: true },
    } as never;
    const h = withoutWordFields(old);
    expect(h['2026-12-20']).toEqual({ ...historyEntry(base), dateISO: '2026-12-20' });
    expect(JSON.stringify(historyEntry(base))).not.toMatch(/word|spotted/);
  });
});

describe('sudoku Perfect Day grace', () => {
  it('is optional for 7 days, or until the first daily', () => {
    expect(sudokuRequiredForPerfectDay('2026-12-15', false, '2026-12-21')).toBe(false);
    expect(sudokuRequiredForPerfectDay('2026-12-15', false, '2026-12-22')).toBe(true);
    expect(sudokuRequiredForPerfectDay('2026-12-15', true, '2026-12-16')).toBe(true);
    expect(sudokuRequiredForPerfectDay(null, false, '2026-12-16')).toBe(false);
  });
  it('dates the requirement from whichever came first', () => {
    expect(sudokuRequiredFrom('2026-12-15', null)).toBe('2026-12-22');
    expect(sudokuRequiredFrom('2026-12-15', '2026-12-17')).toBe('2026-12-17');
    expect(sudokuRequiredFrom(null, '2026-12-17')).toBe('2026-12-17');
    expect(sudokuRequiredFrom(null, null)).toBeNull();
  });
});

describe('sudoku share', () => {
  it('has no spoilers', () => {
    expect(shareDate('2026-12-17')).toBe('Thu Dec 17');
    const t = buildShareText({ level: 'medium', dateISO: '2026-12-17', solved: true, clockSeconds: 402, finalSeconds: 402, assists: 0 });
    expect(t).toBe('Word Fury Sudoku · Thu Dec 17 · Medium\n⏱ 6:42 · no hints');
    const r = buildShareText({ level: 'hard', dateISO: '2026-12-17', solved: false, clockSeconds: 843, finalSeconds: null, assists: 0 });
    expect(r).toBe('Word Fury Sudoku · Thu Dec 17 · Hard\nRevealed after 14:03');
  });
  it('explains the penalty', () => {
    expect(timeBreakdown(372, 1, 402)).toBe('6:12 + 1 hint = 6:42');
    expect(timeBreakdown(402, 0, 402)).toBe('6:42');
  });
  it('gives the placed line after 10 solves', () => {
    expect(placedLine(1284, 9)).toBeNull();
    expect(placedLine(1284, 10)).toBe("You've placed 1,284 numbers, enough to fill 15 boards.");
  });
});

describe('saves from the build with the hidden word', () => {
  beforeEach(() => AsyncStorage.clear());

  const oldGame = (mode: 'daily' | 'quickplay') => ({
    v: 1,
    mode,
    dateISO: mode === 'daily' ? '2026-12-20' : undefined,
    id: { level: 'easy', index: 3, transform: { digits: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, word: 17 },
    state: { values: new Array(81).fill(0), notes: new Array(81).fill(0), undo: [] },
    elapsed: 61,
    startedAt: 1,
    spotted: true,
  });

  it('load an in-progress daily and Quick Play game', async () => {
    await AsyncStorage.setItem('sudoku_daily_game_v1', JSON.stringify(oldGame('daily')));
    await AsyncStorage.setItem('sudoku_quick_easy_v1', JSON.stringify(oldGame('quickplay')));
    expect((await loadDailyGame('2026-12-20'))?.elapsed).toBe(61);
    expect((await loadQuickGame('easy'))?.id.index).toBe(3);
  });

  it('load settings and forget Letter Mode', async () => {
    await AsyncStorage.setItem(
      'sudoku_settings_v1',
      JSON.stringify({ highlightMistakes: true, autoRemoveNotes: false, highlightSameNumbers: true, showTimer: false, letterMode: true }),
    );
    const s = await loadSettings();
    expect(s).toEqual({ highlightMistakes: true, autoRemoveNotes: false, highlightSameNumbers: true, showTimer: false });
  });
});
