import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  GameResult,
  averageTime,
  crosswordRequiredForPerfectDay,
  crosswordRequiredFrom,
  emptyStats,
  liveStreak,
  loadDailyGame,
  loadSettings,
  normaliseStats,
  recordFinishedGame,
  loadDailyHistory,
  sizeStats,
  weekdayIndex,
  withGame,
} from '../storage';

const NONE = { checkWord: 0, checkPuzzle: 0, revealLetter: 0, revealWord: 0 };
const base: GameResult = {
  dateISO: '2027-02-01',
  puzzleId: 'cw-0001',
  size: '5',
  rerun: false,
  solved: true,
  clockSeconds: 90,
  finalSeconds: 90,
  assists: 0,
  assistsByType: NONE,
  wordsFilled: 10,
};

describe('crossword stats', () => {
  beforeEach(() => AsyncStorage.clear());

  it('records a solve and builds a streak', () => {
    let s = withGame(emptyStats(), base);
    expect(sizeStats(s, '5')).toMatchObject({ played: 1, solved: 1, clean: 1, bestTime: 90 });
    s = withGame(s, { ...base, dateISO: '2027-02-02', finalSeconds: 75, clockSeconds: 75 });
    expect(s.daily.currentStreak).toBe(2);
    expect(sizeStats(s, '5').bestTime).toBe(75);
    expect(averageTime(sizeStats(s, '5'))).toBe(83);
    expect(s.lifetime).toEqual({ puzzles: 2, solved: 2, wordsFilled: 20, totalSeconds: 165 });
  });

  it('keeps 5x5 and 7x7 times apart', () => {
    let s = withGame(emptyStats(), base);
    s = withGame(s, { ...base, dateISO: '2027-02-07', size: '7', finalSeconds: 400, clockSeconds: 400 });
    expect(sizeStats(s, '5').bestTime).toBe(90);
    expect(sizeStats(s, '7').bestTime).toBe(400);
    expect(averageTime(sizeStats(s, '7'))).toBe(400);
  });

  it('never sets a best time from a rerun, but counts it otherwise', () => {
    const s = withGame(emptyStats(), { ...base, rerun: true });
    expect(sizeStats(s, '5')).toMatchObject({ solved: 1, bestTime: null, totalTime: 90 });
    expect(s.daily.currentStreak).toBe(1);
  });

  it('counts a reveal for the streak with no time', () => {
    const s = withGame(emptyStats(), { ...base, solved: false, finalSeconds: null });
    expect(sizeStats(s, '5')).toMatchObject({ played: 1, solved: 0, revealed: 1, bestTime: null });
    expect(s.daily.currentStreak).toBe(1);
    expect(s.noHelp.current).toBe(0);
  });

  it('records a date only once', () => {
    const s = withGame(emptyStats(), base);
    expect(withGame(s, base)).toBe(s);
  });

  it('tracks the run of no-help solves, assists by type and weekday times', () => {
    let s = withGame(emptyStats(), base); // Monday
    s = withGame(s, { ...base, dateISO: '2027-02-02' });
    s = withGame(s, {
      ...base,
      dateISO: '2027-02-03',
      assists: 2,
      finalSeconds: 120,
      assistsByType: { ...NONE, checkWord: 1, revealLetter: 1 },
    });
    expect(s.noHelp).toEqual({ current: 0, best: 2 });
    expect(s.assists).toEqual({ ...NONE, checkWord: 1, revealLetter: 1 });
    expect(weekdayIndex('2027-02-01')).toBe(0);
    expect(weekdayIndex('2027-02-07')).toBe(6);
    expect(s.weekdays[0]).toEqual({ solved: 1, totalTime: 90 });
    expect(s.weekdays[2]).toEqual({ solved: 1, totalTime: 120 });
  });

  it('breaks the live streak after a missed day', () => {
    const s = withGame(emptyStats(), base);
    expect(liveStreak(s, '2027-02-02')).toBe(1);
    expect(liveStreak(s, '2027-02-03')).toBe(0);
  });

  it('fills in anything a damaged save is missing', () => {
    const s = normaliseStats({ daily: { currentStreak: 3 } } as never);
    expect(s.daily).toEqual({ currentStreak: 3, bestStreak: 0, lastPlayedDate: '' });
    expect(s.weekdays).toHaveLength(7);
    expect(s.sizes).toEqual({});
    expect(normaliseStats(null)).toEqual(emptyStats());
  });

  it('saves stats and a history entry', async () => {
    await recordFinishedGame(base);
    const h = await loadDailyHistory();
    expect(h['2027-02-01']).toMatchObject({ puzzleId: 'cw-0001', size: '5', seconds: 90, solved: true });
  });

  it('loads only a saved game for the asked date', async () => {
    await AsyncStorage.setItem(
      'crossword_daily_game_v1',
      JSON.stringify({ v: 1, dateISO: '2027-02-01', puzzleId: 'cw-0001', rerun: false, state: {}, elapsed: 3, startedAt: 0 }),
    );
    expect(await loadDailyGame('2027-02-01')).not.toBeNull();
    expect(await loadDailyGame('2027-02-02')).toBeNull();
  });

  it('loads settings with defaults', async () => {
    await AsyncStorage.setItem('crossword_settings_v1', JSON.stringify({ skipFilled: false, junk: 1 }));
    expect(await loadSettings()).toEqual({ skipFilled: false, jumpToNextClue: true, showTimer: true });
  });
});

describe('Perfect Day grace period', () => {
  it('counts after the first daily, or 7 days after first seen', () => {
    expect(crosswordRequiredForPerfectDay('2027-01-01', false, '2027-01-07')).toBe(false);
    expect(crosswordRequiredForPerfectDay('2027-01-01', false, '2027-01-08')).toBe(true);
    expect(crosswordRequiredForPerfectDay(null, true, '2027-01-02')).toBe(true);
    expect(crosswordRequiredFrom('2027-01-01', '2027-01-03')).toBe('2027-01-03');
    expect(crosswordRequiredFrom('2027-01-01', null)).toBe('2027-01-08');
  });
});
