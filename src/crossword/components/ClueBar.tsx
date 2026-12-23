// The clue bar (CROSSWORD_PLAN.md 7.1): the current clue in large text, two
// lines at most, with previous and next arrows at each side. Tapping the
// text switches between Across and Down.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { withOpacity } from '../../shared/ResultsScreen';

export const CLUE_BAR_H = 56;

interface Props {
  width: number;
  /** "1A" style label. */
  label: string;
  /** Spoken label: "1 Across". */
  spoken: string;
  clue: string;
  accent: string;
  textColor: string;
  hidden: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
}

export function ClueBar(p: Props) {
  return (
    <View style={[styles.bar, { width: p.width, backgroundColor: withOpacity(p.accent, 0.15) }]}>
      <Pressable
        onPress={p.onPrev}
        disabled={p.hidden}
        hitSlop={6}
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel="Previous clue"
      >
        <Ionicons name="chevron-back" size={24} color={p.textColor} style={{ opacity: p.hidden ? 0.3 : 1 }} />
      </Pressable>
      <Pressable
        onPress={p.onToggle}
        disabled={p.hidden}
        style={styles.textWrap}
        accessibilityRole="button"
        accessibilityLabel={p.hidden ? 'Paused' : `${p.spoken}: ${p.clue}`}
        accessibilityHint="Switches between Across and Down"
        accessibilityLiveRegion="polite"
      >
        {p.hidden ? null : (
          <Text style={[styles.clue, { color: p.textColor }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            <Text style={styles.label}>{p.label} </Text>
            {p.clue}
          </Text>
        )}
      </Pressable>
      <Pressable
        onPress={p.onNext}
        disabled={p.hidden}
        hitSlop={6}
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel="Next clue"
      >
        <Ionicons name="chevron-forward" size={24} color={p.textColor} style={{ opacity: p.hidden ? 0.3 : 1 }} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: CLUE_BAR_H, borderRadius: 10, flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 36, height: CLUE_BAR_H, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, height: CLUE_BAR_H, justifyContent: 'center' },
  clue: { fontSize: 17, fontWeight: '600', lineHeight: 21 },
  label: { fontWeight: '800' },
});
