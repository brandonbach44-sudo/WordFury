// The round's city name as Word Fury letter tiles, flipping in left to right
// with a light tick per letter, then the region and country fade in under it
// (MAP_GAME_PLAN.md 6.4 step 2). With iOS Reduce Motion on, it all shows at
// once.
import React, { useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FlipInXUp } from 'react-native-reanimated';
import { HapticManager } from '../../shared/HapticManager';
import { MotionPreference } from '../../shared/motionPreference';
import { TILE_GAP_RATIO, TileCell, cellWidth, layoutTiles } from '../utils/tileLayout';

/** Time between letters: 10 letters in about 0.7 s. */
export const TILE_STEP_MS = 70;

/** How long the whole prompt takes to appear, for a name. */
export function promptRevealMs(name: string): number {
  const letters = Array.from(name).filter((c) => c !== ' ').length;
  return letters * TILE_STEP_MS + 250;
}

interface Props {
  name: string;
  subtitle: string;
  /** Changes every round, so the tiles animate in again. */
  roundKey: string | number;
}

export function TilePrompt({ name, subtitle, roundKey }: Props) {
  const [width, setWidth] = useState(0);
  const reduceMotion = MotionPreference.isReduceMotionActive();
  const layout = useMemo(() => (width > 0 ? layoutTiles(name, width) : null), [name, width]);
  // Flip order of each tile (spaces are -1), and the letter count.
  const { orders, letterCount } = useMemo(() => {
    let n = 0;
    const o = (layout?.lines ?? []).map((line) => line.map((c) => (c.kind === 'space' ? -1 : n++)));
    return { orders: o, letterCount: n };
  }, [layout]);

  // A tick per letter as it flips in.
  useEffect(() => {
    if (reduceMotion) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let n = 0;
    for (const ch of Array.from(name)) {
      if (ch === ' ') continue;
      timers.push(setTimeout(() => HapticManager.mapGame.tileTick(), n * TILE_STEP_MS));
      n++;
    }
    return () => timers.forEach(clearTimeout);
  }, [name, roundKey, reduceMotion]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width));

  return (
    <View style={styles.wrap} onLayout={onLayout} accessibilityLabel={`${name}, ${subtitle}`} accessible>
      {layout &&
        layout.lines.map((line, li) => (
          <View key={`${roundKey}-${li}`} style={styles.line}>
            {line.map((cell, ci) => {
              const i = orders[li]?.[ci] ?? 0;
              return (
                <Tile
                  key={`${roundKey}-${li}-${ci}`}
                  cell={cell}
                  size={layout.size}
                  first={ci === 0}
                  prevSpace={ci > 0 && line[ci - 1].kind === 'space'}
                  delay={i * TILE_STEP_MS}
                  animate={!reduceMotion}
                />
              );
            })}
          </View>
        ))}
      {layout && (
        <Animated.Text
          key={`${roundKey}-sub`}
          entering={reduceMotion ? undefined : FadeIn.delay(letterCount * TILE_STEP_MS + 120).duration(300)}
          style={styles.subtitle}
          numberOfLines={1}
        >
          {subtitle}
        </Animated.Text>
      )}
    </View>
  );
}

function Tile({
  cell,
  size,
  first,
  prevSpace,
  delay,
  animate,
}: {
  cell: TileCell;
  size: number;
  first: boolean;
  prevSpace: boolean;
  delay: number;
  animate: boolean;
}) {
  const w = cellWidth(cell, size);
  const marginLeft = first || prevSpace || cell.kind === 'space' ? 0 : TILE_GAP_RATIO * size;
  if (cell.kind === 'space') return <View style={{ width: w }} />;
  const small = cell.kind === 'small';
  const h = small ? size * 0.72 : size;
  return (
    <Animated.View
      entering={animate ? FlipInXUp.delay(Math.max(0, delay)).duration(260) : undefined}
      style={[
        styles.tile,
        {
          width: w,
          height: h,
          marginLeft,
          borderRadius: Math.max(4, size * 0.2),
          alignSelf: small ? 'flex-end' : 'auto',
        },
      ]}
    >
      <Text style={[styles.letter, { fontSize: Math.round((small ? 0.6 : 0.58) * size) }]} allowFontScaling={false}>
        {cell.char}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', width: '100%' },
  line: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', marginBottom: 4 },
  // The Word Fury default tile: cream with a warm border.
  tile: {
    backgroundColor: '#f5f0e6',
    borderColor: '#d8cdb4',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: { color: '#2c2416', fontWeight: '900' },
  subtitle: {
    marginTop: 4,
    color: '#d6deec',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
