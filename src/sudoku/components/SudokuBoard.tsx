// The Sudoku board (SUDOKU_PLAN.md 7.1, 7.2 and 7.4).
//
// Black and white like the home tile: givens bold in the theme text colour
// on a light grey cell, player entries regular in the secondary text colour
// on the normal cell, selection and highlights in greys built from the
// theme text colour (laid over the given grey, so both show). The only colour on
// the board is the red (or colour blind blue) of a shown mistake, and that
// always comes with a corner mark so it is never colour alone.
//
// Animations use one Animated.Value per cell for the completion ripple, on
// the native driver. Reduced motion skips the ripple.

import React, { memo, useCallback, useImperativeHandle, useMemo, useRef, forwardRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { boxOf, colOf, rowOf, Unit } from '../engine/board';
import { withOpacity } from '../../shared/ResultsScreen';

export interface BoardColors {
  surface: string;
  /** Background of a given cell. */
  given: string;
  text: string;
  entry: string;
  notes: string;
  thinLine: string;
  thickLine: string;
  selected: string;
  peer: string;
  same: string;
  wrong: string;
}

/** Board colours from the theme (plan 7.2 and 11.1). */
export function boardColors(theme: { cardColor: string; textColor: string; secondaryText: string; isDark: boolean }, wrong: string): BoardColors {
  const t = theme.textColor;
  return {
    surface: theme.cardColor,
    given: withOpacity(t, theme.isDark ? 0.14 : 0.1),
    text: t,
    entry: theme.secondaryText,
    notes: theme.secondaryText,
    thinLine: withOpacity(t, theme.isDark ? 0.18 : 0.16),
    thickLine: withOpacity(t, theme.isDark ? 0.75 : 0.85),
    selected: withOpacity(t, theme.isDark ? 0.3 : 0.22),
    peer: withOpacity(t, theme.isDark ? 0.08 : 0.06),
    same: withOpacity(t, theme.isDark ? 0.2 : 0.14),
    wrong,
  };
}

export interface SudokuBoardHandle {
  /** Ripple across the completed units, outward from the cell just filled. */
  ripple(units: Unit[], from: number): void;
  /** Ripple across the whole board (the solve). */
  rippleAll(from: number): void;
}

interface Props {
  size: number;
  values: number[];
  givens: number[];
  notes: number[];
  selected: number | null;
  /** Cells to mark as mistakes (Highlight Mistakes, Check). */
  mistakes: Set<number>;
  highlightSame: boolean;
  reduceMotion: boolean;
  /** Hide the digits (paused). */
  hidden: boolean;
  colors: BoardColors;
  onCellPress: (cell: number) => void;
}

export const SudokuBoard = forwardRef<SudokuBoardHandle, Props>(function SudokuBoard(props, ref) {
  const { size, values, givens, notes, selected, mistakes, highlightSame, colors } = props;
  const cell = size / 9;

  const ripples = useRef(Array.from({ length: 81 }, () => new Animated.Value(0))).current;

  const runRipple = useCallback(
    (cells: number[], from: number) => {
      if (props.reduceMotion) return;
      const r0 = rowOf(from);
      const c0 = colOf(from);
      Animated.parallel(
        cells.map((i) => {
          const dist = Math.max(Math.abs(rowOf(i) - r0), Math.abs(colOf(i) - c0));
          ripples[i].setValue(0);
          return Animated.sequence([
            Animated.delay(dist * 35),
            Animated.timing(ripples[i], { toValue: 1, duration: 140, useNativeDriver: true }),
            Animated.timing(ripples[i], { toValue: 0, duration: 220, useNativeDriver: true }),
          ]);
        }),
      ).start();
    },
    [props.reduceMotion, ripples],
  );

  useImperativeHandle(
    ref,
    () => ({
      ripple(units, from) {
        const cells = new Set<number>();
        for (const u of units) for (const i of u.cells) cells.add(i);
        runRipple([...cells], from);
      },
      rippleAll(from) {
        runRipple(Array.from({ length: 81 }, (_, i) => i), from);
      },
    }),
    [runRipple],
  );

  const sel = selected;
  const selValue = sel !== null ? values[sel] : 0;

  return (
    <View
      style={[styles.board, { width: size, height: size, backgroundColor: colors.surface, borderColor: colors.thickLine }]}
      accessibilityRole="none"
    >
      {Array.from({ length: 9 }, (_, r) => (
        <View key={r} style={styles.row}>
          {Array.from({ length: 9 }, (_, c) => {
            const i = r * 9 + c;
            const v = values[i];
            const isSel = sel === i;
            const peer =
              sel !== null && !isSel && (rowOf(sel) === r || colOf(sel) === c || boxOf(sel) === boxOf(i));
            const same = highlightSame && selValue !== 0 && v === selValue && !isSel;
            const bg = isSel ? colors.selected : same ? colors.same : peer ? colors.peer : 'transparent';
            return (
              <Cell
                key={c}
                index={i}
                size={cell}
                value={props.hidden ? 0 : v}
                given={givens[i] !== 0}
                notes={props.hidden ? 0 : notes[i]}
                noteHighlight={highlightSame ? selValue : 0}
                bg={bg}
                mistake={!props.hidden && mistakes.has(i)}
                colors={colors}
                ripple={ripples[i]}
                onPress={props.onCellPress}
              />
            );
          })}
        </View>
      ))}
      {/* Box and cell lines drawn on top, so cell backgrounds never cover them. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
          const thick = k % 3 === 0;
          const w = thick ? 2 : StyleSheet.hairlineWidth * 2;
          const color = thick ? colors.thickLine : colors.thinLine;
          return (
            <React.Fragment key={k}>
              <View style={{ position: 'absolute', left: k * cell - w / 2, top: 0, bottom: 0, width: w, backgroundColor: color }} />
              <View style={{ position: 'absolute', top: k * cell - w / 2, left: 0, right: 0, height: w, backgroundColor: color }} />
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
});

interface CellProps {
  index: number;
  size: number;
  value: number;
  given: boolean;
  notes: number;
  noteHighlight: number;
  bg: string;
  mistake: boolean;
  colors: BoardColors;
  ripple: Animated.Value;
  onPress: (i: number) => void;
}

const Cell = memo(function Cell(p: CellProps) {
  const { index: i, size, value, given, notes, colors } = p;
  const fontSize = Math.round(size * 0.56);
  const noteSize = Math.max(8, Math.round(size * 0.24));

  const rippleScale = p.ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });

  const { mistake } = p;
  const label = useMemo(() => {
    const r = Math.floor(i / 9) + 1;
    const c = (i % 9) + 1;
    if (value) return `Row ${r}, column ${c}, ${value}${given ? ', given' : ''}${mistake ? ', wrong' : ''}`;
    const ns: number[] = [];
    for (let d = 1; d <= 9; d++) if (notes & (1 << (d - 1))) ns.push(d);
    return `Row ${r}, column ${c}, empty${ns.length ? `, notes ${ns.join(', ')}` : ''}`;
  }, [i, value, given, notes, mistake]);

  const textColor = p.mistake ? colors.wrong : given ? colors.text : colors.entry;

  return (
    <Pressable
      onPress={() => p.onPress(i)}
      style={{ width: size, height: size, backgroundColor: given ? colors.given : undefined }}
      accessibilityLabel={label}
      accessibilityRole="button"
    >
      <Animated.View
        style={[
          styles.cell,
          { backgroundColor: p.bg },
          { transform: [{ scale: rippleScale }] },
        ]}
      >
        <Animated.View style={[styles.ripple, { backgroundColor: colors.selected, opacity: p.ripple }]} />
        {value ? (
          <Text style={[styles.digit, { fontSize, color: textColor, fontWeight: given ? '800' : '400' }]}>{value}</Text>
        ) : notes ? (
          <View style={styles.notes}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
              const on = (notes & (1 << (d - 1))) !== 0;
              const hi = on && p.noteHighlight === d;
              return (
                <View key={d} style={styles.noteSlot}>
                  <Text
                    style={{
                      fontSize: noteSize,
                      lineHeight: noteSize + 1,
                      color: hi ? colors.text : colors.notes,
                      fontWeight: hi ? '900' : '500',
                    }}
                  >
                    {on ? d : ''}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
        {p.mistake && <View style={[styles.mistakeMark, { borderTopColor: colors.wrong }]} />}
      </Animated.View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  board: { borderWidth: 2, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ripple: { ...StyleSheet.absoluteFillObject },
  digit: { textAlign: 'center', includeFontPadding: false, fontVariant: ['tabular-nums'] },
  notes: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', flexWrap: 'wrap', padding: 1 },
  noteSlot: { width: '33.33%', height: '33.33%', alignItems: 'center', justifyContent: 'center' },
  // A small triangle in the top-right corner: a mistake is never colour alone.
  mistakeMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 0,
    height: 0,
    borderTopWidth: 8,
    borderLeftWidth: 8,
    borderLeftColor: 'transparent',
  },
});
