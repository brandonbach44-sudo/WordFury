// Map game daily: the same 5 cities for everyone on a date, one play per day.
// Each round is saved as it is locked in, so the game resumes where it stopped.
// Reopening a finished daily (the menu's View Results) shows the game-over
// globe page; its Results button opens the Word Fury results.
//
// A finished daily that was never recorded (finished on a build from before
// stats existed) is recorded when it loads; finishDaily does nothing for a
// date already recorded.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router } from 'expo-router';
import { MapGamePlayScreen } from '../../src/mapgame/screens/MapGamePlayScreen';
import { City, getDailyCities, getTodayDateString } from '../../src/mapgame/utils/generator';
import { RoundResult, loadDailyProgress, loadMapGameStats, saveDailyProgress } from '../../src/mapgame/utils/storage';
import { finishDaily } from '../../src/mapgame/utils/finish';
import { ROUNDS_PER_GAME } from '../../src/mapgame/utils/scoring';

interface Loaded {
  dateISO: string;
  cities: City[];
  rounds: RoundResult[];
}

export default function MapGameDailyScreen() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async () => {
    const dateISO = getTodayDateString();
    const cities = getDailyCities(new Date());
    const [progress, saved] = await Promise.all([loadDailyProgress(dateISO), loadMapGameStats()]);
    // Only resume if the saved rounds are for today's exact cities.
    const sameCities = !!progress && progress.cityIds.join(',') === cities.map((c) => c.id).join(',');
    const rounds = sameCities ? progress!.rounds : [];
    if (rounds.length >= ROUNDS_PER_GAME && saved.daily.lastPlayedDate !== dateISO) {
      try {
        await finishDaily(rounds, cities, dateISO);
      } catch (e) {
        console.warn('mapgame: could not record the finished daily', e);
      }
    }
    setLoaded({ dateISO, cities, rounds });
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
      <View style={{ flex: 1, backgroundColor: '#04060c', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#ffd23f" size="large" />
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
      onExit={exit}
    />
  );
}
