// The Sudoku and Crossword daily routes past midnight: a game finished in
// this session stays on its results when the app comes back the next day,
// and only a game still in progress moves to the new day's puzzle.
import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import CrosswordDailyScreen from '../../../app/crossword/daily';
import SudokuDailyScreen from '../../../app/sudoku/daily';

let mockToday = '2027-02-01';
const mockShown: { game: string; dateISO: string; onFinished?: () => void }[] = [];

jest.mock('expo-router', () => ({ router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() } }));
jest.mock('../leaveToMenu', () => ({ useLeaveToMenu: () => jest.fn() }));
jest.mock('../ThemeContext', () => ({
  useTheme: () => ({ background: { backgroundColor: '#FFFFFF', textColor: '#111111' } }),
}));
jest.mock('../leaderboards/ui', () => ({ DailyRankMark: () => null }));
jest.mock('../../crossword/screens/CrosswordPlayScreen', () => ({
  CrosswordPlayScreen: (p: { dateISO: string; onFinished?: () => void }) => {
    mockShown.push({ game: 'crossword', dateISO: p.dateISO, onFinished: p.onFinished });
    return null;
  },
}));
jest.mock('../../sudoku/screens/SudokuPlayScreen', () => ({
  SudokuPlayScreen: (p: { dateISO: string; onFinished?: () => void }) => {
    mockShown.push({ game: 'sudoku', dateISO: p.dateISO, onFinished: p.onFinished });
    return null;
  },
}));
jest.mock('../../crossword/utils/storage', () => ({
  ...jest.requireActual('../../crossword/utils/storage'),
  getTodayDateString: () => mockToday,
  loadDailyGame: async () => null,
}));
jest.mock('../../sudoku/utils/storage', () => ({
  ...jest.requireActual('../../sudoku/utils/storage'),
  getTodayDateString: () => mockToday,
  loadDailyGame: async () => null,
}));

let appStateListener: ((s: string) => void) | null = null;

beforeEach(() => {
  mockToday = '2027-02-01';
  mockShown.length = 0;
  appStateListener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    appStateListener = fn as (s: string) => void;
    return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => jest.restoreAllMocks());

const last = () => mockShown[mockShown.length - 1];

async function comeBackActive() {
  await act(async () => {
    appStateListener?.('background');
    appStateListener?.('active');
  });
}

describe.each([
  ['crossword', CrosswordDailyScreen],
  ['sudoku', SudokuDailyScreen],
])('%s daily past midnight', (game, Screen) => {
  it('keeps a game finished in this session on its results', async () => {
    await act(async () => {
      TestRenderer.create(<Screen />);
    });
    expect(last()).toMatchObject({ game, dateISO: '2027-02-01' });
    act(() => last().onFinished?.());
    mockToday = '2027-02-02';
    await comeBackActive();
    expect(last().dateISO).toBe('2027-02-01');
  });

  it('moves a game still in progress to the new day', async () => {
    await act(async () => {
      TestRenderer.create(<Screen />);
    });
    mockToday = '2027-02-02';
    await comeBackActive();
    expect(last()).toMatchObject({ game, dateISO: '2027-02-02' });
  });
});
