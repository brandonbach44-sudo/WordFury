// Sudoku daily: the same Medium puzzle and hidden word for everyone on a
// date, one play per day. The game is saved after every action, so leaving
// resumes exactly where it was; a finished daily reopens on its results
// (the menu's View Results). Past midnight in the background, the new day's
// puzzle loads.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router } from 'expo-router';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { useTheme } from '../../src/shared/ThemeContext';
import { SudokuPlayScreen } from '../../src/sudoku/screens/SudokuPlayScreen';
import { PuzzleId, dailyPuzzleId } from '../../src/sudoku/engine/puzzle';
import { SavedGame, dateFromISO, getTodayDateString, loadDailyGame } from '../../src/sudoku/utils/storage';

type Loaded = { dateISO: string; id: PuzzleId; saved: SavedGame | null };

export default function SudokuDailyScreen() {
  const { background } = useTheme();
  const leaveToMenu = useLeaveToMenu('/sudoku');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async () => {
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
      if (s === 'active' && loaded && loaded.dateISO !== getTodayDateString() && !loaded.saved?.finished) load();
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
    />
  );
}
