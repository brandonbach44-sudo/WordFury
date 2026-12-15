// Sudoku Quick Play at one level (?level=easy|medium|hard). One game in
// progress per level is kept, so leaving and coming back resumes it; New
// Game after a finish starts a fresh random puzzle.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { useTheme } from '../../src/shared/ThemeContext';
import { SudokuPlayScreen } from '../../src/sudoku/screens/SudokuPlayScreen';
import type { Level } from '../../src/sudoku/engine/board';
import { PuzzleId, quickPlayPuzzleId } from '../../src/sudoku/engine/puzzle';
import { SavedGame, clearQuickGame, loadQuickGame } from '../../src/sudoku/utils/storage';

function asLevel(v: unknown): Level {
  return v === 'easy' || v === 'hard' ? v : 'medium';
}

export default function SudokuPracticeScreen() {
  const { background } = useTheme();
  const params = useLocalSearchParams<{ level?: string }>();
  const level = asLevel(params.level);
  const leaveToMenu = useLeaveToMenu('/sudoku');
  const [game, setGame] = useState<{ n: number; id: PuzzleId; saved: SavedGame | null } | null>(null);

  useEffect(() => {
    loadQuickGame(level).then((saved) =>
      setGame({ n: 0, id: saved?.id ?? quickPlayPuzzleId(level), saved }),
    );
  }, [level]);

  const playAgain = useCallback(() => {
    clearQuickGame(level).finally(() =>
      setGame((g) => ({ n: (g?.n ?? 0) + 1, id: quickPlayPuzzleId(level), saved: null })),
    );
  }, [level]);
  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/sudoku')), []);

  if (!game) {
    return (
      <View style={{ flex: 1, backgroundColor: background.backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={background.textColor} />
      </View>
    );
  }

  return (
    <SudokuPlayScreen
      key={game.n}
      mode="quickplay"
      puzzleId={game.id}
      initial={game.saved}
      onExit={exit}
      onResultsMainMenu={leaveToMenu}
      onPlayAgain={playAgain}
    />
  );
}
