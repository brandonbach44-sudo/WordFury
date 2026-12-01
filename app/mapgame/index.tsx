// Map game menu, Phase 1 stand-in: Play Daily (or today's score) and Quick
// Play. Phase 2 replaces it with the full Word Fury menu (streak, leaderboard,
// How to Play, stats, achievements) and adds the home screen tile; until
// then this is reachable only by the link wordgame://mapgame
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { getTodayDateString } from '../../src/mapgame/utils/generator';
import { isDailyFinished, loadDailyProgress } from '../../src/mapgame/utils/storage';
import { MAX_GAME_SCORE, ROUNDS_PER_GAME } from '../../src/mapgame/utils/scoring';

const SPACE_BG = require('../../assets/mapgame/space-bg.png');

export default function MapGameMenuScreen() {
  const insets = useSafeAreaInsets();
  const [daily, setDaily] = useState<{ played: number; score: number; finished: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadDailyProgress(getTodayDateString()).then((p) => {
        if (!alive) return;
        setDaily({
          played: p?.rounds.length ?? 0,
          score: p?.rounds.reduce((s, r) => s + r.score, 0) ?? 0,
          finished: isDailyFinished(p),
        });
      });
      return () => {
        alive = false;
      };
    }, []),
  );

  const dailyLabel = !daily
    ? ' '
    : daily.finished
      ? `Today: ${daily.score} / ${MAX_GAME_SCORE}`
      : daily.played > 0
        ? `Continue today's map (round ${daily.played + 1} of ${ROUNDS_PER_GAME})`
        : "Play today's map";

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Image source={SPACE_BG} resizeMode="cover" style={StyleSheet.absoluteFill} />
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.back}
          accessibilityLabel="Back"
        >
          <ChevronLeft color="#ffffff" size={26} />
        </Pressable>
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>Map Game</Text>
        <Text style={styles.tagline}>Spin the globe. Pin the city.</Text>
        <Pressable style={[styles.button, styles.buttonStrong]} onPress={() => router.push('/mapgame/daily')}>
          <Text style={[styles.buttonText, styles.buttonTextStrong]}>{dailyLabel}</Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => router.push('/mapgame/practice')}>
          <Text style={styles.buttonText}>Quick Play</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/mapgame/prototype')} style={styles.testLink}>
          <Text style={styles.testLinkText}>Globe test</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#04060c' },
  header: { height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12 },
  title: { color: '#ffffff', fontSize: 40, fontWeight: '900' },
  tagline: { color: '#b8c4d9', fontSize: 16, fontWeight: '600', marginBottom: 18 },
  button: {
    alignSelf: 'stretch',
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  buttonStrong: { backgroundColor: '#ffd23f', borderColor: '#ffd23f' },
  buttonText: { color: '#ffffff', fontSize: 17, fontWeight: '800' },
  buttonTextStrong: { color: '#1a1a1a' },
  testLink: { marginTop: 18, padding: 8 },
  testLinkText: { color: '#8e9bb3', fontSize: 13, textDecorationLine: 'underline' },
});
