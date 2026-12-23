// The number pad: two rows of five equal keys, 1 to 5 and 6 to 9 with an
// erase key (X) at the end. A number with all 9 placed fades and is
// disabled in Pen, but still works in Pencil (to take a note away). A long
// press writes a note without switching to Pencil (quick note).

import React, { memo, useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface Props {
  width: number;
  /** Key height: 58, or 50 on screens under 700 pt tall. */
  keyHeight: number;
  /** counts[d] is how many d's are on the board. */
  counts: number[];
  /** Pencil is on. */
  pencil: boolean;
  disabled: boolean;
  /** Paused: no faded keys, so pausing gives nothing away. */
  paused?: boolean;
  textColor: string;
  keyColor: string;
  borderColor: string;
  reduceMotion: boolean;
  onDigit: (d: number) => void;
  onLongDigit: (d: number) => void;
  onErase: () => void;
}

const GAP = 6;
const ROWS = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 0],
];

export function NumberPad(p: Props) {
  const keyW = (p.width - GAP * 4) / 5;
  return (
    <View style={[styles.pad, { width: p.width, gap: GAP }]}>
      {ROWS.map((row, r) => (
        <View key={r} style={[styles.row, { gap: GAP }]}>
          {row.map((d) =>
            d === 0 ? (
              <EraseKey key="x" {...p} width={keyW} />
            ) : (
              <Key
                key={d}
                digit={d}
                done={p.counts[d] >= 9}
                width={keyW}
                height={p.keyHeight}
                pencil={p.pencil}
                disabled={p.disabled}
                paused={!!p.paused}
                textColor={p.textColor}
                keyColor={p.keyColor}
                borderColor={p.borderColor}
                reduceMotion={p.reduceMotion}
                onDigit={p.onDigit}
                onLongDigit={p.onLongDigit}
              />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function EraseKey(p: Props & { width: number }) {
  return (
    <Pressable
      onPress={() => !p.disabled && p.onErase()}
      style={({ pressed }) => [
        styles.key,
        { width: p.width, height: p.keyHeight, backgroundColor: p.keyColor, borderColor: p.borderColor },
        pressed && !p.disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Erase"
      accessibilityHint="Clears the selected square"
      accessibilityState={{ disabled: p.disabled }}
    >
      <Ionicons name="close" size={32} color={p.textColor} />
    </Pressable>
  );
}

interface KeyProps {
  digit: number;
  done: boolean;
  height: number;
  width: number;
  pencil: boolean;
  disabled: boolean;
  paused: boolean;
  textColor: string;
  keyColor: string;
  borderColor: string;
  reduceMotion: boolean;
  onDigit: (d: number) => void;
  onLongDigit: (d: number) => void;
}

const Key = memo(function Key(k: KeyProps) {
  const done = k.done && !k.paused;
  const pop = useRef(new Animated.Value(1)).current;
  const wasDone = useRef(done);

  // A small pop as the last copy of a digit goes in.
  useEffect(() => {
    if (done && !wasDone.current && !k.reduceMotion) {
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.12, duration: 110, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 5 }),
      ]).start();
    }
    wasDone.current = done;
  }, [done, k.reduceMotion, pop]);

  // A fully placed number only takes notes (to remove them).
  const blocked = k.disabled || (done && !k.pencil);
  return (
    <Animated.View style={{ transform: [{ scale: pop }], opacity: done ? 0.3 : 1 }}>
      <Pressable
        onPress={() => !blocked && k.onDigit(k.digit)}
        onLongPress={() => !k.disabled && k.onLongDigit(k.digit)}
        delayLongPress={350}
        style={({ pressed }) => [
          styles.key,
          { width: k.width, height: k.height, backgroundColor: k.keyColor, borderColor: k.borderColor },
          pressed && !blocked && { opacity: 0.6 },
        ]}
        accessibilityRole="button"
        accessibilityState={{ disabled: blocked }}
        accessibilityLabel={done ? `${k.digit}, all placed` : `${k.digit}`}
        accessibilityHint={k.pencil ? 'Writes or removes a note' : 'Hold to write a note'}
      >
        <Text style={[styles.label, { color: k.textColor }, k.pencil && styles.labelPencil]}>{k.digit}</Text>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  pad: { alignSelf: 'center' },
  row: { flexDirection: 'row' },
  key: {
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 30, fontWeight: '600', fontVariant: ['tabular-nums'] },
  labelPencil: { fontWeight: '400' },
});
