// A small picture of the finished grid, for the results card: letters in the
// theme text colour, black squares in the board's ink, and a corner dot on
// each revealed letter. Not interactive.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BoardColors } from './CrosswordBoard';

interface Props {
  rows: readonly string[];
  letters: string[];
  revealed: boolean[];
  colors: BoardColors;
  size?: number;
}

export function FinishedGridPicture({ rows, letters, revealed, colors, size = 150 }: Props) {
  const n = rows.length;
  const gap = 1;
  const cell = (size - 3 - gap * (n - 1)) / n;
  const revealedCount = revealed.filter(Boolean).length;
  return (
    <View
      style={[styles.board, { width: size, height: size, backgroundColor: colors.line, borderColor: colors.border, gap }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        revealedCount ? `The finished grid, ${revealedCount} ${revealedCount === 1 ? 'letter' : 'letters'} revealed` : 'The finished grid'
      }
    >
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, { gap }]}>
          {row.split('').map((ch, c) => {
            const i = r * n + c;
            if (ch === '#') return <View key={c} style={{ width: cell, height: cell, backgroundColor: colors.black }} />;
            return (
              <View key={c} style={[styles.cell, { width: cell, height: cell, backgroundColor: colors.cell }]}>
                <Text allowFontScaling={false} style={[styles.letter, { fontSize: Math.round(cell * 0.55), color: colors.text }]}>
                  {letters[i]}
                </Text>
                {revealed[i] && (
                  <View
                    style={{
                      position: 'absolute',
                      right: 2,
                      bottom: 2,
                      width: Math.max(3, cell * 0.14),
                      height: Math.max(3, cell * 0.14),
                      borderRadius: cell,
                      backgroundColor: colors.accent,
                    }}
                  />
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderWidth: 1.5, borderRadius: 3, overflow: 'hidden', alignSelf: 'center' },
  row: { flexDirection: 'row' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontWeight: '800', includeFontPadding: false },
});
