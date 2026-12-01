// The card at the city after a guess, its lines appearing one after another:
// flag and label, distance, score (with x2 / x3), population, a quip
// (MAP_GAME_PLAN.md 6.4 step 5).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { MotionPreference } from '../../shared/motionPreference';
import { City, flagEmoji } from '../utils/generator';
import { pointsColor } from './RoundStrip';

export const REVEAL_CARD_WIDTH = 236;
const LINE_STEP_MS = 180;

export function formatNumber(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "8.8 million", "422,000", "15,300". */
export function formatPopulation(pop: number): string {
  if (pop >= 1_000_000) return `${(pop / 1_000_000).toFixed(pop >= 10_000_000 ? 0 : 1)} million`;
  if (pop >= 10_000) return formatNumber(Math.round(pop / 1000) * 1000);
  return formatNumber(pop);
}

interface Props {
  city: City;
  km: number;
  points: number;
  multiplier: number;
  quip: string;
}

export function RevealCard({ city, km, points, multiplier, quip }: Props) {
  const animate = !MotionPreference.isReduceMotionActive();
  const line = (i: number) => (animate ? FadeInDown.delay(i * LINE_STEP_MS).duration(220) : undefined);
  return (
    <View style={styles.card}>
      <Animated.Text entering={line(0)} style={styles.title} numberOfLines={2}>
        {flagEmoji(city.cc)} {city.label}
      </Animated.Text>
      <Animated.Text entering={line(1)} style={styles.km}>
        {formatNumber(km)} km away
      </Animated.Text>
      <Animated.View entering={line(2)} style={styles.scoreRow}>
        <Text style={[styles.points, { color: pointsColor(points) }]}>{points} pts</Text>
        {multiplier > 1 && (
          <Text style={styles.mult}>
            {' '}
            x{multiplier} = {points * multiplier}
          </Text>
        )}
      </Animated.View>
      <Animated.Text entering={line(3)} style={styles.pop}>
        Population {formatPopulation(city.pop)}
      </Animated.Text>
      <Animated.Text entering={line(4)} style={styles.quip}>
        {quip}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: REVEAL_CARD_WIDTH,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(10,14,26,0.88)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  title: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  km: { color: '#e6ecf7', fontSize: 14, fontWeight: '700', marginTop: 4, fontVariant: ['tabular-nums'] },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  points: { fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  mult: { color: '#ffd23f', fontSize: 14, fontWeight: '800' },
  pop: { color: '#b8c4d9', fontSize: 13, marginTop: 2 },
  quip: { color: '#ffffff', fontSize: 13, fontStyle: 'italic', marginTop: 6 },
});
