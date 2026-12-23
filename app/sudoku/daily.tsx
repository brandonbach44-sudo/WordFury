// Sudoku daily: the same Medium puzzle for everyone on a date, one play
// per day. The game is saved after every action, so leaving resumes exactly
// where it was; a finished daily reopens on its results
// (the menu's View Results).
// Past midnight in the background, a game still in progress moves to the new
// day's puzzle; a finished one (even one finished just now) stays on its
// results, and the new puzzle starts only when the player opens it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router } from 'expo-router';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { shouldLoadNewDay } from '../../src/shared/playSession';
import { useTheme } from '../../src/shared/ThemeContext';
import { SudokuPlayScreen } from '../../src/sudoku/screens/SudokuPlayScreen';
import { PuzzleId, dailyPuzzleId } from '../../src/sudoku/engine/puzzle';
import { SavedGame, dateFromISO, getTodayDateString, loadDailyGame } from '../../src/sudoku/utils/storage';

type Loaded = { dateISO: string; id: PuzzleId; saved: SavedGame | null };

export default function SudokuDailyScreen() {
  const { background } = useTheme();
  const leaveToMenu = useLeaveToMenu('/sudoku');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Set when the game ends in this session, so a player left on the results
  // past midnight stays on them; the new puzzle starts when they open it.
  const finishedHere = useRef(false);

  const load = useCallback(async () => {
    finishedHere.current = false;
    const dateISO = getTodayDateString();
    const saved = await loadDailyGame(dateISO);
    // A saved game keeps its own puzzle, so a later bank change can never
    // swap the grid under a game in progress.
    setLoaded({ dateISO, id: saved?.id ?? dailyPuzzleId(dateFromISO(dateISO)), saved });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (
        s === 'active' &&
        loaded &&
        shouldLoadNewDay(loaded.dateISO, getTodayDateString(), !!loaded.saved?.finished || finishedHere.current)
      ) {
        load();
      }
    });
    return () => sub.remove();
  }, [loaded, load]);

  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/sudoku')), []);

  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: background.backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={background.textColor} />
      </View>
    );
  }

  return (
    <SudokuPlayScreen
      key={loaded.dateISO}
      mode="daily"
      dateISO={loaded.dateISO}
      puzzleId={loaded.id}
      initial={loaded.saved}
      onExit={exit}
      onResultsMainMenu={leaveToMenu}
      onFinished={() => {
        finishedHere.current = true;
      }}
    />
  );
}
