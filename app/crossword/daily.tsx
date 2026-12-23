// Crossword daily: the same puzzle for everyone on a date, one play per day.
// The game is saved after every action, so leaving resumes exactly where it
// was, and a game in progress keeps its own puzzle id; a finished daily
// reopens on its results. Past midnight in the background, the new day's
// puzzle loads.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router } from 'expo-router';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { useTheme } from '../../src/shared/ThemeContext';
import { DailyRankMark } from '../../src/shared/leaderboards/ui';
import { CrosswordPlayScreen } from '../../src/crossword/screens/CrosswordPlayScreen';
import { dailyFor, hasPuzzle } from '../../src/crossword/engine/puzzles';
import { SavedGame, getTodayDateString, loadDailyGame } from '../../src/crossword/utils/storage';

type Loaded = { dateISO: string; puzzleId: string; rerun: boolean; saved: SavedGame | null };

export default function CrosswordDailyScreen() {
  const { background } = useTheme();
  const leaveToMenu = useLeaveToMenu('/crossword');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async () => {
    const dateISO = getTodayDateString();
    const saved = await loadDailyGame(dateISO);
    // A saved game keeps its own puzzle, so a later bank change can never
    // swap the grid under a game in progress.
    if (saved && hasPuzzle(saved.puzzleId)) {
      setLoaded({ dateISO, puzzleId: saved.puzzleId, rerun: !!saved.rerun, saved });
      return;
    }
    const pick = dailyFor(dateISO);
    setLoaded({ dateISO, puzzleId: pick.id, rerun: pick.rerun, saved: null });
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

  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/crossword')), []);

  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: background.backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={background.textColor} />
      </View>
    );
  }

  return (
    <CrosswordPlayScreen
      key={loaded.dateISO}
      dateISO={loaded.dateISO}
      puzzleId={loaded.puzzleId}
      rerun={loaded.rerun}
      initial={loaded.saved}
      onExit={exit}
      onResultsMainMenu={leaveToMenu}
      renderRankMark={(visible) => <DailyRankMark gameId="crossword" dateISO={loaded.dateISO} visible={visible} />}
    />
  );
}
