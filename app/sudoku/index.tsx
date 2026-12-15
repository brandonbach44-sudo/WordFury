// app/sudoku/index.tsx
//
// Sudoku menu (SUDOKU_PLAN.md 7.5), laid out like the other games' menus:
// Play and Stats tabs; the daily card (Play, Continue, or today's time with
// View Results, share and the countdown), Today's leaderboard, Quick Play
// with a level picker (best time and an in-progress marker per level), How
// to Play with the intro; then stats, the daily calendar and achievements
// (none yet, plan 10.3).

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
import { FallingLetters } from '../../src/shared/FallingLetters';
import DailyCalendar, { type CalendarHistory } from '../../src/shared/DailyCalendar';
import GameIntro, { markIntroSeen, shouldShowIntro } from '../../src/shared/GameIntro';
import { SUDOKU_INK } from '../../src/shared/gameColors';
import { formatClock } from '../../src/shared/leaderboards/boards';
import { LEVELS, type Level } from '../../src/sudoku/engine/board';
import {
  DailyHistory,
  LevelStats,
  SavedGame,
  SudokuStats,
  averageTime,
  getTodayDateString,
  liveStreak,
  loadDailyGame,
  loadDailyHistory,
  loadQuickInProgress,
  loadStats,
  totalOf,
} from '../../src/sudoku/utils/storage';
import { SUDOKU_ACHIEVEMENTS } from '../../src/sudoku/utils/achievements';
import { LEVEL_LABELS, buildShareText, placedLine } from '../../src/sudoku/utils/share';
import { formatDisplayDate, useCountdownToMidnight } from '../../src/mapgame/utils/share';

type Tab = 'play' | 'stats';
const TABS: Tab[] = ['play', 'stats'];
const { width } = Dimensions.get('window');

const LEVEL_NOTES: Record<Level, string> = {
  easy: 'Gentle start, no notes needed',
  medium: 'Needs a few notes',
  hard: 'Advanced patterns, no guessing',
};

const RULES = [
  'Fill the grid so every row, column and 3x3 box has 1 to 9 once.',
  'Tap a cell, then a number. Turn on Notes to pencil in options.',
  'Every puzzle has one answer and never needs a guess.',
  'Solve it to reveal the day’s hidden word.',
];

export default function SudokuMenuScreen() {
  const { background } = useTheme();
  const INK = background.isDark ? SUDOKU_INK.dark : SUDOKU_INK.light;
  const ON_INK = background.isDark ? SUDOKU_INK.light : SUDOKU_INK.dark;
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
  const [stats, setStats] = useState<SudokuStats | null>(null);
  const [today, setToday] = useState<SavedGame | null>(null);
  const [history, setHistory] = useState<DailyHistory>({});
  const [inProgress, setInProgress] = useState<Record<Level, boolean>>({ easy: false, medium: false, hard: false });
  const [loading, setLoading] = useState(true);
  const countdown = useCountdownToMidnight();

  const [showIntro, setShowIntro] = useState(false);
  useEffect(() => {
    shouldShowIntro('sudoku').then(setShowIntro);
  }, []);
  const closeIntro = useCallback(() => {
    setShowIntro(false);
    markIntroSeen('sudoku').catch(() => {});
  }, []);

  const loadAll = useCallback(async () => {
    const date = getTodayDateString();
    const [s, g, h, ip] = await Promise.all([
      loadStats().catch(() => null),
      loadDailyGame(date).catch(() => null),
      loadDailyHistory().catch(() => ({})),
      loadQuickInProgress().catch(() => ({ easy: false, medium: false, hard: false })),
    ]);
    setStats(s);
    setToday(g);
    setHistory(h as DailyHistory);
    setInProgress(ip);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll]),
  );

  const date = getTodayDateString();
  const entry = history[date];
  const finishedToday = !!today?.finished || stats?.daily.lastPlayedDate === date;
  const started = !finishedToday && !!today && (today.state.undo.length > 0 || today.elapsed > 0);
  const streak = stats ? liveStreak(stats, date) : 0;
  const fin = today?.finished;
  const todayLine = fin
    ? fin.solved && fin.finalSeconds !== null
      ? formatClock(fin.finalSeconds)
      : 'Revealed'
    : entry
      ? entry.solved && entry.seconds !== null
        ? formatClock(entry.seconds)
        : 'Revealed'
      : '';

  const handleShare = async () => {
    const f = fin;
    const message = f
      ? buildShareText({
          level: 'medium',
          dateISO: date,
          solved: f.solved,
          clockSeconds: f.clockSeconds,
          finalSeconds: f.finalSeconds,
          assists: f.assists,
        })
      : entry
        ? buildShareText({
            level: entry.level,
            dateISO: date,
            solved: entry.solved,
            clockSeconds: entry.clockSeconds,
            finalSeconds: entry.seconds,
            assists: entry.assists,
          })
        : null;
    if (!message) return;
    try {
      await Share.share({ message });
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
  const daily = stats ? totalOf(stats.daily.levels) : null;
  const anyGames = !!stats && (totalOf(stats.daily.levels).played > 0 || totalOf(stats.quickplay.levels).played > 0);
  const t = (s: number | null) => (s === null ? '--' : formatClock(s));
  const funLine = stats ? placedLine(stats.lifetime.digitsPlaced, stats.lifetime.solved) : null;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: background.backgroundColor }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />
      <FallingLetters />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Text style={[styles.backText, { color: sub }]}>← Games</Text>
        </TouchableOpacity>
        <View style={styles.titleWrap} pointerEvents="box-none">
          <Text style={[styles.title, { color: text }]}>Sudoku</Text>
        </View>
        <View style={styles.headerPlaceholder} />
      </View>

      <View style={[styles.segmentSwitcher, { backgroundColor: background.cardColor }]}>
        {(['play', 'stats'] as Tab[]).map((k) => {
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
                { backgroundColor: background.cardColor, borderColor: finishedToday ? INK : background.borderColor },
              ]}
            >
              <Text style={[styles.dailyTitle, { color: text }]}>Daily Sudoku</Text>
              <Text style={[styles.dailySubtitle, { color: sub }]}>{formatDisplayDate()} · Medium</Text>

              {finishedToday && (
                <View style={styles.doneInfo}>
                  <Text style={[styles.doneTime, { color: text }]}>{todayLine}</Text>
                  {(fin ? fin.assists : (entry?.assists ?? 0)) > 0 && fin?.solved !== false && (
                    <Text style={[styles.doneLabel, { color: sub }]}>
                      including {fin ? fin.assists : entry?.assists}{' '}
                      {(fin ? fin.assists : entry?.assists) === 1 ? 'hint' : 'hints'}
                    </Text>
                  )}
                </View>
              )}

              <View style={styles.pillRow}>
                <StatPill
                  label="Current streak"
                  value={streak}
                  Icon={Flame}
                  iconColor="#e85d04"
                  bg={pillBg}
                  text={text}
                  sub={sub}
                />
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
                  style={[styles.dailyButton, { backgroundColor: INK }]}
                  onPress={() => router.push('/sudoku/daily')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  <Text style={[styles.dailyButtonText, { color: ON_INK }]}>
                    {started ? "Continue Today's Puzzle" : "Play Today's Puzzle"}
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[
                        styles.actionButton,
                        { backgroundColor: background.backgroundColor, borderColor: background.borderColor },
                      ]}
                      onPress={() => router.push('/sudoku/daily')}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.actionText, { color: text }]}>View Results</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.shareButton,
                        { backgroundColor: background.backgroundColor, borderColor: background.borderColor },
                      ]}
                      onPress={handleShare}
                      activeOpacity={0.8}
                      accessibilityLabel="Share today's result"
                    >
                      <Share2 size={18} color={text} />
                    </TouchableOpacity>
                  </View>
                  <View style={[styles.countdown, { borderTopColor: divider }]}>
                    <Text style={[styles.countdownLabel, { color: sub }]}>Next puzzle in</Text>
                    <Text style={[styles.countdownTime, { color: text }]}>{countdown}</Text>
                  </View>
                </>
              )}
            </View>

            <TodayLeaderboardCard gameId="sudoku" />

            <Text style={[styles.sectionLabel, { color: text }]}>Quick Play</Text>
            {LEVELS.map((lv) => {
              const best = stats?.quickplay.levels[lv].bestTime ?? null;
              return (
                <TouchableOpacity
                  key={lv}
                  style={[
                    styles.modeCard,
                    { backgroundColor: background.cardColor, borderColor: background.borderColor },
                  ]}
                  onPress={() => router.push({ pathname: '/sudoku/practice', params: { level: lv } })}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${LEVEL_LABELS[lv]}${inProgress[lv] ? ', in progress' : ''}${best !== null ? `, best ${formatClock(best)}` : ''}`}
                >
                  <View
                    style={[
                      styles.modeAccent,
                      { backgroundColor: INK, opacity: lv === 'easy' ? 0.4 : lv === 'medium' ? 0.7 : 1 },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <View style={styles.modeTitleRow}>
                      <Text style={[styles.modeTitle, { color: text }]}>{LEVEL_LABELS[lv]}</Text>
                      {inProgress[lv] && (
                        <View style={[styles.inProgress, { backgroundColor: pillBg }]}>
                          <Text style={[styles.inProgressText, { color: text }]}>In progress</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.modeDesc, { color: sub }]}>{LEVEL_NOTES[lv]}</Text>
                  </View>
                  {best !== null && (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.bestTime, { color: text }]}>{formatClock(best)}</Text>
                      <Text style={[styles.bestLabel, { color: sub }]}>best</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}

            <View
              style={[styles.rulesCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
            >
              <View style={styles.rulesHeader}>
                <Text style={[styles.rulesTitle, { color: text }]}>How to Play</Text>
                <Pressable onPress={() => setShowIntro(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.rulesLink, { color: text }]}>See example</Text>
                </Pressable>
              </View>
              {RULES.map((rule, i) => (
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
            ) : anyGames && stats && daily ? (
              <>
                <Text style={[styles.sectionTitle, { color: text }]}>Daily Sudoku</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Current Streak', value: `${streak}` },
                    { label: 'Best Streak', value: `${stats.daily.bestStreak}` },
                    { label: 'Solved', value: `${daily.solved}` },
                  ]}
                />
                <StatsGrid
                  background={background}
                  items={[
                    { label: 'Best Time', value: t(daily.bestTime) },
                    { label: 'Average Time', value: t(averageTime(daily)) },
                    { label: 'No-hint Solves', value: `${daily.clean}` },
                    { label: 'Revealed', value: `${daily.revealed}` },
                  ]}
                />
                <Text style={[styles.sectionTitle, { color: text, marginTop: 25 }]}>Daily History</Text>
                <View style={{ paddingHorizontal: 4, marginBottom: 8 }}>
                  <DailyCalendar
                    history={calendar}
                    accentColor={INK}
                    textColor={text}
                    secondaryTextColor={sub}
                    cardColor={background.cardColor}
                    borderColor={background.borderColor}
                  />
                </View>
                <Text style={[styles.sectionTitle, { color: text, marginTop: 28 }]}>Quick Play</Text>
                {LEVELS.map((lv) => (
                  <LevelRow key={lv} level={lv} s={stats.quickplay.levels[lv]} background={background} />
                ))}
                <Text style={[styles.sectionTitle, { color: text, marginTop: 28 }]}>Lifetime</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Puzzles Solved', value: `${stats.lifetime.solved}` },
                    { label: 'Numbers Placed', value: stats.lifetime.digitsPlaced.toLocaleString('en-US') },
                    { label: 'Words Found', value: `${stats.lifetime.wordsSeen.length}` },
                  ]}
                />
                {funLine && <Text style={[styles.funLine, { color: sub }]}>{funLine}</Text>}
              </>
            ) : (
              <Text style={[styles.emptyText, { color: sub }]}>No stats yet. Play Sudoku to get started!</Text>
            )}
            <Text style={[styles.sectionTitle, { color: text, marginTop: 25 }]}>
              Achievements ({0}/{SUDOKU_ACHIEVEMENTS.length})
            </Text>
            <Text style={[styles.emptyText, { color: sub }]}>Sudoku achievements are on the way.</Text>
            <View style={{ height: 40 }} />
          </ScrollView>
        </Animated.View>
      </View>

      <GameIntro
        visible={showIntro}
        onClose={closeIntro}
        accentColor={INK}
        onAccentColor={ON_INK}
        cards={[
          {
            heading: 'Fill every row, column and box',
            body: 'Each row, column and 3x3 box gets the numbers 1 to 9, once each. Some are given; you find the rest.',
            visual: <MiniRow digits="5 3 _ _ 7 _ _ _ _" text={text} border={sub} />,
          },
          {
            heading: 'Tap a square, then a number',
            body: 'Turn on Notes to pencil in options. Stuck? A hint shows one square and why, for 30 seconds on your time.',
          },
          {
            heading: 'One answer, no guessing',
            body: 'Every puzzle has exactly one solution, and you can always reach it by logic. Everyone gets the same Medium puzzle each day.',
          },
          {
            heading: 'A hidden word in every grid',
            body: 'Solve it and the numbers turn to letters. The middle row spells the day’s hidden word.',
            visual: <MiniRow digits="S U D O K U" text={text} border={sub} />,
          },
        ]}
      />
    </SafeAreaView>
  );
}

function MiniRow({ digits, text, border }: { digits: string; text: string; border: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {digits.split(' ').map((d, i) => (
        <View
          key={i}
          style={{
            width: 26,
            height: 26,
            borderWidth: 1,
            borderColor: border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: text, fontWeight: '800', fontSize: 15 }}>{d === '_' ? '' : d}</Text>
        </View>
      ))}
    </View>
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

function LevelRow({ level, s, background }: { level: Level; s: LevelStats; background: Bg }) {
  const avg = averageTime(s);
  return (
    <View style={[styles.levelRow, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
      <Text style={[styles.levelName, { color: background.textColor }]}>{LEVEL_LABELS[level]}</Text>
      {[
        ['Solved', `${s.solved}`],
        ['Best', s.bestTime === null ? '--' : formatClock(s.bestTime)],
        ['Average', avg === null ? '--' : formatClock(avg)],
      ].map(([l, v]) => (
        <View key={l} style={styles.levelCell}>
          <Text style={[styles.levelValue, { color: background.textColor }]}>{v}</Text>
          <Text style={[styles.levelLabel, { color: background.secondaryText }]}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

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
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  levelName: { width: 72, fontSize: 15, fontWeight: '700' },
  levelCell: { flex: 1, alignItems: 'center' },
  levelValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  levelLabel: { fontSize: 11 },
  emptyText: { fontSize: 14, marginTop: 8 },
  funLine: { fontSize: 13, fontStyle: 'italic', textAlign: 'center', marginTop: 4 },
});
