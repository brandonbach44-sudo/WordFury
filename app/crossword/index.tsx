// app/crossword/index.tsx
//
// Crossword menu (CROSSWORD_PLAN.md 9.1), laid out like the other games'
// menus: Play and Stats tabs that swipe; the daily card (date, the theme on
// Sundays, current and best streak, Play / Continue / View Results, share
// and the countdown), Today's leaderboard, and How to Play with See example.
// No Quick Play: one line says a new crossword comes every day. No clues are
// shown here, so the clock is always fair. A rerun day says so, with a
// note to update for new puzzles (plan 6.1). Stats: streaks and solves, best
// and average times per grid size, average by weekday, the daily calendar
// and lifetime totals.

import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Flame, Share2, Trophy } from 'lucide-react-native';

import { useTheme } from '../../src/shared/ThemeContext';
import { TodayLeaderboardCard } from '../../src/shared/leaderboards/TodayLeaderboardCard';
import DailyCalendar, { type CalendarHistory } from '../../src/shared/DailyCalendar';
import { markIntroSeen, shouldShowIntro } from '../../src/shared/GameIntro';
import { crosswordAccent } from '../../src/shared/gameColors';
import { formatClock } from '../../src/shared/leaderboards/boards';
import { CROSSWORD_RULES, CrosswordHowToPlay } from '../../src/crossword/components/CrosswordHowToPlay';
import { dailyFor, hasPuzzle, puzzleById } from '../../src/crossword/engine/puzzles';
import {
  CrosswordStats,
  DailyHistory,
  SavedGame,
  averageTime,
  dateFromISO,
  getTodayDateString,
  liveStreak,
  loadDailyGame,
  loadDailyHistory,
  loadStats,
  sizeStats,
  totalOfSizes,
} from '../../src/crossword/utils/storage';
import { assistsText, buildShareText } from '../../src/crossword/utils/share';
import { formatDisplayDate, useCountdownToMidnight } from '../../src/mapgame/utils/share';

type Tab = 'play' | 'stats';
const TABS: Tab[] = ['play', 'stats'];
const { width } = Dimensions.get('window');
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "2h 14m", "14m" or "0m". */
function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

export default function CrosswordMenuScreen() {
  const { background, colorBlindMode } = useTheme();
  const { accent: ACCENT, onAccent: ON_ACCENT } = crosswordAccent(background.isDark, colorBlindMode);
  const text = background.textColor;
  const sub = background.secondaryText;

  const [tab, setTab] = useState<Tab>('play');
  const tabAnim = useRef(new Animated.Value(0)).current;
  const [tabAreaHeight, setTabAreaHeight] = useState(0);
  const currentTabIdx = useRef(0);
  const dragBase = useRef(0);

  const selectTab = (k: Tab) => {
    const idx = TABS.indexOf(k);
    currentTabIdx.current = idx;
    setTab(k);
    Animated.spring(tabAnim, { toValue: idx, useNativeDriver: true, tension: 70, friction: 12 }).start();
  };

  // Same swipe as the other menus: drag between Play and Stats, and a
  // right-swipe on Play leaves the game instead of dead-ending.
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderGrant: () => {
        tabAnim.stopAnimation();
        dragBase.current = currentTabIdx.current;
      },
      onPanResponderMove: (_, gs) => {
        const raw = dragBase.current - gs.dx / width;
        tabAnim.setValue(Math.max(0, Math.min(TABS.length - 1, raw)));
      },
      onPanResponderRelease: (_, gs) => {
        const base = dragBase.current;
        if ((gs.dx > 25 || gs.vx > 0.3) && base <= 0) {
          Animated.spring(tabAnim, { toValue: 0, useNativeDriver: true, tension: 70, friction: 12 }).start();
          if (router.canGoBack()) router.back();
          else router.replace('/');
          return;
        }
        let newIdx = Math.round(base);
        if (gs.dx < -25 || gs.vx < -0.3) newIdx = Math.min(Math.floor(base) + 1, TABS.length - 1);
        else if (gs.dx > 25 || gs.vx > 0.3) newIdx = Math.max(Math.ceil(base) - 1, 0);
        currentTabIdx.current = newIdx;
        setTab(TABS[newIdx]);
        Animated.spring(tabAnim, { toValue: newIdx, useNativeDriver: true, tension: 70, friction: 12 }).start();
      },
    }),
  ).current;
  const [stats, setStats] = useState<CrosswordStats | null>(null);
  const [today, setToday] = useState<SavedGame | null>(null);
  const [history, setHistory] = useState<DailyHistory>({});
  const [loading, setLoading] = useState(true);
  const countdown = useCountdownToMidnight();
  const [showIntro, setShowIntro] = useState(false);
  useEffect(() => {
    shouldShowIntro('crossword').then(setShowIntro);
  }, []);
  const closeIntro = useCallback(() => {
    setShowIntro(false);
    markIntroSeen('crossword').catch(() => {});
  }, []);

  const loadAll = useCallback(async () => {
    const date = getTodayDateString();
    const [s, g, h] = await Promise.all([
      loadStats().catch(() => null),
      loadDailyGame(date).catch(() => null),
      loadDailyHistory().catch(() => ({})),
    ]);
    setStats(s);
    setToday(g);
    setHistory(h as DailyHistory);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll]),
  );

  const date = getTodayDateString();
  // Today's puzzle: the one in progress, or the date's own.
  const pick = today && hasPuzzle(today.puzzleId) ? { id: today.puzzleId, rerun: !!today.rerun } : dailyFor(date);
  const todayPuzzle = puzzleById(pick.id);
  const entry = history[date];
  const finishedToday = !!today?.finished || stats?.daily.lastPlayedDate === date;
  const started = !finishedToday && !!today && (today.elapsed > 0 || today.state.letters.some((l) => l !== ''));
  const streak = stats ? liveStreak(stats, date) : 0;
  const fin = today?.finished;
  const result = fin
    ? { solved: fin.solved, seconds: fin.finalSeconds, assists: fin.assists }
    : entry
      ? { solved: entry.solved, seconds: entry.seconds, assists: entry.assists }
      : null;
  const todayLine = result ? (result.solved && result.seconds !== null ? formatClock(result.seconds) : 'Revealed') : '';

  const handleShare = async () => {
    if (!result) return;
    try {
      await Share.share({
        message: buildShareText({
          dateISO: date,
          title: todayPuzzle.title,
          solved: result.solved,
          finalSeconds: result.seconds,
          assists: result.assists,
        }),
      });
    } catch {
      // Dismissed.
    }
  };

  const calendar: CalendarHistory = Object.fromEntries(
    Object.values(history).map((e) => [
      e.dateISO,
      e.solved && e.seconds !== null
        ? { result: 'won' as const, detail: formatClock(e.seconds) }
        : { result: 'lost' as const, detail: 'Revealed' },
    ]),
  );

  const divider = background.isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0,0,0,0.1)';
  const pillBg = background.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const all = stats ? totalOfSizes(stats) : null;
  const anyGames = !!all && all.played > 0;
  const t = (s: number | null) => (s === null ? '--' : formatClock(s));
  const weekdayAvg = stats ? stats.weekdays.map((w) => averageTime(w)) : [];
  const maxAvg = Math.max(1, ...weekdayAvg.map((a) => a ?? 0));

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: background.backgroundColor }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Text style={[styles.backText, { color: sub }]}>← Games</Text>
        </TouchableOpacity>
        <View style={styles.titleWrap} pointerEvents="box-none">
          <Text style={[styles.title, { color: text }]}>Crossword</Text>
        </View>
        <View style={styles.headerPlaceholder} />
      </View>

      <View style={[styles.segmentSwitcher, { backgroundColor: background.cardColor }]}>
        {TABS.map((k) => {
          const on = k === tab;
          return (
            <Pressable
              key={k}
              style={[styles.segmentButton, on && { backgroundColor: background.backgroundColor }]}
              onPress={() => selectTab(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.segmentButtonText, { color: sub }, on && { color: text, fontWeight: '600' }]}>
                {k === 'play' ? 'Play' : 'Stats'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View
        style={styles.tabStripWrapper}
        {...panResponder.panHandlers}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - tabAreaHeight) > 1) setTabAreaHeight(h);
        }}
      >
        <Animated.View
          style={[
            styles.tabStrip,
            tabAreaHeight ? { height: tabAreaHeight } : null,
            { width: width * TABS.length, transform: [{ translateX: Animated.multiply(tabAnim, -width) }] },
          ]}
        >
          <ScrollView style={{ width }} contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.dailyCard,
                { backgroundColor: background.cardColor, borderColor: finishedToday ? ACCENT : background.borderColor },
              ]}
            >
              <Text style={[styles.dailyTitle, { color: text }]}>Daily Crossword</Text>
              <Text style={[styles.dailySubtitle, { color: sub }]}>
                {formatDisplayDate(dateFromISO(date))}
                {todayPuzzle.title ? ` · ${todayPuzzle.title}` : ''}
              </Text>
              {pick.rerun && (
                <Text style={[styles.rerunNote, { color: sub }]}>
                  Rerun. Update Word Fury for new puzzles.
                </Text>
              )}

              {finishedToday && result && (
                <View style={styles.doneInfo}>
                  <Text style={[styles.doneTime, { color: text }]}>{todayLine}</Text>
                  {result.solved && result.assists > 0 && (
                    <Text style={[styles.doneLabel, { color: sub }]}>including {assistsText(result.assists)}</Text>
                  )}
                </View>
              )}

              <View style={styles.pillRow}>
                <StatPill label="Current streak" value={streak} Icon={Flame} iconColor="#e85d04" bg={pillBg} text={text} sub={sub} />
                <StatPill
                  label="Best streak"
                  value={stats?.daily.bestStreak ?? 0}
                  Icon={Trophy}
                  iconColor="#d4a017"
                  bg={pillBg}
                  text={text}
                  sub={sub}
                />
              </View>

              {!finishedToday ? (
                <TouchableOpacity
                  style={[styles.dailyButton, { backgroundColor: ACCENT }]}
                  onPress={() => router.push('/crossword/daily')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  <Text style={[styles.dailyButtonText, { color: ON_ACCENT }]}>
                    {started ? "Continue Today's Crossword" : "Play Today's Crossword"}
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionButton, { backgroundColor: background.backgroundColor, borderColor: background.borderColor }]}
                      onPress={() => router.push('/crossword/daily')}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.actionText, { color: text }]}>View Results</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.shareButton, { backgroundColor: background.backgroundColor, borderColor: background.borderColor }]}
                      onPress={handleShare}
                      activeOpacity={0.8}
                      accessibilityLabel="Share today's result"
                    >
                      <Share2 size={18} color={text} />
                    </TouchableOpacity>
                  </View>
                  <View style={[styles.countdown, { borderTopColor: divider }]}>
                    <Text style={[styles.countdownLabel, { color: sub }]}>Next crossword in</Text>
                    <Text style={[styles.countdownTime, { color: text }]}>{countdown}</Text>
                  </View>
                </>
              )}
            </View>

            <TodayLeaderboardCard gameId="crossword" />

            <Text style={[styles.everyDay, { color: sub }]}>A new crossword every day.</Text>

            <View style={[styles.rulesCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
              <View style={styles.rulesHeader}>
                <Text style={[styles.rulesTitle, { color: text }]}>How to Play</Text>
                <Pressable onPress={() => setShowIntro(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.rulesLink, { color: text }]}>See example</Text>
                </Pressable>
              </View>
              {CROSSWORD_RULES.map((rule, i) => (
                <View key={i} style={styles.ruleRow}>
                  <Text style={[styles.ruleNum, { color: text }]}>{i + 1}</Text>
                  <Text style={[styles.ruleText, { color: sub }]}>{rule}</Text>
                </View>
              ))}
            </View>
            <View style={{ height: 40 }} />
          </ScrollView>

          <ScrollView style={{ width }} contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
            {loading ? (
              <ActivityIndicator color={text} style={{ marginTop: 20 }} />
            ) : anyGames && stats && all ? (
              <>
                <Text style={[styles.sectionTitle, { color: text }]}>Daily Crossword</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Current Streak', value: `${streak}` },
                    { label: 'Best Streak', value: `${stats.daily.bestStreak}` },
                    { label: 'Solved', value: `${all.solved}` },
                  ]}
                />
                <StatsGrid
                  background={background}
                  items={[
                    { label: 'Solved With No Help', value: `${all.clean}` },
                    { label: 'Longest No-help Run', value: `${stats.noHelp.best}` },
                  ]}
                />
                <Text style={[styles.sectionTitle, { color: text, marginTop: 25 }]}>Times</Text>
                {[
                  { key: '5', name: 'Mon to Sat', grid: '5x5' },
                  { key: '7', name: 'Sunday', grid: '7x7' },
                ].map((row) => {
                  const s = sizeStats(stats, row.key);
                  return (
                    <View
                      key={row.key}
                      style={[styles.sizeRow, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
                    >
                      <View style={styles.sizeName}>
                        <Text style={{ color: text, fontSize: 15, fontWeight: '700' }}>{row.name}</Text>
                        <Text style={{ color: sub, fontSize: 11 }}>{row.grid}</Text>
                      </View>
                      {[
                        ['Solved', `${s.solved}`],
                        ['Best Time', t(s.bestTime)],
                        ['Average', t(averageTime(s))],
                      ].map(([l, v]) => (
                        <View key={l} style={styles.sizeCell}>
                          <Text style={[styles.sizeValue, { color: text }]}>{v}</Text>
                          <Text style={[styles.sizeLabel, { color: sub }]}>{l}</Text>
                        </View>
                      ))}
                    </View>
                  );
                })}

                <Text style={[styles.sectionTitle, { color: text, marginTop: 25 }]}>Average by Weekday</Text>
                <View
                  style={[styles.bars, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
                  accessible
                  accessibilityLabel={WEEKDAYS.map((d, i) => `${d} ${weekdayAvg[i] === null ? 'none' : formatClock(weekdayAvg[i]!)}`).join(', ')}
                >
                  {WEEKDAYS.map((d, i) => {
                    const a = weekdayAvg[i];
                    return (
                      <View key={d} style={styles.barCol}>
                        <Text style={[styles.barValue, { color: text }]}>{a === null ? '-' : formatClock(a)}</Text>
                        <View style={styles.barTrack}>
                          <View
                            style={[styles.bar, { height: a === null ? 2 : Math.max(4, (a / maxAvg) * 70), backgroundColor: a === null ? divider : ACCENT }]}
                          />
                        </View>
                        <Text style={[styles.barDay, { color: sub }]}>{d}</Text>
                      </View>
                    );
                  })}
                </View>

                <Text style={[styles.sectionTitle, { color: text, marginTop: 25 }]}>Daily History</Text>
                <View style={{ paddingHorizontal: 4, marginBottom: 8 }}>
                  <DailyCalendar
                    history={calendar}
                    accentColor={ACCENT}
                    textColor={text}
                    secondaryTextColor={sub}
                    cardColor={background.cardColor}
                    borderColor={background.borderColor}
                  />
                </View>
                <Text style={[styles.sectionTitle, { color: text, marginTop: 28 }]}>Lifetime</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Puzzles', value: `${stats.lifetime.puzzles}` },
                    { label: 'Words Filled', value: stats.lifetime.wordsFilled.toLocaleString('en-US') },
                    { label: 'Total Time', value: formatDuration(stats.lifetime.totalSeconds) },
                  ]}
                />
              </>
            ) : (
              <Text style={[styles.emptyText, { color: sub }]}>No stats yet. Play today&apos;s crossword to get started!</Text>
            )}
            <View style={{ height: 40 }} />
          </ScrollView>
        </Animated.View>
      </View>

      <CrosswordHowToPlay visible={showIntro} onClose={closeIntro} />
    </SafeAreaView>
  );
}

function StatPill(p: {
  label: string;
  value: number;
  Icon: React.ComponentType<{ size: number; color: string }>;
  iconColor: string;
  bg: string;
  text: string;
  sub: string;
}) {
  return (
    <View style={[styles.pill, { backgroundColor: p.bg }]}>
      <Text style={[styles.pillLabel, { color: p.sub }]}>{p.label}</Text>
      <View style={styles.pillValueRow}>
        <p.Icon size={18} color={p.iconColor} />
        <Text style={[styles.pillValue, { color: p.text }]}>{p.value}</Text>
      </View>
    </View>
  );
}

type Bg = ReturnType<typeof useTheme>['background'];

function BoxRow({ items, background }: { items: { label: string; value: string }[]; background: Bg }) {
  return (
    <View style={styles.streakRow}>
      {items.map(({ label, value }) => (
        <View
          key={label}
          style={[styles.streakBox, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={[styles.streakNum, { color: background.textColor }]}
          >
            {value}
          </Text>
          <Text style={[styles.streakLbl, { color: background.secondaryText }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function StatsGrid({ items, background }: { items: { label: string; value: string }[]; background: Bg }) {
  return (
    <View style={styles.statsGrid}>
      {items.map(({ label, value }) => (
        <View
          key={label}
          style={[styles.statsCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={[styles.statsValue, { color: background.textColor }]}
          >
            {value}
          </Text>
          <Text style={[styles.statsLabel, { color: background.secondaryText }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
  },
  backButton: { padding: 8, zIndex: 1 },
  backText: { fontSize: 16, fontWeight: '500' },
  headerPlaceholder: { width: 60, zIndex: 1 },
  titleWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  title: { fontSize: 22, fontWeight: 'bold' },
  segmentSwitcher: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginTop: 4,
    marginBottom: 8,
    borderRadius: 999,
    padding: 4,
  },
  segmentButton: { paddingVertical: 8, paddingHorizontal: 24, borderRadius: 999 },
  segmentButtonText: { fontSize: 14, fontWeight: '500' },
  tabStripWrapper: { flex: 1, overflow: 'hidden', alignItems: 'flex-start' },
  tabStrip: { flex: 1, flexDirection: 'row' },
  tabContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  dailyCard: { borderRadius: 16, padding: 20, borderWidth: 2, marginBottom: 24 },
  dailyTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center' },
  dailySubtitle: { fontSize: 14, marginBottom: 16, textAlign: 'center' },
  doneInfo: { alignItems: 'center', paddingBottom: 12 },
  doneTime: { fontSize: 44, fontWeight: 'bold', fontVariant: ['tabular-nums'] },
  doneLabel: { fontSize: 13, marginTop: 2 },
  pillRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 16 },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, minWidth: 100, alignItems: 'center' },
  pillLabel: { fontSize: 11, marginBottom: 2 },
  pillValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillValue: { fontSize: 18, fontWeight: '600' },
  dailyButton: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center' },
  dailyButtonText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  actionButton: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', borderWidth: 1.5 },
  actionText: { fontSize: 14, fontWeight: '600' },
  shareButton: { borderRadius: 12, padding: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  countdown: { alignItems: 'center', paddingTop: 12, borderTopWidth: 1 },
  countdownLabel: { fontSize: 12, marginBottom: 4 },
  countdownTime: { fontSize: 20, fontWeight: '600' },
  sectionLabel: { fontSize: 16, fontWeight: 'bold', marginBottom: 10, marginTop: 8 },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    borderWidth: 2,
  },
  modeAccent: { width: 5, height: 40, borderRadius: 3, marginRight: 14 },
  modeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  modeTitle: { fontSize: 17, fontWeight: 'bold' },
  modeDesc: { fontSize: 13 },
  inProgress: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  inProgressText: { fontSize: 11, fontWeight: '700' },
  bestTime: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bestLabel: { fontSize: 11 },
  rulesCard: { borderRadius: 16, borderWidth: 1, padding: 20, marginBottom: 16, marginTop: 14 },
  rulesHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  rulesTitle: { fontSize: 18, fontWeight: 'bold' },
  rulesLink: { fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  ruleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  ruleNum: { fontSize: 18, fontWeight: 'bold', width: 28 },
  ruleText: { fontSize: 14, flex: 1 },
  sectionTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 12 },
  streakRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  streakBox: { flex: 1, borderRadius: 12, borderWidth: 1, padding: 12, alignItems: 'center', justifyContent: 'center' },
  streakNum: { fontSize: 26, fontWeight: '900', textAlign: 'center' },
  streakLbl: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  statsCard: {
    width: '48%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsValue: { fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center' },
  statsLabel: { fontSize: 12, textAlign: 'center' },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  sizeName: { width: 86, fontSize: 15, fontWeight: '700' },
  sizeCell: { flex: 1, alignItems: 'center' },
  sizeValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sizeLabel: { fontSize: 11 },
  emptyText: { fontSize: 14, marginTop: 8 },
  funLine: { fontSize: 13, fontStyle: 'italic', textAlign: 'center', marginTop: 4 },
  everyDay: { fontSize: 14, textAlign: 'center', marginTop: 4, marginBottom: 4 },
  rerunNote: { fontSize: 13, textAlign: 'center', marginBottom: 12 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', borderRadius: 12, borderWidth: 1, padding: 12, gap: 6 },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: { width: '70%', height: 70, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 4 },
  barValue: { fontSize: 11, fontWeight: '700', marginBottom: 3, fontVariant: ['tabular-nums'] },
  barDay: { fontSize: 11, marginTop: 4 },
});
