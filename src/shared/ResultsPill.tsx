// src/shared/ResultsPill.tsx
//
// The small "Results" pill near the bottom of a finished puzzle. After View
// Puzzle (or the X) closes the results, this is the way back to them. Same
// look in every game. Render it last inside the play screen so it sits above
// the board; it only reopens the results, it never restarts or replays.
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from './ThemeContext';

type Props = {
  visible: boolean;
  onPress: () => void;
};

export const ResultsPill: React.FC<Props> = ({ visible, onPress }) => {
  const { background } = useTheme();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Show results"
      style={({ pressed }) => [
        styles.pill,
        {
          bottom: insets.bottom + 16,
          backgroundColor: background.cardColor,
          borderColor: background.borderColor,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text style={[styles.text, { color: background.textColor }]}>Results</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    alignSelf: 'center',
    borderWidth: 2,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 22,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  text: { fontSize: 14, fontWeight: '800' },
});

export default ResultsPill;
