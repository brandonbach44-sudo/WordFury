// A small picture of the finished board, for the results card: givens in
// the full ink colour, the player's entries in a lighter shade of it, thick
// lines between the 3x3 boxes. Not interactive.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { withOpacity } from '../../shared/ResultsScreen';

interface Props {
  values: number[];
  givens: number[];
  /** The Sudoku ink for the theme (near-black, or near-white on dark). */
  ink: string;
  size?: number;
}

export function SolvedBoardPicture({ values, givens, ink, size = 171 }: Props) {
  // The 1.5 pt outer border sits inside `size`.
  const cell = (size - 3) / 9;
  const fontSize = Math.round(cell * 0.62);
  const entry = withOpacity(ink, 0.5);
  const thin = withOpacity(ink, 0.18);
  return (
    <View
      style={[styles.board, { width: size, height: size, borderColor: ink }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="The solved board"
    >
      {Array.from({ length: 9 }, (_, r) => (
        <View key={r} style={styles.row}>
          {Array.from({ length: 9 }, (_, c) => {
            const i = r * 9 + c;
            const v = values[i];
            const given = givens[i] !== 0;
            return (
              <View key={c} style={[styles.cell, { width: cell, height: cell }]}>
                {v ? (
                  <Text
                    allowFontScaling={false}
                    style={[styles.digit, { fontSize, color: given ? ink : entry, fontWeight: given ? '800' : '500' }]}
                  >
                    {v}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
          const thick = k % 3 === 0;
          const w = thick ? 1.5 : StyleSheet.hairlineWidth;
          const color = thick ? ink : thin;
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
}

const styles = StyleSheet.create({
  board: { borderWidth: 1.5, borderRadius: 3, overflow: 'hidden', alignSelf: 'center' },
  row: { flexDirection: 'row' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  digit: { textAlign: 'center', includeFontPadding: false, fontVariant: ['tabular-nums'] },
});
