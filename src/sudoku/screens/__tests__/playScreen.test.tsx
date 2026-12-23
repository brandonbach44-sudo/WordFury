// The Sudoku play screen, rendered: Reveal Solution from the menu ends the
// game without leaving the Paused panel over the finished board.
import React from 'react';
import { Alert, Text } from 'react-native';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { SudokuPlayScreen } from '../SudokuPlayScreen';
import { dailyPuzzleId } from '../../engine/puzzle';
import { dateFromISO } from '../../utils/storage';

jest.mock('../../../shared/ThemeContext', () => ({
  useTheme: () => ({
    background: {
      backgroundColor: '#FFFFFF',
      cardColor: '#F5F5F5',
      textColor: '#111111',
      secondaryText: '#555555',
      borderColor: '#CCCCCC',
      accentColor: '#2D6CDF',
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
  return { HapticManager: new Proxy({}, { get: () => group }) };
});
const mockFinishDaily = jest.fn();
jest.mock('../../utils/finish', () => ({
  finishDaily: (r: unknown) => mockFinishDaily(r),
  finishQuickPlay: (r: unknown) => mockFinishDaily(r),
}));
jest.mock('../../components/SudokuResults', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { SudokuResults: (p: { visible: boolean }) => (p.visible ? <T>RESULTS OPEN</T> : null) };
});
jest.mock('../../components/SudokuHowToPlay', () => ({ SudokuHowToPlay: () => null }));

const isText = (n: ReactTestInstance) => n.type === Text || (n.type as unknown) === 'Text';
const texts = (r: ReactTestRenderer) =>
  r.root.findAll(isText).map((n) => [].concat(n.props.children).join(''));

function pressText(r: ReactTestRenderer, label: string) {
  const hits = r.root.findAll(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' && n.findAll((t) => isText(t) && t.props.children === label).length > 0,
  );
  act(() => hits[hits.length - 1].props.onPress());
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFinishDaily.mockReset();
  mockFinishDaily.mockReturnValue(new Promise(() => {}));
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('Reveal Solution from the menu leaves no Paused panel over the finished board', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    buttons?.find((b) => b.text === 'Reveal')?.onPress?.();
  });
  const onFinished = jest.fn();
  let r!: ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <SudokuPlayScreen
        mode="daily"
        dateISO="2027-02-01"
        puzzleId={dailyPuzzleId(dateFromISO('2027-02-01'))}
        initial={null}
        onExit={() => {}}
        onResultsMainMenu={() => {}}
        onFinished={onFinished}
      />,
    );
  });
  const menu = r.root.findAll(
    (n) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === 'More: Hint, Check, Reveal Solution',
  )[0];
  act(() => menu.props.onPress());
  expect(texts(r)).toContain('Paused');
  pressText(r, 'Reveal Solution');
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(texts(r)).not.toContain('Paused');
  expect(texts(r)).toContain('RESULTS OPEN');
  expect(onFinished).toHaveBeenCalledTimes(1);
  expect(mockFinishDaily).toHaveBeenCalledTimes(1);
  expect(mockFinishDaily.mock.calls[0][0]).toMatchObject({ solved: false });
});
