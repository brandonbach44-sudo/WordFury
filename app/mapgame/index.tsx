// app/mapgame/index.tsx
//
// Map Fury menu (plan 7.3), laid out like the other games' menus: a Play /
// Stats switcher that swipes, the daily card (Play, Continue, or today's
// result with share and the countdown), Today's leaderboard, Quick Play, How
// to Play with "See example", then stats, the daily calendar and
// achievements. The globe test screen stays reachable only by its link,
// wordgame://mapgame/prototype.

import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import { AchievementIcon } from '../../src/shared/AchievementIcon';
import DailyCalendar, { type CalendarHistory } from '../../src/shared/DailyCalendar';
import GameIntro, { markIntroSeen, shouldShowIntro } from '../../src/shared/GameIntro';
import { accentForGame } from '../../src/shared/gameColors';
import { getTodayDateString } from '../../src/mapgame/utils/dates';
import {
  DailyHistory,
  DailyProgress,
  MapGameStats,
  ModeStats,
  SCORE_BUCKETS,
  averageMissKm,
  averageScore,
  rightCountryPercent,
  scoreBucket,
  isDailyFinished,
  lifetimeStats,
  liveStreak,
  loadDailyHistory,
  loadDailyProgress,
  loadMapGameStats,
} from '../../src/mapgame/utils/storage';
import {
  MAPGAME_ACHIEVEMENTS,
  getUnlockedAchievements,
  syncAchievementsFromStats,
  type Achievement,
} from '../../src/mapgame/utils/achievements';
import { MAX_GAME_SCORE, ROUNDS_PER_GAME, ROUND_MULTIPLIERS } from '../../src/mapgame/utils/scoring';
import {
  buildShareText,
  formatDisplayDate,
  missesAroundEarthLine,
  useCountdownToMidnight,
} from '../../src/mapgame/utils/share';
import { formatNumber } from '../../src/mapgame/components/RevealCard';

const { width } = Dimensions.get('window');
type Tab = 'play' | 'stats';
const TABS: Tab[] = ['play', 'stats'];
const TAB_LABELS: Record<Tab, string> = { play: 'Play', stats: 'Stats' };

const DailyStatPill = ({
  label,
  value,
  icon: Icon,
  iconColor,
  highlight = false,
  secondaryText,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ size: number; color: string }>;
  iconColor: string;
  highlight?: boolean;
  secondaryText: string;
}) => {
  const { background } = useTheme();
  const { isDark, textColor } = background;
  return (
    <View style={[styles.dailyStatPill, isDark && { backgroundColor: 'rgba(255, 255, 255, 0.08)' }, highlight && styles.dailyStatPillHighlight]}>
      <Text style={[styles.dailyStatPillLabel, { color: isDark ? textColor : secondaryText }]}>{label}</Text>
      <View style={styles.dailyStatPillValueRow}>
        <Icon size={18} color={iconColor} />
        <Text style={[styles.dailyStatPillValue, isDark && { color: textColor }]}>{value}</Text>
      </View>
    </View>
  );
};

/** The intro cards' small pictures, drawn with plain views. */
function MiniTiles({ word, caption, textColor }: { word: string; caption: string; textColor: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from(word).map((ch, i) => (
          <View key={i} style={styles.miniTile}>
            <Text style={styles.miniTileText}>{ch}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: textColor, marginTop: 6, fontSize: 14, fontWeight: '600' }}>{caption}</Text>
    </View>
  );
}

/** Points per round at a few distances (from the scoring curve). */
function PointsLadder({ labelColor, captionColor }: { labelColor: string; captionColor: string }) {
  const rows: [string, string, string][] = [
    ['Within 25 km', '100', '#2e9e7a'],
    ['500 km', '85', '#2e9e7a'],
    ['2,000 km', '51', '#e07b1f'],
    ['6,000 km', '14', '#d94352'],
  ];
  return (
    <View style={{ alignSelf: 'stretch', paddingHorizontal: 24 }}>
      {rows.map(([km, pts, color]) => (
        <View key={km} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
          <Text style={{ color: labelColor, fontSize: 14 }}>{km}</Text>
          <Text style={{ color, fontSize: 14, fontWeight: '900' }}>{pts} pts</Text>
        </View>
      ))}
      <Text style={{ color: captionColor, fontSize: 12, marginTop: 4, textAlign: 'center' }}>points per round</Text>
    </View>
  );
}

function MultiplierRow({ accent }: { accent: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {ROUND_MULTIPLIERS.map((m, i) => (
        <View key={i} style={[styles.multChip, { borderColor: accent, backgroundColor: m > 1 ? accent : 'transparent' }]}>
          <Text style={[styles.multText, { color: m > 1 ? '#ffffff' : accent }]}>x{m}</Text>
        </View>
      ))}
    </View>
  );
}

export default function MapGameMenuScreen() {
  const { background, colorBlindMode } = useTheme();
  const ACCENT = accentForGame('mapgame', colorBlindMode);

  // tab=stats: opened from "+N more achievements" on the game-over page.
  const params = useLocalSearchParams<{ tab?: string }>();
  const startTab: Tab = params.tab === 'stats' ? 'stats' : 'play';
  const [activeTab, setActiveTab] = useState<Tab>(startTab);
  const tabAnim = useRef(new Animated.Value(TABS.indexOf(startTab))).current;
  const [tabAreaHeight, setTabAreaHeight] = useState(0);
  const currentTabIdxRef = useRef(0);
  const dragBase = useRef(0);

  const [stats, setStats] = useState<MapGameStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<DailyProgress | null>(null);
  const [history, setHistory] = useState<DailyHistory>({});
  const [unlocked, setUnlocked] = useState<(Achievement & { unlockedAt: string })[]>([]);
  const countdown = useCountdownToMidnight();

  const [showIntro, setShowIntro] = useState(false);
  useEffect(() => {
    shouldShowIntro('mapgame').then(setShowIntro);
  }, []);
  const closeIntro = useCallback(() => {
    setShowIntro(false);
    markIntroSeen('mapgame').catch(() => {});
  }, []);

  const loadAll = useCallback(async () => {
    const [s, p, h] = await Promise.all([
      loadMapGameStats().catch(() => null),
      loadDailyProgress(getTodayDateString()).catch(() => null),
      loadDailyHistory().catch(() => ({})),
    ]);
    // Achievements the saved stats already earn unlock quietly (plan 11.2),
    // for example from games played before the final list existed.
    if (s) await syncAchievementsFromStats(s).catch(() => {});
    const ach = await getUnlockedAchievements().catch(() => []);
    setStats(s);
    setProgress(p);
    setHistory(h as DailyHistory);
    setUnlocked(ach);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll]),
  );

  useEffect(() => {
    currentTabIdxRef.current = TABS.indexOf(activeTab);
  }, [activeTab]);

  const handleTabPress = (tab: Tab) => {
    const idx = TABS.indexOf(tab);
    setActiveTab(tab);
    Animated.spring(tabAnim, { toValue: idx, useNativeDriver: true, tension: 70, friction: 12 }).start();
  };

  // Same swipe behaviour as the other menus: a right-swipe on the first tab
  // leaves the game instead of dead-ending.
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderGrant: () => {
        tabAnim.stopAnimation();
        dragBase.current = currentTabIdxRef.current;
      },
      onPanResponderMove: (_, gs) => {
        const raw = dragBase.current - gs.dx / width;
        tabAnim.setValue(Math.max(0, Math.min(TABS.length - 1, raw)));
      },
      onPanResponderRelease: (_, gs) => {
        const base = dragBase.current;
        if ((gs.dx > 25 || gs.vx > 0.3) && base <= 0) {
          Animated.spring(tabAnim, { toValue: 0, useNativeDriver: true, tension: 70, friction: 12 }).start();
          router.back();
          return;
        }
        let newIdx = Math.round(base);
        if (gs.dx < -25 || gs.vx < -0.3) newIdx = Math.min(Math.floor(base) + 1, TABS.length - 1);
        else if (gs.dx > 25 || gs.vx > 0.3) newIdx = Math.max(Math.ceil(base) - 1, 0);
        currentTabIdxRef.current = newIdx;
        setActiveTab(TABS[newIdx]);
        Animated.spring(tabAnim, { toValue: newIdx, useNativeDriver: true, tension: 70, friction: 12 }).start();
      },
    }),
  ).current;

  const today = getTodayDateString();
  const finishedToday = isDailyFinished(progress) || stats?.daily.lastPlayedDate === today;
  const todayRounds = progress?.rounds ?? [];
  const todayScore = history[today]?.score ?? todayRounds.reduce((s, r) => s + r.score, 0);
  const inProgress = !finishedToday && todayRounds.length > 0;
  const streak = stats ? liveStreak(stats, today) : 0;

  const handleShare = async () => {
    const points = history[today]?.rounds.map((r) => r.points) ?? todayRounds.map((r) => r.points);
    try {
      await Share.share({ message: buildShareText(points, todayScore, today) });
    } catch {
      // Dismissed.
    }
  };

  const calendar: CalendarHistory = Object.fromEntries(
    Object.values(history).map((e) => [e.dateISO, { result: 'played' as const, detail: `${e.score} / ${MAX_GAME_SCORE}` }]),
  );
  const life = stats ? lifetimeStats(stats) : null;
  const anyGames = (life?.gamesPlayed ?? 0) > 0;
  const kmLabel = (km: number | null) => (km === null ? '--' : `${formatNumber(km)} km`);
  const missLabel = (m: ModeStats) => (m.gamesPlayed ? `${formatNumber(averageMissKm(m))} km` : '--');
  const percentLabel = (m: ModeStats) => (m.gamesPlayed ? `${rightCountryPercent(m)}%` : '--');
  const missesLine = life ? missesAroundEarthLine(life.totalKm, life.gamesPlayed) : null;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: background.backgroundColor }]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />
      <FallingLetters />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Text style={[styles.backText, { color: background.secondaryText }]}>← Games</Text>
        </TouchableOpacity>
        <View style={styles.titleWrap} pointerEvents="box-none">
          <Text style={[styles.title, { color: background.textColor }]}>Map Fury</Text>
        </View>
        <View style={styles.headerPlaceholder} />
      </View>

      <View style={[styles.segmentSwitcher, { backgroundColor: background.cardColor }]}>
        {TABS.map((tab) => {
          const isActive = tab === activeTab;
          return (
            <Pressable
              key={tab}
              style={[styles.segmentButton, isActive && { backgroundColor: background.backgroundColor }]}
              onPress={() => handleTabPress(tab)}
            >
              <Text
                style={[
                  styles.segmentButtonText,
                  { color: background.secondaryText },
                  isActive && { color: background.textColor, fontWeight: '600' },
                ]}
              >
                {TAB_LABELS[tab]}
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
          {/* ── PLAY TAB ── */}
          <ScrollView style={{ width }} contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.dailyCard,
                { backgroundColor: background.cardColor, borderColor: finishedToday ? ACCENT : background.borderColor },
              ]}
            >
              <Text style={[styles.dailyTitle, { color: background.textColor }]}>Daily Map Fury</Text>
              <Text style={[styles.dailySubtitle, { color: background.secondaryText }]}>{formatDisplayDate()}</Text>

              {finishedToday && (
                <View style={styles.dailyCompletedInfo}>
                  <Text style={[styles.dailyCompletedScore, { color: ACCENT }]}>{todayScore}</Text>
                  <Text style={[styles.dailyCompletedLabel, { color: background.secondaryText }]}>
                    Today's score, of {formatNumber(MAX_GAME_SCORE)}
                  </Text>
                </View>
              )}

              <View style={styles.dailyStatPillRow}>
                <DailyStatPill
                  label="Current streak"
                  value={streak}
                  icon={Flame}
                  iconColor="#e85d04"
                  highlight
                  secondaryText={background.secondaryText}
                />
                <DailyStatPill
                  label="Best streak"
                  value={stats?.daily.bestStreak ?? 0}
                  icon={Trophy}
                  iconColor="#d4a017"
                  secondaryText={background.secondaryText}
                />
              </View>

              {!finishedToday && (
                <TouchableOpacity
                  style={[styles.dailyButton, { backgroundColor: ACCENT }]}
                  onPress={() => router.push('/mapgame/daily')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.dailyButtonText}>
                    {inProgress
                      ? `Continue Today's Map (round ${todayRounds.length + 1} of ${ROUNDS_PER_GAME})`
                      : "Play Today's Map"}
                  </Text>
                </TouchableOpacity>
              )}

              {finishedToday && (
                <View style={styles.dailyActionRow}>
                  <TouchableOpacity
                    style={[styles.dailyActionButton, { backgroundColor: background.backgroundColor, borderColor: background.borderColor }]}
                    onPress={() => router.push('/mapgame/daily')}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.dailyActionText, { color: background.textColor }]}>View Results</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dailyShareIconButton, { backgroundColor: background.backgroundColor, borderColor: background.borderColor }]}
                    onPress={handleShare}
                    activeOpacity={0.8}
                    accessibilityLabel="Share today's result"
                  >
                    <Share2 size={18} color={background.textColor} />
                  </TouchableOpacity>
                </View>
              )}

              {finishedToday && (
                <View style={[styles.dailyCountdownContainer, { borderTopColor: background.isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0,0,0,0.1)' }]}>
                  <Text style={[styles.dailyCountdownLabel, { color: background.secondaryText }]}>Next map in</Text>
                  <Text style={[styles.dailyCountdownTime, { color: background.textColor }]}>{countdown}</Text>
                </View>
              )}
            </View>

            <TodayLeaderboardCard gameId="mapgame" />

            <Text style={[styles.sectionLabel, { color: background.textColor }]}>Quick Play</Text>
            <TouchableOpacity
              style={[styles.modeCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
              onPress={() => router.push('/mapgame/practice')}
              activeOpacity={0.8}
            >
              <View style={[styles.modeAccent, { backgroundColor: ACCENT }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeTitle, { color: background.textColor }]}>Five New Cities</Text>
                <Text style={[styles.modeDesc, { color: background.secondaryText }]}>
                  Same rounds and multipliers as the daily, unlimited replays
                </Text>
              </View>
            </TouchableOpacity>

            <View style={[styles.rulesCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
              <View style={styles.rulesHeader}>
                <Text style={[styles.rulesTitle, { color: background.textColor }]}>How to Play</Text>
                <Pressable onPress={() => setShowIntro(true)} hitSlop={8}>
                  <Text style={[styles.rulesExampleLink, { color: ACCENT }]}>See example</Text>
                </Pressable>
              </View>
              {[
                'Each round names a city. Spin and zoom the globe to find it',
                'Tap to drop your pin, tap again to move it, then press Pin It',
                'The closer your pin, the more points: within 25 km is perfect',
                'Rounds get harder, and rounds 3 to 5 count double or triple',
              ].map((rule, i) => (
                <View key={i} style={styles.ruleRow}>
                  <Text style={[styles.ruleNum, { color: ACCENT }]}>{i + 1}</Text>
                  <Text style={[styles.ruleText, { color: background.secondaryText }]}>{rule}</Text>
                </View>
              ))}
            </View>

            <View style={{ height: 40 }} />
          </ScrollView>

          {/* ── STATS TAB ── */}
          <ScrollView style={{ width }} contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
            {loading ? (
              <ActivityIndicator color={ACCENT} style={{ marginTop: 20 }} />
            ) : anyGames && stats && life ? (
              <>
                <Text style={[styles.sectionTitle, { color: background.textColor }]}>Daily Map Fury</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Current Streak', value: `${streak}` },
                    { label: 'Best Streak', value: `${stats.daily.bestStreak}` },
                    { label: 'Average', value: `${averageScore(stats.daily)}` },
                  ]}
                />
                <StatsGrid
                  background={background}
                  items={[
                    { label: 'Dailies Played', value: `${stats.daily.gamesPlayed}` },
                    { label: 'Best Score', value: `${stats.daily.bestScore}` },
                    { label: 'Perfect Pins', value: `${stats.daily.perfectPins}` },
                    { label: 'Average Miss', value: missLabel(stats.daily) },
                    { label: 'Right Country', value: percentLabel(stats.daily) },
                    { label: 'Closest Pin', value: kmLabel(stats.daily.closestKm) },
                  ]}
                />

                <Text style={[styles.sectionTitle, { color: background.textColor, marginTop: 25 }]}>Score Distribution</Text>
                <ScoreDistribution
                  buckets={stats.daily.scoreBuckets}
                  highlight={finishedToday ? scoreBucket(todayScore) : -1}
                  accent={ACCENT}
                  background={background}
                />

                <Text style={[styles.sectionTitle, { color: background.textColor, marginTop: 25 }]}>Daily History</Text>
                <View style={{ paddingHorizontal: 4, marginBottom: 8 }}>
                  <DailyCalendar
                    history={calendar}
                    accentColor={ACCENT}
                    textColor={background.textColor}
                    secondaryTextColor={background.secondaryText}
                    cardColor={background.cardColor}
                    borderColor={background.borderColor}
                  />
                </View>

                <Text style={[styles.sectionTitle, { color: background.textColor, marginTop: 28 }]}>Quick Play</Text>
                <StatsGrid
                  background={background}
                  items={[
                    { label: 'Games Played', value: `${stats.quickplay.gamesPlayed}` },
                    { label: 'Best Score', value: `${stats.quickplay.bestScore}` },
                    { label: 'Average', value: `${averageScore(stats.quickplay)}` },
                    { label: 'Perfect Pins', value: `${stats.quickplay.perfectPins}` },
                    { label: 'Average Miss', value: missLabel(stats.quickplay) },
                    { label: 'Best Hot Streak', value: `${stats.quickplay.bestOver800Run}` },
                  ]}
                />

                <Text style={[styles.sectionTitle, { color: background.textColor, marginTop: 28 }]}>Lifetime</Text>
                <BoxRow
                  background={background}
                  items={[
                    { label: 'Lifetime Score', value: formatNumber(life.totalScore) },
                    { label: 'Perfect Pins', value: `${life.perfectPins}` },
                    { label: 'Countries Played', value: `${stats.countries.length}` },
                  ]}
                />
                {missesLine && (
                  <Text style={[styles.funLine, { color: background.secondaryText }]}>{missesLine}</Text>
                )}
              </>
            ) : (
              <Text style={[styles.emptyText, { color: background.secondaryText }]}>
                No stats yet. Play Map Fury to get started!
              </Text>
            )}

            <Text style={[styles.sectionTitle, { color: background.textColor, marginTop: 25 }]}>
              Achievements ({unlocked.length}/{MAPGAME_ACHIEVEMENTS.length})
            </Text>
            <View style={styles.achievementsGrid}>
              {[...MAPGAME_ACHIEVEMENTS]
                .sort((a, b) => Number(!unlocked.some((u) => u.id === a.id)) - Number(!unlocked.some((u) => u.id === b.id)))
                .map((a) => {
                  const isUnlocked = unlocked.some((u) => u.id === a.id);
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.achievementCard,
                        !isUnlocked && styles.achievementCardLocked,
                        { backgroundColor: background.cardColor, borderColor: background.borderColor },
                      ]}
                    >
                      <View style={[styles.achievementIcon, !isUnlocked && styles.achievementIconLocked]}>
                        <AchievementIcon category={a.category} size={26} color={background.textColor} />
                      </View>
                      <Text style={[styles.achievementName, { color: background.textColor }]}>{a.name}</Text>
                      <Text style={[styles.achievementDesc, { color: background.secondaryText }]}>{a.description}</Text>
                    </View>
                  );
                })}
            </View>

            <View style={{ height: 40 }} />
          </ScrollView>
        </Animated.View>
      </View>

      <GameIntro
        visible={showIntro}
        onClose={closeIntro}
        accentColor={ACCENT}
        cards={[
          {
            heading: 'Each round names a city',
            body: 'The name flips in letter by letter, with the region and country under it. Spin the globe with one finger, pinch to zoom, and twist with two fingers.',
            visual: <MiniTiles word="PARIS" caption="France" textColor={background.secondaryText} />,
          },
          {
            heading: 'Drop your pin, then Pin It',
            body: 'Tap the globe to drop a pin and tap again to move it. When you are happy, press Pin It. The closer you are, the more points, up to 100 a round.',
            visual: <PointsLadder labelColor={background.textColor} captionColor={background.secondaryText} />,
          },
          {
            heading: 'Five rounds, rising stakes',
            body: 'Two easy cities, then a medium and two hard ones. Rounds 3 to 5 count double or triple, so a perfect game is 1,000. Everyone gets the same five cities each day.',
            visual: <MultiplierRow accent={ACCENT} />,
          },
        ]}
      />
    </SafeAreaView>
  );
}

/** Three big numbers in a row (streaks, the lifetime strip). */
function BoxRow({
  items,
  background,
}: {
  items: { label: string; value: string }[];
  background: ReturnType<typeof useTheme>['background'];
}) {
  return (
    <View style={styles.streakRow}>
      {items.map(({ label, value }) => (
        <View key={label} style={[styles.streakBox, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.streakNum, { color: background.textColor }]}>
            {value}
          </Text>
          <Text style={[styles.streakLbl, { color: background.secondaryText }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Dailies per score band, as horizontal bars (like Furdle's guess
 * distribution); today's band in the accent colour (plan 11.3).
 */
function ScoreDistribution({
  buckets,
  highlight,
  accent,
  background,
}: {
  buckets: number[];
  highlight: number;
  accent: string;
  background: ReturnType<typeof useTheme>['background'];
}) {
  const max = Math.max(1, ...buckets);
  return (
    <View style={[styles.distCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
      {[...SCORE_BUCKETS].reverse().map((label, r) => {
        const i = SCORE_BUCKETS.length - 1 - r; // 900+ on top
        const n = buckets[i] ?? 0;
        const on = i === highlight;
        return (
          <View key={label} style={styles.distRow}>
            <Text style={[styles.distLabel, { color: background.secondaryText }]}>{label}</Text>
            <View style={styles.distTrack}>
              <View
                style={[
                  styles.distBar,
                  {
                    width: `${Math.max(8, (n / max) * 100)}%`,
                    backgroundColor: on ? accent : background.borderColor,
                    opacity: n === 0 && !on ? 0.45 : 1,
                  },
                ]}
              >
                <Text style={[styles.distCount, { color: on ? '#ffffff' : background.textColor }]}>{n}</Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function StatsGrid({
  items,
  background,
}: {
  items: { label: string; value: string }[];
  background: ReturnType<typeof useTheme>['background'];
}) {
  return (
    <View style={styles.statsGrid}>
      {items.map(({ label, value }) => (
        <View key={label} style={[styles.statsCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.statsValue, { color: background.textColor }]}>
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
    position: 'relative',
  },
  backButton: { padding: 8, zIndex: 1 },
  backText: { fontSize: 16, fontWeight: '500' },
  headerPlaceholder: { width: 60, zIndex: 1 },
  titleWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  title: { fontSize: 22, fontWeight: 'bold' },

  segmentSwitcher: { flexDirection: 'row', alignSelf: 'center', marginTop: 4, marginBottom: 8, borderRadius: 999, padding: 4 },
  segmentButton: { paddingVertical: 8, paddingHorizontal: 24, borderRadius: 999 },
  segmentButtonText: { fontSize: 14, fontWeight: '500' },

  tabStripWrapper: { flex: 1, overflow: 'hidden', alignItems: 'flex-start' },
  tabStrip: { flex: 1, flexDirection: 'row' },
  tabContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },

  dailyCard: { borderRadius: 16, padding: 20, borderWidth: 2, marginBottom: 24 },
  dailyTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center' },
  dailySubtitle: { fontSize: 14, marginBottom: 16, textAlign: 'center' },
  dailyCompletedInfo: { alignItems: 'center', paddingVertical: 8 },
  dailyCompletedScore: { fontSize: 48, fontWeight: 'bold' },
  dailyCompletedLabel: { fontSize: 14, marginTop: 4, marginBottom: 8 },
  dailyStatPillRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 16 },
  dailyStatPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#f3e7d7',
    minWidth: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyStatPillHighlight: { backgroundColor: 'rgba(26, 155, 168, 0.15)' },
  dailyStatPillLabel: { fontSize: 11, marginBottom: 2 },
  dailyStatPillValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyStatPillValue: { fontSize: 18, fontWeight: '600', color: '#2c2416', textAlign: 'center' },
  dailyButton: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center' },
  dailyButtonText: { fontSize: 16, fontWeight: '700', color: '#ffffff', textAlign: 'center' },
  dailyActionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  dailyActionButton: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', borderWidth: 1.5 },
  dailyActionText: { fontSize: 14, fontWeight: '600' },
  dailyShareIconButton: { borderRadius: 12, padding: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  dailyCountdownContainer: { alignItems: 'center', paddingTop: 12, borderTopWidth: 1 },
  dailyCountdownLabel: { fontSize: 12, marginBottom: 4 },
  dailyCountdownTime: { fontSize: 20, fontWeight: '600' },

  sectionLabel: { fontSize: 16, fontWeight: 'bold', marginBottom: 10, marginTop: 8 },
  modeCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 2, overflow: 'hidden' },
  modeAccent: { width: 5, height: 40, borderRadius: 3, marginRight: 14 },
  modeTitle: { fontSize: 17, fontWeight: 'bold', marginBottom: 2 },
  modeDesc: { fontSize: 13 },

  rulesCard: { borderRadius: 16, borderWidth: 1, padding: 20, marginBottom: 16, marginTop: 8 },
  rulesHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  rulesTitle: { fontSize: 18, fontWeight: 'bold' },
  rulesExampleLink: { fontSize: 14, fontWeight: '700' },
  ruleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  ruleNum: { fontSize: 18, fontWeight: 'bold', width: 28 },
  ruleText: { fontSize: 14, flex: 1 },

  sectionTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 12 },
  streakRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  streakBox: { flex: 1, borderRadius: 12, borderWidth: 1, padding: 12, alignItems: 'center', justifyContent: 'center' },
  streakNum: { fontSize: 28, fontWeight: '900', textAlign: 'center' },
  streakLbl: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  statsCard: { width: '48%', borderRadius: 12, borderWidth: 1, padding: 15, alignItems: 'center', justifyContent: 'center' },
  statsValue: { fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center' },
  statsLabel: { fontSize: 12, textAlign: 'center' },
  emptyText: { fontSize: 14, marginTop: 8 },
  funLine: { fontSize: 13, fontStyle: 'italic', textAlign: 'center', marginTop: 12 },
  distCard: { borderRadius: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  distRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 3 },
  distLabel: { width: 44, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  distTrack: { flex: 1 },
  distBar: { height: 20, borderRadius: 4, justifyContent: 'center', alignItems: 'flex-end', paddingRight: 6, minWidth: 24 },
  distCount: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },

  achievementsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  achievementCard: { width: '48%', padding: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  achievementCardLocked: { opacity: 0.45 },
  achievementIcon: { marginBottom: 6 },
  achievementIconLocked: { opacity: 0.5 },
  achievementName: { fontSize: 14, fontWeight: 'bold', textAlign: 'center', marginBottom: 2 },
  achievementDesc: { fontSize: 11, textAlign: 'center' },

  miniTile: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#f5f0e6',
    borderColor: '#d8cdb4',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniTileText: { color: '#2c2416', fontWeight: '900', fontSize: 17 },
  multChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5 },
  multText: { fontSize: 14, fontWeight: '900' },
});
