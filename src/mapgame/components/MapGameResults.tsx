// The map game's results (plan 7.3), on the shared ResultsScreen like the
// other games: the score out of 1,000 (with the daily's leaderboard place),
// best round / total km off / average round, five round tiles coloured by
// points (tap one to see that round on the globe), Fury points and the
// countdown for the daily, Play Again for Quick Play, lifetime stats and
// share. It opens only from the Results button on the game-over globe page
// (Brandon, after build 60), and closing it returns there.
import React from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Card, ChipSpec, LifetimeSpec, PillTriple, ResultsScreen } from '../../shared/ResultsScreen';
import { useTheme } from '../../shared/ThemeContext';
import { DailyRankMark } from '../../shared/leaderboards/ui';
import { BOARDS } from '../../shared/leaderboards/boards';
import { finishPoints } from '../../shared/leaderboards/furyPoints';
import type { City } from '../utils/generator';
import { MAX_GAME_SCORE } from '../utils/scoring';
import { MapGameStats, RoundResult, averageScore, gameTotal, lifetimeStats } from '../utils/storage';
import { buildShareText, formatDisplayDate, useCountdownToMidnight } from '../utils/share';
import { pointsColor } from './RoundStrip';
import { formatNumber } from './RevealCard';

interface Props {
  visible: boolean;
  mode: 'daily' | 'practice';
  dateISO?: string;
  cities: City[];
  results: RoundResult[];
  /** Stats after this game; null while they load. */
  stats: MapGameStats | null;
  onClose: () => void;
  onMainMenu: () => void;
  onPlayAgain?: () => void;
  /** Close the results and spin the globe to round i. */
  onRoundPress: (i: number) => void;
}

export function MapGameResults(props: Props) {
  const { visible, mode, dateISO, cities, results, stats } = props;
  const { background } = useTheme();
  const countdown = useCountdownToMidnight();
  const total = gameTotal(results);
  const isDaily = mode === 'daily';

  const best = results.reduce((b, r) => (r.points > b.points ? r : b), results[0]);
  const totalKm = results.reduce((s, r) => s + r.km, 0);
  const avg = results.length ? Math.round(results.reduce((s, r) => s + r.points, 0) / results.length) : 0;
  const pills: PillTriple = [
    { label: 'Best round', value: best ? `${best.points}` : '-' },
    { label: 'Total km off', value: formatNumber(totalKm) },
    { label: 'Average round', value: `${avg}` },
  ];

  const signature = (
    <Card padding={12}>
      <Text style={[styles.caption, { color: background.secondaryText }]}>YOUR ROUNDS</Text>
      {results.map((r, i) => (
        <Pressable
          key={i}
          onPress={() => props.onRoundPress(i)}
          style={({ pressed }) => [styles.roundRow, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={`Round ${i + 1}, ${cities[i]?.name}, ${formatNumber(r.km)} km, show on the globe`}
        >
          <View style={[styles.roundTile, { backgroundColor: pointsColor(r.points) }]}>
            <Text style={styles.roundTileText}>{r.points}</Text>
          </View>
          <Text style={[styles.roundCity, { color: background.textColor }]} numberOfLines={1}>
            {cities[i]?.name}
          </Text>
          <Text style={[styles.roundKm, { color: background.secondaryText }]}>{formatNumber(r.km)} km</Text>
        </Pressable>
      ))}
    </Card>
  );

  // Today's finishing Fury points; the placement bonus settles later.
  const chips: ChipSpec[] | undefined = isDaily
    ? [{ label: `+${finishPoints(BOARDS.mapgame.isRealAttempt(total))} Fury points`, highlighted: true }]
    : undefined;

  const lifetime: LifetimeSpec | undefined = stats
    ? {
        // Same Lifetime Score and Average as the Stats tab (plan 11.3).
        pills: isDaily
          ? [
              { label: 'Streak', value: `${stats.daily.currentStreak}` },
              { label: 'Lifetime Score', value: formatNumber(lifetimeStats(stats).totalScore) },
              { label: 'Average', value: `${averageScore(stats.daily)}` },
            ]
          : [
              { label: 'Lifetime Score', value: formatNumber(lifetimeStats(stats).totalScore) },
              { label: 'Average', value: `${averageScore(stats.quickplay)}` },
              { label: 'Games', value: `${stats.quickplay.gamesPlayed}` },
            ],
      }
    : undefined;

  const onShare = async () => {
    try {
      await Share.share({ message: buildShareText(results.map((r) => r.points), total, isDaily ? dateISO : undefined) });
    } catch {
      // The share sheet was dismissed or unavailable.
    }
  };

  const common = {
    visible,
    gameName: 'MAP GAME',
    onClose: props.onClose,
    title: isDaily ? "Today's map" : 'Game over',
    subtitle: isDaily ? formatDisplayDate() : undefined,
    badge: isDaily ? undefined : ['Quick Play'],
    hero: {
      label: 'Score',
      value: `${total}`,
      suffix: `/ ${formatNumber(MAX_GAME_SCORE)}`,
      note: total >= MAX_GAME_SCORE ? 'A perfect game!' : undefined,
    },
    pills,
    signature,
    chips,
    lifetime,
    onMainMenu: props.onMainMenu,
    onShare,
    shareLabel: 'Share Result',
  };

  return isDaily ? (
    <ResultsScreen
      {...common}
      heroCorner={<DailyRankMark gameId="mapgame" dateISO={dateISO} visible={visible} />}
      countdown={{ label: 'Next daily in', value: countdown }}
    />
  ) : (
    <ResultsScreen {...common} onPlayAgain={props.onPlayAgain} />
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 6 },
  roundRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  roundTile: { width: 34, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  roundTileText: { color: '#1a1a1a', fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  roundCity: { flex: 1, fontSize: 15, fontWeight: '700' },
  roundKm: { fontSize: 13, fontVariant: ['tabular-nums'] },
});
