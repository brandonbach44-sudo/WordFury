// Crossword results (CROSSWORD_PLAN.md 9.3), on the shared ResultsScreen:
// the final time as hero (with a note when assists were added), exactly
// three pills (Best, Average, Assists, compared only with the same grid
// size), the finished grid as the signature, a Show clues toggle, chips
// (Fury points highlighted, then No help, New best, Under a minute), all
// time stats, the countdown, Main Menu, Share and View Puzzle, and a Report
// a clue line that opens the feedback form with the puzzle and clue filled
// in.

import React, { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import FeedbackForm from '../../../FeedbackForm';
import { Card, ChipSpec, LifetimeSpec, PillTriple, ResultsScreen } from '../../shared/ResultsScreen';
import { useTheme } from '../../shared/ThemeContext';
import { formatClock } from '../../shared/leaderboards/boards';
import { finishPoints } from '../../shared/leaderboards/furyPoints';
import { formatDisplayDate, useCountdownToMidnight } from '../../mapgame/utils/share';
import type { Puzzle } from '../engine/puzzles';
import { FAST_SECONDS, REAL_ATTEMPT_MAX_ASSISTS } from '../engine/scoring';
import { CrosswordStats, averageTime, dateFromISO, liveStreak, sizeStats, totalOfSizes } from '../utils/storage';
import { buildShareText, clueReportMessage, timeBreakdown } from '../utils/share';
import type { BoardColors } from './CrosswordBoard';
import { FinishedGridPicture } from './FinishedGridPicture';

interface Props {
  visible: boolean;
  dateISO: string;
  puzzle: Puzzle;
  size: string;
  rerun: boolean;
  solved: boolean;
  clockSeconds: number;
  finalSeconds: number | null;
  assists: number;
  letters: string[];
  revealed: boolean[];
  colors: BoardColors;
  /** Stats after this game; null while they load. */
  stats: CrosswordStats | null;
  /** Best time at this size before this game (for "New best"). */
  previousBest: number | null;
  /** The daily rank mark, when the result is posted. */
  heroCorner?: React.ReactNode;
  onClose: () => void;
  onMainMenu: () => void;
}

export function CrosswordResults(p: Props) {
  const { background } = useTheme();
  const countdown = useCountdownToMidnight();
  const [reportOpen, setReportOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const solvedTime = p.solved && p.finalSeconds !== null ? p.finalSeconds : null;
  const sub = background.secondaryText;
  const text = background.textColor;

  const sizeNow = p.stats ? sizeStats(p.stats, p.size) : null;
  const avg = sizeNow ? averageTime(sizeNow) : null;
  const best = sizeNow?.bestTime ?? null;
  const pills: PillTriple = [
    { label: 'Best', value: best !== null ? formatClock(best) : '-' },
    { label: 'Average', value: avg !== null ? formatClock(avg) : '-' },
    { label: 'Assists', value: p.solved ? `${p.assists}` : '-' },
  ];

  const newBest = solvedTime !== null && !p.rerun && (p.previousBest === null || solvedTime < p.previousBest);

  const chips: ChipSpec[] = [];
  const real = solvedTime !== null && p.assists <= REAL_ATTEMPT_MAX_ASSISTS;
  chips.push({ label: `+${finishPoints(real)} Fury points`, highlighted: true });
  if (solvedTime !== null && p.assists === 0) chips.push({ label: 'No help' });
  // The first solve at a size is not a "new best": there is nothing to beat.
  if (newBest && p.previousBest !== null) chips.push({ label: 'New best' });
  if (solvedTime !== null && solvedTime < FAST_SECONDS) chips.push({ label: 'Under a minute' });

  const n = p.puzzle.rows.length;
  const signature = (
    <Card padding={14}>
      <Text style={[styles.caption, { color: sub }]}>{p.solved ? 'Finished grid' : 'Revealed grid'}</Text>
      <FinishedGridPicture
        rows={p.puzzle.rows}
        letters={p.letters}
        revealed={p.revealed}
        colors={p.colors}
        size={n > 5 ? 168 : 150}
      />
      {p.revealed.some(Boolean) && (
        <Text style={[styles.note, { color: sub }]}>A dot marks a revealed letter.</Text>
      )}
    </Card>
  );

  const clueList = (
    <View>
      {(['across', 'down'] as const).map((dir) => (
        <View key={dir} style={{ marginBottom: 8 }}>
          <Text style={[styles.dirHead, { color: text }]}>{dir === 'across' ? 'Across' : 'Down'}</Text>
          {p.puzzle.grid.slots.map((s, si) =>
            s.dir !== dir ? null : (
              <Text key={si} style={[styles.clueRow, { color: sub }]}>
                <Text style={{ fontWeight: '800', color: text }}>{s.num} </Text>
                {p.puzzle.clues[si]}
                <Text style={{ fontWeight: '800', color: text }}>{`  ${s.answer}`}</Text>
              </Text>
            ),
          )}
        </View>
      ))}
    </View>
  );

  let lifetime: LifetimeSpec | undefined;
  if (p.stats) {
    lifetime = {
      pills: [
        { label: 'Current Streak', value: `${liveStreak(p.stats)}` },
        { label: 'Best Streak', value: `${p.stats.daily.bestStreak}` },
        { label: 'Solved', value: `${totalOfSizes(p.stats).solved}` },
      ],
    };
  }

  const onShare = async () => {
    try {
      await Share.share({
        message: buildShareText({
          dateISO: p.dateISO,
          title: p.puzzle.title,
          solved: p.solved,
          finalSeconds: p.finalSeconds,
          assists: p.assists,
        }),
      });
    } catch {
      // The share sheet was dismissed or unavailable.
    }
  };

  const extra = (
    <View style={styles.extra}>
      {p.rerun && (
        <Text style={[styles.note, { color: sub }]}>
          This was a rerun, so it is not on the leaderboard. Update Word Fury for new puzzles.
        </Text>
      )}
      <Pressable
        onPress={() => setReportOpen((o) => !o)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ expanded: reportOpen }}
      >
        <Text style={[styles.reportLink, { color: text }]}>Report a clue</Text>
      </Pressable>
      {reportOpen && (
        <View style={{ marginTop: 8 }}>
          <Text style={[styles.note, { color: sub, marginBottom: 6 }]}>Which clue?</Text>
          {p.puzzle.grid.slots.map((s, si) => (
            <Pressable
              key={si}
              onPress={() =>
                setReport(
                  clueReportMessage({
                    puzzleId: p.puzzle.id,
                    dateISO: p.dateISO,
                    label: `${s.num} ${s.dir === 'across' ? 'Across' : 'Down'}`,
                    clue: p.puzzle.clues[si],
                    answer: s.answer,
                  }),
                )
              }
              style={({ pressed }) => [styles.reportRow, { borderColor: background.borderColor, opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
            >
              <Text style={[styles.clueRow, { color: sub }]} numberOfLines={2}>
                <Text style={{ fontWeight: '800', color: text }}>
                  {s.num}
                  {s.dir === 'across' ? 'A' : 'D'}{' '}
                </Text>
                {p.puzzle.clues[si]}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <FeedbackForm
        visible={report !== null}
        initialCategory="bug"
        initialMessage={report ?? ''}
        onClose={() => setReport(null)}
      />
    </View>
  );

  return (
    <ResultsScreen
      visible={p.visible}
      gameName="CROSSWORD"
      onClose={p.onClose}
      title={p.solved ? 'Solved!' : 'Revealed'}
      subtitle={p.puzzle.title ?? formatDisplayDate(dateFromISO(p.dateISO))}
      badge={p.rerun ? ['Rerun'] : undefined}
      hero={{
        label: p.solved ? 'Time' : 'Revealed after',
        value: formatClock(solvedTime ?? p.clockSeconds),
        note: solvedTime !== null && p.assists > 0 ? timeBreakdown(p.clockSeconds, p.assists, solvedTime) : undefined,
      }}
      heroCorner={p.heroCorner}
      pills={pills}
      signature={signature}
      toggle={{ label: 'Show clues', content: clueList }}
      chips={chips}
      lifetime={lifetime}
      extra={extra}
      countdown={{ label: 'Next crossword in', value: countdown }}
      onMainMenu={p.onMainMenu}
      onShare={onShare}
      shareLabel="Share Result"
      onViewPuzzle={p.onClose}
    />
  );
}

const styles = StyleSheet.create({
  caption: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 10,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  note: { fontSize: 13, textAlign: 'center', marginTop: 8 },
  dirHead: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  clueRow: { fontSize: 14, lineHeight: 19, marginBottom: 4 },
  extra: { alignItems: 'stretch', marginTop: 4 },
  reportLink: { fontSize: 14, fontWeight: '700', textDecorationLine: 'underline', textAlign: 'center', marginTop: 10 },
  reportRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
});
