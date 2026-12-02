// src/shared/SuggestWordLink.tsx
//
// "Suggest a word": the always-there way to tell us the dictionary is missing
// a word. It shows at the bottom of every word game's menu and results, every
// time, even with nothing pending, because the prompt row (WordReportPrompt)
// only appears when the player has rejected words waiting.
//
// useSuggestWordForm holds the open logic, shared with Settings' "Suggest a
// Word" row, so every entry point behaves the same: the feedback form opens
// prefilled with the pending rejected words if there are any, otherwise with
// "Words I think should be accepted: ". Pending words are cleared only after a
// successful send.

import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import FeedbackForm from '../../FeedbackForm';
import { useTheme } from './ThemeContext';
import { buildReportMessage, clearWordReports, loadPendingReports, type WordReport } from './wordReports';

export const SUGGEST_WORD_PREFILL = 'Words I think should be accepted: ';

/** The form's prefill: the pending words, or the plain sentence. */
export function suggestWordMessage(reports: WordReport[]): string {
  return reports.length > 0 ? buildReportMessage(reports) : SUGGEST_WORD_PREFILL;
}

/**
 * Returns a function that opens the Suggest a word form, and the form element
 * to render once somewhere on the screen.
 */
export function useSuggestWordForm(): { openSuggestWord: () => void; suggestWordForm: React.ReactElement } {
  const [open, setOpen] = useState<{ message: string; hasReports: boolean } | null>(null);

  const openSuggestWord = useCallback(() => {
    loadPendingReports()
      .catch((): WordReport[] => [])
      .then((reports) => {
        setOpen({ message: suggestWordMessage(reports), hasReports: reports.length > 0 });
      });
  }, []);

  const suggestWordForm = (
    <FeedbackForm
      visible={open !== null}
      initialCategory="suggestion"
      initialMessage={open?.message ?? ''}
      onSent={() => {
        if (open?.hasReports) clearWordReports().catch(() => {});
      }}
      onClose={() => setOpen(null)}
    />
  );

  return { openSuggestWord, suggestWordForm };
}

/** A small centered text link. Drop it at the bottom of a menu or results. */
export function SuggestWordLink({ style }: { style?: StyleProp<ViewStyle> }) {
  const { background } = useTheme();
  const { openSuggestWord, suggestWordForm } = useSuggestWordForm();

  return (
    <>
      <Pressable
        onPress={openSuggestWord}
        hitSlop={10}
        style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }, style]}
        accessibilityRole="button"
        accessibilityLabel="Suggest a word"
        accessibilityHint="Opens a form to tell us about a real word the game did not accept"
      >
        <Text style={[styles.text, { color: background.secondaryText }]}>Suggest a word</Text>
      </Pressable>
      {suggestWordForm}
    </>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 12, marginTop: 8 },
  text: { fontSize: 12.5, fontWeight: '700', textDecorationLine: 'underline' },
});
