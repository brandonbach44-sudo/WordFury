// Map game daily: the same 5 cities for everyone on a date, one play per day.
// Each round is saved as the pin drops, so the game resumes where it stopped.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { router } from 'expo-router';
import { MapGamePlayScreen } from '../../src/mapgame/screens/MapGamePlayScreen';
import { City, getDailyCities, getTodayDateString } from '../../src/mapgame/utils/generator';
import { RoundResult, loadDailyProgress, saveDailyProgress } from '../../src/mapgame/utils/storage';
import { finishDaily } from '../../src/mapgame/utils/finish';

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
    const progress = await loadDailyProgress(dateISO);
    // Only resume if the saved rounds are for today's exact cities.
    const sameCities = !!progress && progress.cityIds.join(',') === cities.map((c) => c.id).join(',');
    setLoaded({ dateISO, cities, rounds: sameCities ? progress!.rounds : [] });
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
