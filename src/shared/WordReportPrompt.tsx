// src/shared/WordReportPrompt.tsx
//
// The dim "N words you tried weren't in our dictionary, Report" row.
//
// It shows on the home screen and at the bottom of every word game's results
// while rejected words are pending (see wordReports.ts). recordRejectedWord()
// still fires silently mid-play; nothing interrupts a game in progress.
//
// Dismissing it (X) hides it on this screen only. It comes back here once a
// new rejected word is recorded in any game. It used to be offered once a day
// across the whole app, so one dismissal hid it everywhere until tomorrow and
// players took that to mean reporting had been removed.
//
// Self-contained on purpose: a screen only needs <WordReportPrompt screen=... />,
// no state to wire up and no FeedbackForm to mount. Renders nothing when there
// is nothing to offer here. WordResultsReportFooter adds the always-visible
// Suggest a word link under it, for a word game's results.

import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from './ThemeContext';
import FeedbackForm from '../../FeedbackForm';
import { SuggestWordLink } from './SuggestWordLink';
import {
  buildReportMessage,
  clearWordReports,
  dismissReportPrompt,
  loadReportsToOffer,
  subscribeWordReports,
  type ReportScreen,
  type WordReport,
} from './wordReports';

export function WordReportPrompt({ screen }: { screen: ReportScreen }) {
  const { background } = useTheme();
  const [pendingReports, setPendingReports] = useState<WordReport[]>([]);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    loadReportsToOffer(screen)
      .then((reports) => {
        if (!cancelled) setPendingReports(reports);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [screen]);

  // A results screen is usually a fresh mount (a game just ended), so a plain
  // effect covers it. The home screen stays mounted across navigations, so it
  // needs the focus-based version to refresh after returning from a game. The
  // subscription catches a send from the Suggest a word link on this screen.
  useEffect(load, [load]);
  useFocusEffect(load);
  useEffect(() => subscribeWordReports(load), [load]);

  if (pendingReports.length === 0) return null;

  return (
    <>
      <View style={[styles.row, { borderColor: background.borderColor }]}>
        <Pressable style={styles.main} onPress={() => setShowForm(true)}>
          <Text style={[styles.text, { color: background.secondaryText }]}>
            {pendingReports.length === 1
              ? "1 word you tried wasn't in our dictionary"
              : `${pendingReports.length} words you tried weren't in our dictionary`}
          </Text>
          <Text style={[styles.action, { color: background.textColor }]}>Report</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setPendingReports([]);
            dismissReportPrompt(screen).catch(() => {});
          }}
          hitSlop={10}
          style={styles.dismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        >
          <X size={16} color={background.secondaryText} />
        </Pressable>
      </View>

      <FeedbackForm
        visible={showForm}
        initialCategory="other"
        initialMessage={buildReportMessage(pendingReports)}
        onSent={() => {
          setPendingReports([]);
          clearWordReports().catch(() => {});
        }}
        // Closing the form without sending leaves the row up: only the X and a
        // successful send take it away.
        onClose={() => setShowForm(false)}
      />
    </>
  );
}

/**
 * The bottom of a word game's results: the prompt row when words are pending,
 * then the Suggest a word link, which is always there.
 */
export function WordResultsReportFooter({ screen }: { screen: ReportScreen }) {
  return (
    <View style={styles.footer}>
      <WordReportPrompt screen={screen} />
      <SuggestWordLink />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: 16 },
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
    opacity: 0.9,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontSize: 11.5, flexShrink: 1 },
  action: { fontSize: 11.5, fontWeight: '800', textDecorationLine: 'underline' },
  dismiss: { paddingLeft: 8 },
});
