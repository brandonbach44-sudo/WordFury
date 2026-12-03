// Map game Quick Play: unlimited games, fresh random cities each game, same
// ramp and multipliers as the daily. Not saved: leaving ends the game.
import { useCallback, useState } from 'react';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { router } from 'expo-router';
import { MapGamePlayScreen } from '../../src/mapgame/screens/MapGamePlayScreen';
import { getQuickPlayCities } from '../../src/mapgame/utils/generator';
import { finishQuickPlay } from '../../src/mapgame/utils/finish';

export default function MapGamePracticeScreen() {
  const leaveToMenu = useLeaveToMenu('/mapgame');
  const [game, setGame] = useState(() => ({ n: 0, cities: getQuickPlayCities() }));

  const playAgain = useCallback(() => setGame((g) => ({ n: g.n + 1, cities: getQuickPlayCities() })), []);
  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/mapgame')), []);

  return (
    <MapGamePlayScreen
      key={game.n}
      mode="practice"
      cities={game.cities}
      onGameFinished={(rounds) => finishQuickPlay(rounds, game.cities)}
      onExit={exit}
      onResultsMainMenu={leaveToMenu}
      onPlayAgain={playAgain}
    />
  );
}
