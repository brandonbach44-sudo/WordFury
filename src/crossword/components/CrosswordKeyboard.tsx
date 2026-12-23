// The built-in keyboard (CROSSWORD_PLAN.md 7.1): QWERTY in three rows with a
// delete key, so the phone keyboard never appears. Keys act on press-in, for
// a fast typing feel.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const GAP = 5;
const ROW_GAP = 7;

interface Props {
  width: number;
  keyHeight: number;
  disabled: boolean;
  textColor: string;
  keyColor: string;
  borderColor: string;
  onLetter: (letter: string) => void;
  onDelete: () => void;
}

/** Total height for a key height: three rows and the gaps between them. */
export function keyboardHeight(keyHeight: number): number {
  return keyHeight * 3 + ROW_GAP * 2;
}

export function CrosswordKeyboard(p: Props) {
  const keyWidth = Math.floor((p.width - GAP * 9) / 10);
  const key = (label: string) => (
    <Pressable
      key={label}
      onPressIn={() => !p.disabled && p.onLetter(label)}
      disabled={p.disabled}
      style={({ pressed }) => [
        styles.key,
        {
          width: keyWidth,
          height: p.keyHeight,
          backgroundColor: p.keyColor,
          borderColor: p.borderColor,
          opacity: p.disabled ? 0.4 : pressed ? 0.55 : 1,
        },
      ]}
      accessibilityRole="keyboardkey"
      accessibilityLabel={label}
    >
      <Text allowFontScaling={false} style={[styles.label, { color: p.textColor }]}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ width: p.width, gap: ROW_GAP }}>
      {ROWS.map((row, r) => (
        <View key={row} style={[styles.row, { gap: GAP }]}>
          {row.split('').map(key)}
          {r === 2 && (
            <Pressable
              onPressIn={() => !p.disabled && p.onDelete()}
              disabled={p.disabled}
              style={({ pressed }) => [
                styles.key,
                {
                  width: Math.round(keyWidth * 1.6),
                  height: p.keyHeight,
                  backgroundColor: p.keyColor,
                  borderColor: p.borderColor,
                  opacity: p.disabled ? 0.4 : pressed ? 0.55 : 1,
                },
              ]}
              accessibilityRole="keyboardkey"
              accessibilityLabel="Delete"
            >
              <Ionicons name="backspace-outline" size={24} color={p.textColor} />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center' },
  key: { borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 20, fontWeight: '700' },
});
