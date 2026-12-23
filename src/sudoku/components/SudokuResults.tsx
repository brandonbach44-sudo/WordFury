// Sudoku results (SUDOKU_PLAN.md 7.6), on the shared ResultsScreen: the
// final time as hero (with the daily's rank mark), exactly three pills, a
// small picture of the solved board as the signature, Fury points and the countdown for the daily,
// Play Again for Quick Play, lifetime stats and a spoiler-free share.
import React from 'react';
import { Share, StyleSheet, Text } from 'react-native';
import { Card, ChipSpec, LifetimeSpec, PillTriple, ResultsScreen } from '../../shared/ResultsScreen';
import { useTheme } from '../../shared/ThemeContext';
import { SUDOKU_INK } from '../../shared/gameColors';
import { DailyRankMark } from '../../shared/leaderboards/ui';
import { BOARDS, formatClock } from '../../shared/leaderboards/boards';
import { finishPoints } from '../../shared/leaderboards/furyPoints';
import type { Level } from '../engine/board';
import { PAR_SECONDS } from '../engine/scoring';
import { SudokuStats, averageTime, liveStreak, totalOf } from '../utils/storage';
import { LEVEL_LABELS, buildShareText, placedLine, timeBreakdown } from '../utils/share';
import { formatDisplayDate, useCountdownToMidnight } from '../../mapgame/utils/share';
import { SolvedBoardPicture } from './SolvedBoardPicture';

interface Props {
  visible: boolean;
  mode: 'daily' | 'quickplay';
  dateISO?: string;
  level: Level;
  solved: boolean;
  clockSeconds: number;
  finalSeconds: number | null;
  assists: number;
  /** The board as it ended, and the givens, for the picture. */
  values: number[];
  givens: number[];
  /** Auto candidates was used (tagged, plan 7.3). */
  autoCandidates: boolean;
  /** Stats after this game; null while they load. */
  stats: SudokuStats | null;
  /** Best final time at this level before this game (for "New best"). */
  previousBest: number | null;
  onClose: () => void;
  onMainMenu: () => void;
  onPlayAgain?: () => void;
}

export function SudokuResults(p: Props) {
  const { background } = useTheme();
  const countdown = useCountdownToMidnight();
  const isDaily = p.mode === 'daily';
  const solvedTime = p.solved && p.finalSeconds !== null ? p.finalSeconds : null;

  const pills: PillTriple = [
    { label: 'Level', value: LEVEL_LABELS[p.level] },
    { label: 'Hints', value: p.solved ? `${p.assists}` : '-' },
    { label: 'Par', value: formatClock(PAR_SECONDS[p.level]) },
  ];

  const note =
    solvedTime === null
      ? undefined
      : p.previousBest !== null && solvedTime < p.previousBest
        ? 'New best time!'
        : solvedTime <= PAR_SECONDS[p.level]
          ? 'Under par!'
          : undefined;

  const signature = (
    <Card padding={14}>
      <Text style={[styles.caption, { color: background.secondaryText }]}>Solved board</Text>
      <SolvedBoardPicture values={p.values} givens={p.givens} ink={background.isDark ? SUDOKU_INK.dark : SUDOKU_INK.light} />
      {solvedTime !== null && p.assists > 0 && (
        <Text style={[styles.breakdown, { color: background.secondaryText }]}>
          {timeBreakdown(p.clockSeconds, p.assists, solvedTime)}
        </Text>
      )}
    </Card>
  );

  const chips: ChipSpec[] = [];
  if (isDaily) {
    const real = solvedTime !== null && BOARDS.sudoku.isRealAttempt(BOARDS.sudoku.encode({ finalSeconds: solvedTime, assists: p.assists }));
    chips.push({ label: `+${finishPoints(real)} Fury points`, highlighted: true });
  }
  if (p.autoCandidates) chips.push({ label: 'Auto candidates' });

  let lifetime: LifetimeSpec | undefined;
  if (p.stats) {
    const s = p.stats;
    const levelStats = isDaily ? s.daily.levels[p.level] : s.quickplay.levels[p.level];
    const avg = averageTime(levelStats);
    const best = levelStats.bestTime;
    const line = placedLine(s.lifetime.digitsPlaced, s.lifetime.solved);
    lifetime = {
      pills: isDaily
        ? [
            { label: 'Streak', value: `${liveStreak(s)}` },
            { label: 'Best', value: best !== null ? formatClock(best) : '-' },
            { label: 'Solved', value: `${totalOf(s.daily.levels).solved}` },
          ]
        : [
            { label: 'Best', value: best !== null ? formatClock(best) : '-' },
            { label: 'Average', value: avg !== null ? formatClock(avg) : '-' },
            { label: 'Solved', value: `${levelStats.solved}` },
          ],
      ...(line ? { caption: line } : {}),
    };
  }

  const onShare = async () => {
    try {
      await Share.share({
        message: buildShareText({
          level: p.level,
          dateISO: isDaily ? p.dateISO : undefined,
          solved: p.solved,
          clockSeconds: p.clockSeconds,
          finalSeconds: p.finalSeconds,
          assists: p.assists,
        }),
      });
    } catch {
      // The share sheet was dismissed or unavailable.
    }
  };

  const common = {
    visible: p.visible,
    gameName: 'SUDOKU',
    onClose: p.onClose,
    title: isDaily ? (p.solved ? "Today's Sudoku" : 'Revealed') : p.solved ? 'Solved!' : 'Revealed',
    subtitle: isDaily ? formatDisplayDate() : undefined,
    badge: isDaily ? undefined : ['Quick Play'],
    hero: {
      label: p.solved ? 'Time' : 'Revealed after',
      value: formatClock(solvedTime ?? p.clockSeconds),
      note,
    },
    pills,
    signature,
    chips: chips.length ? chips : undefined,
    lifetime,
    onMainMenu: p.onMainMenu,
    onShare,
    shareLabel: 'Share Result',
  };

  return isDaily ? (
    <ResultsScreen
      {...common}
      heroCorner={p.solved ? <DailyRankMark gameId="sudoku" dateISO={p.dateISO} visible={p.visible} /> : undefined}
      countdown={{ label: 'Next daily in', value: countdown }}
    />
  ) : (
    <ResultsScreen {...common} onPlayAgain={p.onPlayAgain} />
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
  breakdown: { fontSize: 13, textAlign: 'center', marginTop: 10, fontVariant: ['tabular-nums'] },
});
