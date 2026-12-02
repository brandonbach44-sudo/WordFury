// src/shared/ReportWordForm.tsx
//
// "Report a word": the one way to tell us the dictionary is missing a word.
// It lives in two places, the bottom of the home screen and Settings, and
// both open the form through useReportWordForm so they behave the same.
//
// The form opens prefilled with the rejected words recorded during play (see
// wordReports.ts) if there are any, otherwise with "Words I think should be
// accepted: ". Pending words are cleared only after a successful send.

import React, { useCallback, useState } from 'react';
import FeedbackForm from '../../FeedbackForm';
import { buildReportMessage, clearWordReports, loadPendingReports, type WordReport } from './wordReports';

export const REPORT_WORD_PREFILL = 'Words I think should be accepted: ';

/** The form's prefill: the pending words, or the plain sentence. */
export function reportWordMessage(reports: WordReport[]): string {
  return reports.length > 0 ? buildReportMessage(reports) : REPORT_WORD_PREFILL;
}

/**
 * Returns a function that opens the Report a word form, and the form element
 * to render once on the screen. onSent runs after a successful send, once the
 * pending words are cleared, so a screen can refresh what it shows.
 */
export function useReportWordForm(onSent?: () => void): {
  openReportWord: () => void;
  reportWordForm: React.ReactElement;
} {
  const [open, setOpen] = useState<{ message: string; hasReports: boolean } | null>(null);

  const openReportWord = useCallback(() => {
    loadPendingReports()
      .then(({ reports }) => reports)
      .catch((): WordReport[] => [])
      .then((reports) => {
        setOpen({ message: reportWordMessage(reports), hasReports: reports.length > 0 });
      });
  }, []);

  const reportWordForm = (
    <FeedbackForm
      visible={open !== null}
      initialCategory="suggestion"
      initialMessage={open?.message ?? ''}
      onSent={() => {
        const cleared = open?.hasReports ? clearWordReports() : Promise.resolve();
        cleared.catch(() => {}).then(() => onSent?.());
      }}
      onClose={() => setOpen(null)}
    />
  );

  return { openReportWord, reportWordForm };
}
