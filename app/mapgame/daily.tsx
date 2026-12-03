// Map game daily: the same 5 cities for everyone on a date, one play per day.
// Each round is saved as it is locked in, so the game resumes where it stopped.
// Reopening a finished daily (the menu's View Results) shows the game-over
// globe page; its Results button opens the Word Fury results.
//
// A finished daily that was never recorded (finished on a build from before
// stats existed) is recorded when it loads; finishDaily does nothing for a
// date already recorded.
//
// Once today's daily is finished this never opens a playable daily
// (resolveDailyLoad): a finished game on a changed city list opens on its
// own cities, and if only the stats or history record today, a done card
// shows the score.
import { useCallback, useEffect, useState } from 'react';
import { useLeaveToMenu } from '../../src/shared/leaveToMenu';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MapGamePlayScreen } from '../../src/mapgame/screens/MapGamePlayScreen';
import { City, cityById, getDailyCities, getTodayDateString } from '../../src/mapgame/utils/generator';
import {
  RoundResult,
  loadDailyHistory,
  loadDailyProgress,
  loadMapGameStats,
  saveDailyProgress,
} from '../../src/mapgame/utils/storage';
import { resolveDailyLoad } from '../../src/mapgame/utils/dailyLoad';
import { formatNumber } from '../../src/mapgame/components/RevealCard';
import { finishDaily } from '../../src/mapgame/utils/finish';
import { MAX_GAME_SCORE, ROUNDS_PER_GAME } from '../../src/mapgame/utils/scoring';

type Loaded =
  | { kind: 'game'; dateISO: string; cities: City[]; rounds: RoundResult[] }
  | { kind: 'done'; dateISO: string; score: number | null };

export default function MapGameDailyScreen() {
  const leaveToMenu = useLeaveToMenu('/mapgame');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async () => {
    const dateISO = getTodayDateString();
    const cities = getDailyCities(new Date());
    const [progress, saved, history] = await Promise.all([
      loadDailyProgress(dateISO),
      loadMapGameStats(),
      loadDailyHistory(),
    ]);
    const daily = resolveDailyLoad({
      dateISO,
      todaysCities: cities,
      progress,
      statsLastPlayedDate: saved.daily.lastPlayedDate,
      historyToday: history[dateISO] ?? null,
      cityById,
    });
    if (daily.kind === 'done') {
      setLoaded({ kind: 'done', dateISO, score: daily.score });
      return;
    }
    if (daily.rounds.length >= ROUNDS_PER_GAME && saved.daily.lastPlayedDate !== dateISO) {
      try {
        await finishDaily(daily.rounds, daily.cities, dateISO);
      } catch (e) {
        console.warn('mapgame: could not record the finished daily', e);
      }
    }
    setLoaded({ kind: 'game', dateISO, cities: daily.cities, rounds: daily.rounds });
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

  if (loaded.kind === 'done') {
    return (
      <View style={styles.done}>
        <Text style={styles.doneTitle}>Today&apos;s map is done</Text>
        {loaded.score !== null && (
          <Text style={styles.doneScore}>
            {formatNumber(loaded.score)} <Text style={styles.doneMax}>/ {formatNumber(MAX_GAME_SCORE)}</Text>
          </Text>
        )}
        <Text style={styles.doneNote}>New cities at midnight.</Text>
        <Pressable style={styles.doneButton} onPress={exit} accessibilityRole="button">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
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
      onResultsMainMenu={leaveToMenu}
    />
  );
}

const styles = StyleSheet.create({
  done: { flex: 1, backgroundColor: '#04060c', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  doneTitle: { color: '#b8c4d9', fontSize: 15, fontWeight: '700' },
  doneScore: { color: '#ffffff', fontSize: 40, fontWeight: '900', marginTop: 6 },
  doneMax: { color: '#b8c4d9', fontSize: 18, fontWeight: '700' },
  doneNote: { color: '#b8c4d9', fontSize: 13, marginTop: 10 },
  doneButton: {
    marginTop: 20,
    height: 44,
    paddingHorizontal: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  doneButtonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
