// src/shared/ReportWordRow.tsx
//
// The "Report a word" row at the bottom of the home screen. It is always
// there, every visit, whether or not anything is pending, and it has no X:
// the old prompt only appeared when rejected words were waiting and hid for
// the day after one dismissal, so players thought reporting had been removed.
//
// When words were rejected during play (recorded silently by
// recordRejectedWord), the subtitle says how many, and the form opens
// prefilled with them. Settings' "Report a Word" opens the same form.

import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from './ThemeContext';
import { useReportWordForm } from './ReportWordForm';
import { loadPendingReports } from './wordReports';

export function reportWordSubtitle(pendingCount: number): string {
  if (pendingCount === 0) return "A real word a game didn't accept";
  return pendingCount === 1
    ? "1 word you tried wasn't accepted"
    : `${pendingCount} words you tried weren't accepted`;
}

export function ReportWordRow() {
  const { background } = useTheme();
  const [pendingCount, setPendingCount] = useState(0);

  const load = useCallback(() => {
    let cancelled = false;
    loadPendingReports()
      .then(({ reports }) => {
        if (!cancelled) setPendingCount(reports.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // The home screen stays mounted while games are played on top of it, so
  // refresh the count each time it comes back into focus.
  useFocusEffect(load);
  const { openReportWord, reportWordForm } = useReportWordForm(load);

  return (
    <>
      <Pressable
        onPress={openReportWord}
        style={({ pressed }) => [styles.row, { borderColor: background.borderColor, opacity: pressed ? 0.6 : 0.9 }]}
        accessibilityRole="button"
        accessibilityLabel="Report a word"
        accessibilityHint="Opens a form to tell us about a real word a game did not accept"
      >
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: background.textColor }]}>Report a word</Text>
          <Text style={[styles.subtitle, { color: background.secondaryText }]}>
            {reportWordSubtitle(pendingCount)}
          </Text>
        </View>
        <Text style={[styles.action, { color: background.textColor }]}>Report</Text>
      </Pressable>
      {reportWordForm}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    gap: 8,
  },
  textWrap: { flex: 1 },
  title: { fontSize: 12.5, fontWeight: '800' },
  subtitle: { fontSize: 11.5, marginTop: 2 },
  action: { fontSize: 11.5, fontWeight: '800', textDecorationLine: 'underline' },
});
