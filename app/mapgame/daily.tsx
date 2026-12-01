// Map game daily: the same 5 cities for everyone on a date, one play per day.
// Each round is saved as it is locked in, so the game resumes where it stopped.
//
// Opened from the menu's View Results (view=results) on a finished daily, it
// shows the results straight away, with no globe behind them, and closing
// them goes back to the menu. Tapping a round there opens the game-over globe
// on that round. A finished daily is recorded first if it never was (for
// example one finished on a build from before stats existed): finishDaily
// does nothing for a date already recorded.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../src/shared/ThemeContext';
import { MapGamePlayScreen } from '../../src/mapgame/screens/MapGamePlayScreen';
import { MapGameResults } from '../../src/mapgame/components/MapGameResults';
import { City, getDailyCities, getTodayDateString } from '../../src/mapgame/utils/generator';
import {
  MapGameStats,
  RoundResult,
  loadDailyProgress,
  loadMapGameStats,
  saveDailyProgress,
} from '../../src/mapgame/utils/storage';
import { finishDaily } from '../../src/mapgame/utils/finish';
import { ROUNDS_PER_GAME } from '../../src/mapgame/utils/scoring';

interface Loaded {
  dateISO: string;
  cities: City[];
  rounds: RoundResult[];
  stats: MapGameStats;
}

export default function MapGameDailyScreen() {
  const { background } = useTheme();
  const params = useLocalSearchParams<{ view?: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // View Results: the results alone until a round is tapped.
  const [resultsOnly, setResultsOnly] = useState(params.view === 'results');
  const [focusRound, setFocusRound] = useState<number | undefined>(undefined);

  const load = useCallback(async () => {
    const dateISO = getTodayDateString();
    const cities = getDailyCities(new Date());
    const [progress, saved] = await Promise.all([loadDailyProgress(dateISO), loadMapGameStats()]);
    // Only resume if the saved rounds are for today's exact cities.
    const sameCities = !!progress && progress.cityIds.join(',') === cities.map((c) => c.id).join(',');
    const rounds = sameCities ? progress!.rounds : [];
    let stats = saved;
    if (rounds.length >= ROUNDS_PER_GAME && saved.daily.lastPlayedDate !== dateISO) {
      try {
        stats = (await finishDaily(rounds, cities, dateISO)).after;
      } catch (e) {
        console.warn('mapgame: could not record the finished daily', e);
      }
    }
    setLoaded({ dateISO, cities, rounds, stats });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Past midnight while the app was in the background: load the new day.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && loaded && loaded.dateISO !== getTodayDateString()) load();
    });
    return () => sub.remove();
  }, [loaded, load]);

  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/mapgame')), []);

  if (!loaded) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: resultsOnly ? background.backgroundColor : '#04060c',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={resultsOnly ? background.accentColor : '#ffd23f'} size="large" />
      </View>
    );
  }

  const finished = loaded.rounds.length >= ROUNDS_PER_GAME;

  if (resultsOnly && finished) {
    return (
      <View style={{ flex: 1, backgroundColor: background.backgroundColor }}>
        <MapGameResults
          visible
          mode="daily"
          dateISO={loaded.dateISO}
          cities={loaded.cities}
          results={loaded.rounds}
          stats={loaded.stats}
          onClose={exit}
          onMainMenu={exit}
          onRoundPress={(i) => {
            setFocusRound(i);
            setResultsOnly(false);
          }}
        />
      </View>
    );
  }

  return (
    <MapGamePlayScreen
      key={loaded.dateISO}
      mode="daily"
      cities={loaded.cities}
      initialRounds={loaded.rounds}
      onRoundResult={(rounds) =>
        saveDailyProgress({ dateISO: loaded.dateISO, cityIds: loaded.cities.map((c) => c.id), rounds })
      }
      dateISO={loaded.dateISO}
      onGameFinished={(rounds) => finishDaily(rounds, loaded.cities, loaded.dateISO)}
      // Came here from the results (a round tile): show the globe, not the results again.
      openResultsWhenDone={focusRound === undefined}
      initialFocusRound={focusRound}
      onExit={exit}
    />
  );
}
