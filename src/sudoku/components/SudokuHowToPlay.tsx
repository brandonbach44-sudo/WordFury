// How to Play for Sudoku: the intro cards and the short rules list, shared
// by the menu and the play screen's (?) button.

import React from 'react';
import { Text, View } from 'react-native';
import GameIntro from '../../shared/GameIntro';
import { useTheme } from '../../shared/ThemeContext';
import { SUDOKU_INK } from '../../shared/gameColors';

export const SUDOKU_RULES = [
  'Fill the grid so every row, column and 3x3 box has 1 to 9 once.',
  'Tap a cell, then a number. Switch to Pencil to write notes.',
  'Every puzzle has one answer and never needs a guess.',
];

export function SudokuHowToPlay({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { background } = useTheme();
  const ink = background.isDark ? SUDOKU_INK.dark : SUDOKU_INK.light;
  const onInk = background.isDark ? SUDOKU_INK.light : SUDOKU_INK.dark;
  const text = background.textColor;
  const sub = background.secondaryText;
  return (
    <GameIntro
      visible={visible}
      onClose={onClose}
      accentColor={ink}
      onAccentColor={onInk}
      cards={[
        {
          heading: 'Fill every row, column and box',
          body: 'Each row, column and 3x3 box gets the numbers 1 to 9, once each. Some are given; you find the rest.',
          visual: <MiniRow digits="5 3 _ _ 7 _ _ _ _" text={text} border={sub} />,
        },
        {
          heading: 'Pen and Pencil',
          body: 'Tap a square, then a number. Pen writes your answer; Pencil writes small notes. Hold a number to write a note without switching.',
        },
        {
          heading: 'One answer, no guessing',
          body: 'Every puzzle has exactly one solution, and you can always reach it by logic. Stuck? The menu has a hint, for 30 seconds on your time. Everyone gets the same Medium puzzle each day.',
        },
      ]}
    />
  );
}

function MiniRow({ digits, text, border }: { digits: string; text: string; border: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {digits.split(' ').map((d, i) => (
        <View
          key={i}
          style={{
            width: 26,
            height: 26,
            borderWidth: 1,
            borderColor: border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: text, fontWeight: '800', fontSize: 15 }}>{d === '_' ? '' : d}</Text>
        </View>
      ))}
    </View>
  );
}
