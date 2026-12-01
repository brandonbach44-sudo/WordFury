// Header strip: 5 round segments, this round's tier and multiplier, and the
// running score (MAP_GAME_PLAN.md 4.10, 6.4 step 1).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ROUNDS_PER_GAME, ROUND_MULTIPLIERS, ROUND_TIERS, TIER_LABELS } from '../utils/scoring';

/** Round colors by points (plan 7.3): green 90+, yellow 60-89, orange 30-59, red under 30. */
export function pointsColor(points: number): string {
  if (points >= 90) return '#4ecca3';
  if (points >= 60) return '#ffd23f';
  if (points >= 30) return '#ff9f43';
  return '#ff5e6c';
}

interface Props {
  roundIndex: number;
  /** Points (0 to 100) of each finished round, in order. */
  finished: number[];
  /** Score shown on the right (counts up during the reveal). */
  score: number;
  /** Game over: the round line reads "Final". */
  final?: boolean;
}

export function RoundStrip({ roundIndex, finished, score, final }: Props) {
  const r = Math.min(roundIndex, ROUNDS_PER_GAME - 1);
  return (
    <View style={styles.wrap}>
      <View style={styles.segments}>
        {Array.from({ length: ROUNDS_PER_GAME }, (_, i) => {
          const done = i < finished.length;
          const current = i === roundIndex && !done;
          return (
            <View
              key={i}
              style={[
                styles.segment,
                done && { backgroundColor: pointsColor(finished[i]) },
                current && styles.segmentCurrent,
              ]}
            />
          );
        })}
      </View>
      <View style={styles.row}>
        {final ? (
          <Text style={styles.round}>Final</Text>
        ) : (
          <Text style={styles.round}>
            Round {r + 1} <Text style={styles.dim}>· {TIER_LABELS[ROUND_TIERS[r]]}</Text>
            {ROUND_MULTIPLIERS[r] > 1 && <Text style={styles.mult}> x{ROUND_MULTIPLIERS[r]}</Text>}
          </Text>
        )}
        <Text style={styles.score}>{score}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16 },
  segments: { flexDirection: 'row', gap: 5 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.16)' },
  segmentCurrent: { backgroundColor: 'rgba(255,255,255,0.75)' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 },
  round: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  dim: { color: '#b8c4d9', fontWeight: '600' },
  mult: { color: '#ffd23f', fontWeight: '800' },
  score: { color: '#ffffff', fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
