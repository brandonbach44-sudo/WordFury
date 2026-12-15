// The number pad (SUDOKU_PLAN.md 7.1 and 7.3): 1 to 9 in one row, each key
// with how many are left to place under it. A digit with all 9 placed dims
// and is disabled for normal entry, but still works in notes mode. A long
// press toggles a note without switching modes (quick note).
//
// Letter mode shows the day's letters in alphabetical order, never in word
// order, which would give the word away.

import React, { memo, useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

interface Props {
  width: number;
  /** Key height, 56 by default; taller on big phones. */
  keyHeight?: number;
  /** counts[d] is how many d's are on the board. */
  counts: number[];
  notesMode: boolean;
  letterMode: boolean;
  /** letters[d - 1] is digit d's letter. */
  letters: string[];
  disabled: boolean;
  /** Paused: hide how many of each are left, so pausing gives nothing away. */
  hideCounts?: boolean;
  textColor: string;
  secondaryText: string;
  keyColor: string;
  borderColor: string;
  reduceMotion: boolean;
  onDigit: (d: number) => void;
  onLongDigit: (d: number) => void;
}

export function NumberPad(p: Props) {
  // Letter mode orders the keys by letter; each key still stands for its digit.
  const order = p.letterMode
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => p.letters[a - 1].localeCompare(p.letters[b - 1]))
    : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const gap = 4;
  const keyW = (p.width - gap * 8) / 9;
  return (
    <View style={[styles.row, { width: p.width, gap }]}>
      {order.map((d) => (
        <Key
          key={d}
          digit={d}
          label={p.letterMode ? p.letters[d - 1] : String(d)}
          left={9 - p.counts[d]}
          width={keyW}
          height={p.keyHeight ?? 56}
          notesMode={p.notesMode}
          disabled={p.disabled}
          hideCounts={!!p.hideCounts}
          textColor={p.textColor}
          secondaryText={p.secondaryText}
          keyColor={p.keyColor}
          borderColor={p.borderColor}
          reduceMotion={p.reduceMotion}
          onDigit={p.onDigit}
          onLongDigit={p.onLongDigit}
        />
      ))}
    </View>
  );
}

interface KeyProps {
  digit: number;
  height: number;
  label: string;
  left: number;
  width: number;
  notesMode: boolean;
  disabled: boolean;
  hideCounts: boolean;
  textColor: string;
  secondaryText: string;
  keyColor: string;
  borderColor: string;
  reduceMotion: boolean;
  onDigit: (d: number) => void;
  onLongDigit: (d: number) => void;
}

const Key = memo(function Key(k: KeyProps) {
  const done = k.left <= 0;
  const pop = useRef(new Animated.Value(1)).current;
  const wasDone = useRef(done);

  // A small pop as the last copy of a digit goes in.
  useEffect(() => {
    if (done && !wasDone.current && !k.reduceMotion) {
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.15, duration: 110, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 5 }),
      ]).start();
    }
    wasDone.current = done;
  }, [done, k.reduceMotion, pop]);

  // Fully placed digits only take notes (to remove them).
  const blocked = k.disabled || (done && !k.notesMode);
  return (
    <Animated.View style={{ transform: [{ scale: pop }], opacity: done && !k.hideCounts ? 0.35 : 1 }}>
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
        accessibilityLabel={k.hideCounts ? k.label : `${k.label}, ${k.left} left`}
        accessibilityHint={k.notesMode ? 'Toggles a note' : 'Long press to toggle a note'}
      >
        <Text style={[styles.label, { color: k.textColor }, k.notesMode && styles.labelNotes]}>{k.label}</Text>
        <Text style={[styles.left, { color: k.secondaryText }]}>{done || k.hideCounts ? ' ' : k.left}</Text>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'center' },
  key: {
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 26, fontWeight: '600', fontVariant: ['tabular-nums'], lineHeight: 30 },
  labelNotes: { fontSize: 20, fontWeight: '500' },
  left: { fontSize: 10, fontWeight: '700', marginTop: -1, fontVariant: ['tabular-nums'] },
});
