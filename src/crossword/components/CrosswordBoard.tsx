// The crossword board (CROSSWORD_PLAN.md 7.1 and 7.2): 5x5 or 7x7, sized by
// the caller, with a thick outer border, small clue numbers in the corner,
// the current square and word in the game accent, wrong letters (after
// Check) in the wrong colour with a corner slash, and revealed letters with
// a corner dot, so neither relies on colour alone. The solve plays a quick
// wave of the accent across the squares (skipped with Reduce Motion).

import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { withOpacity } from '../../shared/ResultsScreen';
import type { Grid } from '../engine/grid';

export interface BoardColors {
  accent: string;
  /** Behind an open square. */
  cell: string;
  text: string;
  /** A black square. */
  black: string;
  /** Grid lines and the outer border. */
  line: string;
  border: string;
  wrong: string;
}

export interface CrosswordBoardHandle {
  wave: () => void;
}

interface Props {
  grid: Grid;
  size: number;
  letters: string[];
  revealed: boolean[];
  wrong: number[];
  /** The selected square, or null for none. */
  cursor: number | null;
  /** The squares of the current word. */
  word: number[];
  colors: BoardColors;
  /** VoiceOver text per square, and the clue it reads after. */
  describe: (cell: number) => { label: string; hint?: string };
  reduceMotion: boolean;
  onCellPress?: (cell: number) => void;
}

const OUTER = 2.5;
const GAP = 1;

/** Colours for a theme: black squares in the theme's ink, darker than the card on dark themes. */
export function boardColors(
  background: { cardColor: string; textColor: string; isDark: boolean },
  accent: string,
  wrong: string,
): BoardColors {
  return {
    accent,
    cell: background.isDark ? background.cardColor : '#FFFFFF',
    text: background.textColor,
    black: background.isDark ? '#05060A' : background.textColor,
    line: withOpacity(background.textColor, background.isDark ? 0.4 : 0.5),
    border: background.isDark ? withOpacity(background.textColor, 0.85) : background.textColor,
    wrong,
  };
}

export const CrosswordBoard = forwardRef<CrosswordBoardHandle, Props>(function CrosswordBoard(p, ref) {
  const n = p.grid.size;
  const cell = (p.size - OUTER * 2 - GAP * (n - 1)) / n;
  // Letters and numbers scale with the square, so a 7x7 gets smaller ones.
  const letterSize = Math.round(cell * 0.58);
  const numberSize = Math.max(9, Math.min(14, Math.round(cell * 0.25)));
  const wave = useRef(new Animated.Value(0)).current;
  const word = useMemo(() => new Set(p.word), [p.word]);
  const wrong = useMemo(() => new Set(p.wrong), [p.wrong]);

  useImperativeHandle(
    ref,
    () => ({
      wave: () => {
        if (p.reduceMotion) return;
        wave.setValue(0);
        Animated.timing(wave, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: true }).start();
      },
    }),
    [p.reduceMotion, wave],
  );

  const rows = [];
  for (let r = 0; r < n; r++) {
    const cells = [];
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (p.grid.black[i]) {
        cells.push(
          <View
            key={i}
            style={{ width: cell, height: cell, backgroundColor: p.colors.black }}
            accessible={false}
            importantForAccessibility="no"
          />,
        );
        continue;
      }
      const selected = i === p.cursor;
      const inWord = word.has(i);
      const isWrong = wrong.has(i);
      const bg = selected
        ? withOpacity(p.colors.accent, 0.45)
        : inWord
          ? withOpacity(p.colors.accent, 0.15)
          : 'transparent';
      // The wave: each square lights up in turn, top left to bottom right.
      const start = ((r + c) / Math.max(1, 2 * n - 2)) * 0.7;
      const waveOpacity = wave.interpolate({
        inputRange: [0, start, start + 0.15, Math.min(1, start + 0.3), 1],
        outputRange: [0, 0, 0.55, 0, 0],
        extrapolate: 'clamp',
      });
      const a11y = p.describe(i);
      cells.push(
        <Pressable
          key={i}
          onPress={p.onCellPress ? () => p.onCellPress?.(i) : undefined}
          disabled={!p.onCellPress}
          style={{ width: cell, height: cell, backgroundColor: p.colors.cell }}
          accessibilityRole="button"
          accessibilityLabel={a11y.label}
          accessibilityHint={a11y.hint}
          accessibilityState={{ selected }}
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: p.colors.accent, opacity: waveOpacity }]}
          />
          {p.grid.numbers[i] > 0 && (
            <Text
              allowFontScaling={false}
              style={[styles.number, { fontSize: numberSize, color: p.colors.text, top: 1, left: 2.5 }]}
            >
              {p.grid.numbers[i]}
            </Text>
          )}
          <View style={styles.center} pointerEvents="none">
            <Text
              allowFontScaling={false}
              style={[
                styles.letter,
                { fontSize: letterSize, color: isWrong ? p.colors.wrong : p.colors.text, marginTop: numberSize * 0.35 },
              ]}
            >
              {p.letters[i]}
            </Text>
          </View>
          {isWrong && (
            // A slash across the top right corner, so a wrong square is marked without colour.
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: cell * 0.12,
                right: -cell * 0.04,
                width: cell * 0.38,
                height: Math.max(2, cell * 0.05),
                backgroundColor: p.colors.wrong,
                transform: [{ rotate: '45deg' }],
              }}
            />
          )}
          {p.revealed[i] && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                right: Math.max(2, cell * 0.07),
                bottom: Math.max(2, cell * 0.07),
                width: Math.max(4, cell * 0.11),
                height: Math.max(4, cell * 0.11),
                borderRadius: cell,
                backgroundColor: p.colors.accent,
              }}
            />
          )}
        </Pressable>,
      );
    }
    rows.push(
      <View key={r} style={[styles.row, { gap: GAP }]}>
        {cells}
      </View>,
    );
  }

  return (
    <View
      style={[
        styles.board,
        {
          width: p.size,
          height: p.size,
          backgroundColor: p.colors.line,
          borderColor: p.colors.border,
          borderWidth: OUTER,
          gap: GAP,
        },
      ]}
    >
      {rows}
    </View>
  );
});

const styles = StyleSheet.create({
  board: { borderRadius: 3, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  number: { position: 'absolute', fontWeight: '600', includeFontPadding: false },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  letter: { fontWeight: '800', textAlign: 'center', includeFontPadding: false },
});
