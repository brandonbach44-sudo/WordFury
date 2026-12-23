// The crossword play screen, rendered: a reveal from the menu never leaves
// the Paused panel over the finished board, a tap after the solve changes
// nothing, and the game finishes only once.
import React from 'react';
import { Alert, Text } from 'react-native';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { CrosswordPlayScreen } from '../CrosswordPlayScreen';
import { puzzleById } from '../../engine/puzzles';
import { DEFAULT_ENGINE_SETTINGS, isSolved, newGame, typeLetter } from '../../engine/game';

jest.mock('../../../shared/ThemeContext', () => ({
  useTheme: () => ({
    background: {
      backgroundColor: '#FFFFFF',
      cardColor: '#F5F5F5',
      textColor: '#111111',
      secondaryText: '#555555',
      borderColor: '#CCCCCC',
      accentColor: '#C2477E',
      isDark: false,
      statusBar: 'dark',
    },
    colorBlindMode: false,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../shared/motionPreference', () => ({
  MotionPreference: { isReduceMotionActive: () => true, subscribe: () => () => {} },
}));
jest.mock('../../../shared/HapticManager', () => {
  const noop = () => {};
  const group = new Proxy({}, { get: () => noop });
  return { HapticManager: { crossword: group } };
});
const mockFinishDaily = jest.fn();
jest.mock('../../utils/finish', () => ({ finishDaily: (r: unknown) => mockFinishDaily(r) }));
// The results are their own screen; here only whether they opened matters.
jest.mock('../../components/CrosswordResults', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { CrosswordResults: (p: { visible: boolean }) => (p.visible ? <T>RESULTS OPEN</T> : null) };
});
jest.mock('../../components/CrosswordHowToPlay', () => ({ CrosswordHowToPlay: () => null }));

const PUZZLE = 'cw-0001';

function emptyStats() {
  return {
    daily: { currentStreak: 1, bestStreak: 1, lastPlayedDate: '2027-02-01' },
    sizes: {},
    weekdays: [],
    assists: { checkWord: 0, checkPuzzle: 0, revealLetter: 0, revealWord: 0 },
    noHelp: { current: 0, best: 0 },
    lifetime: { puzzles: 1, solved: 1, wordsFilled: 10, totalSeconds: 60 },
  };
}

function render(onFinished = jest.fn()) {
  let r!: ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <CrosswordPlayScreen
        dateISO="2027-02-01"
        puzzleId={PUZZLE}
        rerun={false}
        initial={null}
        onExit={() => {}}
        onResultsMainMenu={() => {}}
        onFinished={onFinished}
      />,
    );
  });
  return r;
}

const isText = (n: ReactTestInstance) => n.type === Text || (n.type as unknown) === 'Text';
const texts = (r: ReactTestRenderer) =>
  r.root.findAll(isText).map((n) => [].concat(n.props.children).join(''));

function pressKey(r: ReactTestRenderer, label: string) {
  const key = r.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPressIn === 'function')[0];
  act(() => key.props.onPressIn());
}

/** The innermost Pressable holding this text (a menu row, not the scrim around it). */
function pressText(r: ReactTestRenderer, label: string) {
  const hits = r.root.findAll(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' && n.findAll((t) => isText(t) && t.props.children === label).length > 0,
  );
  act(() => hits[hits.length - 1].props.onPress());
}

/** The letters on the board, from the cells' VoiceOver labels ("1 Across, letter 1 of 3, C"). */
function boardLetters(r: ReactTestRenderer): string[] {
  return r.root
    .findAll(
      (n) =>
        typeof n.props.onPress === 'function' &&
        typeof n.props.accessibilityLabel === 'string' &&
        /letter \d+ of \d+/.test(n.props.accessibilityLabel),
    )
    .map((n) => n.props.accessibilityLabel.split(', ')[2]);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFinishDaily.mockReset();
  mockFinishDaily.mockResolvedValue({ before: emptyStats(), after: emptyStats(), firstTime: true });
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Reveal puzzle from the menu', () => {
  it('ends the game with no Paused panel, also after closing the results to view the puzzle', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Reveal')?.onPress?.();
    });
    const onFinished = jest.fn();
    const r = render(onFinished);
    // The menu pauses the clock, as before.
    const menu = r.root.findAll((n) => typeof n.props.onPress === 'function' && String(n.props.accessibilityLabel).startsWith('More:'))[0];
    act(() => menu.props.onPress());
    expect(texts(r)).toContain('Paused');
    pressText(r, 'Reveal puzzle');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(texts(r)).not.toContain('Paused');
    expect(texts(r)).toContain('View Results');
    expect(texts(r)).toContain('RESULTS OPEN');
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(mockFinishDaily).toHaveBeenCalledTimes(1);
    expect(mockFinishDaily.mock.calls[0][0]).toMatchObject({ solved: false, finalSeconds: null });
    // The board shows the solution, not a hidden or paused board.
    const solution = puzzleById(PUZZLE).grid.solution.filter((l) => l !== '');
    expect(boardLetters(r)).toEqual(solution);
  });
});

describe('after the solve', () => {
  it('ignores a quick extra tap and finishes only once', async () => {
    const onFinished = jest.fn();
    const r = render(onFinished);
    const { grid } = puzzleById(PUZZLE);
    // The keys a player presses to solve it by following the cursor, worked
    // out with the engine (the screen uses the same rules and defaults).
    const keys: string[] = [];
    let g = newGame(grid);
    while (!isSolved(grid, g)) {
      keys.push(grid.solution[g.cursor]);
      g = typeLetter(g, grid, DEFAULT_ENGINE_SETTINGS, grid.solution[g.cursor]).state;
    }
    for (const k of keys.slice(0, -1)) pressKey(r, k);
    // The last letter, then a quick extra key and a delete in the same frame:
    // their handlers come from the render before the solve, so they still
    // see the game as in play unless the screen checks the moment it ends.
    const handler = (label: string) =>
      r.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPressIn === 'function')[0].props
        .onPressIn as () => void;
    const last = handler(keys[keys.length - 1]);
    const extra = handler(keys[keys.length - 1] === 'Q' ? 'Z' : 'Q');
    const del = handler('Delete');
    act(() => {
      last();
      extra();
      del();
      last();
    });
    expect(mockFinishDaily).toHaveBeenCalledTimes(1);
    expect(mockFinishDaily.mock.calls[0][0]).toMatchObject({ solved: true, assists: 0 });
    expect(boardLetters(r)).toEqual(grid.solution.filter((l) => l !== ''));
    // The keyboard is gone once the game is finished.
    expect(r.root.findAll((n) => n.props.accessibilityLabel === 'Q' && typeof n.props.onPressIn === 'function')).toHaveLength(0);
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(mockFinishDaily).toHaveBeenCalledTimes(1);
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(texts(r)).not.toContain('Paused');
    expect(texts(r)).toContain('RESULTS OPEN');
  });
});
