// src/hexhive/screens/HexHivePlayScreen.tsx
// Core gameplay screen — used by both the daily puzzle and Quick Play mode.
// Owns the current guess, found-word set, scoring, achievement checks, and
// persistence for whichever mode it's given.
//
// Quick Play gets a 60-second timer (a fast-burst mode with no streak);
// Daily stays untimed and persistent, matching the reference game. Both the
// Quick Play "Time's Up!" summary and the Daily "Full Clear!" celebration are
// centered modal overlays on top of the (locked or still-playable) board,
// mirroring Wordle's WordleResultOverlay layout: brand → title/subtitle → a
// boxed highlight (rank, standing in for Wordle's "Solution" box) → stat-pill
// sections → button row → share button → dismiss button.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lightbulb } from 'lucide-react-native';
import { useTheme } from '../../shared/ThemeContext';
import { HapticManager } from '../../shared/HapticManager';
import { recordRejectedWord } from '../../shared/wordReports';
import { AchievementPopup } from '../../shared/AchievementPopup';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { syncDailyReminder, maybeFlagReminderOptIn } from '../../shared/dailyReminders';
import { createHexHiveSubmitter } from '../../shared/leaderboards/submit';
import { DailyRankMark } from '../../shared/leaderboards/ui';
import HexGrid, { type Feedback } from '../components/HexGrid';
import WordList from '../components/WordList';
import RankProgressBar from '../components/RankProgressBar';
import { ResultsScreen, Card, type PillTriple, type LifetimeSpec } from '../../shared/ResultsScreen';
import { ResultsPill } from '../../shared/ResultsPill';
import Svg, { Polygon } from 'react-native-svg';
import type { HexHivePuzzle } from '../data/puzzles';
import { getPuzzleSolution, shuffleLetters, getTodayDateString, formatDisplayDate } from '../utils/generator';
import { checkGuess } from '../utils/validator';
import { getRankProgress, scoreWordForPuzzle, getEffectiveMaxScore, RANKS, type RankProgress } from '../utils/scoring';
import {
  bumpStreakForToday,
  bumpFullClearStreakForToday,
  loadHexHiveStats,
  saveHexHiveStats,
  saveDailyProgress,
  saveDailyHistoryEntry,
  saveQuickPlayProgress,
  clearQuickPlayProgress,
  type HexHiveStats,
} from '../utils/storage';
import {
  checkWordAchievements,
  checkProgressAchievements,
  checkPracticeRoundAchievements,
  type Achievement,
} from '../utils/achievements';

const ACCENT = '#D4A017'; // Hex Hive's own accent — warm honey gold, distinct from other games
const QUICK_PLAY_SECONDS = 60;

// Same hexagon vertex math as HexGrid's own tiles, at pip scale, so the
// results screen's rank ladder echoes the puzzle's own honeycomb.
function hexPipPoints(size: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i);
    pts.push(`${size + size * Math.cos(angle)},${size + size * Math.sin(angle)}`);
  }
  return pts.join(' ');
}

function formatTime(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface HexHivePlayScreenProps {
  puzzle: HexHivePuzzle;
  mode: 'daily' | 'practice';
  initialFoundWords?: string[];
  initialTimeLeft?: number; // practice-only: restore timer from a previous session
  // daily-only: the date this puzzle belongs to. Progress and history are
  // saved under it rather than the wall-clock date at save time, so a word
  // found after midnight on a board left open overnight still counts toward
  // the puzzle it was found in.
  dailyDateISO?: string;
  onGoHome: () => void;
  /** Main Menu on the results: leaves with no transition (useLeaveToMenu). */
  onResultsMainMenu: () => void;
  onPlayAgain?: () => void; // practice-only
}

export default function HexHivePlayScreen({ puzzle, mode, initialFoundWords, initialTimeLeft, dailyDateISO, onGoHome, onResultsMainMenu, onPlayAgain }: HexHivePlayScreenProps) {
  const { background } = useTheme();
  const solution = useMemo(() => getPuzzleSolution(puzzle), [puzzle]);
  // The rank ladder (and the win condition) is computed against this
  // rescaled target, not solution.maxScore directly — see getEffectiveMaxScore.
  const targetScore = useMemo(() => getEffectiveMaxScore(solution.maxScore), [solution]);

  const [foundWords, setFoundWords] = useState<string[]>(initialFoundWords ?? []);
  const foundSet = useMemo(() => new Set(foundWords), [foundWords]);
  const [outerLetters, setOuterLetters] = useState<string[]>(() =>
    shuffleLetters(puzzle.letters.filter((l) => l !== puzzle.center))
  );
  const [currentGuess, setCurrentGuess] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [achievementQueue, setAchievementQueue] = useState<Achievement[]>([]);
  const statsRef = useRef<HexHiveStats | null>(null);

  // Quick Play only: 60-second countdown, no timer at all for Daily.
  const [timeLeft, setTimeLeft] = useState(initialTimeLeft ?? QUICK_PLAY_SECONDS);
  const [gameOver, setGameOver] = useState(false);
  const [resultsVisible, setResultsVisible] = useState(false);
  const [finalStats, setFinalStats] = useState<HexHiveStats | null>(null);

  // Daily only: one-time "Solved!" celebration the moment the player's score
  // crosses the win threshold (see scoring.ts) — reaching it truly ends the
  // round for today, so this can only fire once per day.
  const [showWinCelebration, setShowWinCelebration] = useState(false);
  // Set once the results are closed onto the finished board (View Puzzle or
  // the X); from then on the Results pill brings them back.
  const [resultsClosed, setResultsClosed] = useState(false);

  // Daily only: true once the player has won today, either just now or from
  // a previous session earlier today (derived from persisted foundWords).
  // While true, no further guesses are accepted — matching Wordle's
  // solve-it-once-and-you're-done daily lock, rather than letting players
  // keep grinding past the win.
  const [dailyWon, setDailyWon] = useState<boolean>(() => {
    if (mode !== 'daily' || !initialFoundWords || initialFoundWords.length === 0) return false;
    const sol = getPuzzleSolution(puzzle);
    const initialScore = initialFoundWords.reduce(
      (sum, w) => sum + scoreWordForPuzzle(w, sol.pangrams.includes(w)),
      0
    );
    return getRankProgress(initialScore, getEffectiveMaxScore(sol.maxScore)).isMaxRank;
  });

  useEffect(() => {
    loadHexHiveStats().then((s) => {
      statsRef.current = s;
    });
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    };
  }, []);

  // Daily only: the Hex Hive board takes the score while the player is still
  // going. Throttled to once every 10 seconds, sent right away on Master, and
  // once more when the screen closes.
  const [hexSubmitter] = useState(() =>
    mode === 'daily' ? createHexHiveSubmitter(dailyDateISO ?? getTodayDateString()) : null
  );
  useEffect(() => {
    return () => hexSubmitter?.flush();
  }, [hexSubmitter]);

  // Autosave Quick Play progress whenever words are found so the attempt
  // survives app backgrounding. timeLeft is best-effort (saved on word-found,
  // not every second — close enough for a resume).
  useEffect(() => {
    if (mode !== 'practice' || gameOver) return;
    saveQuickPlayProgress({
      puzzleCenter: puzzle.center,
      puzzleLetters: puzzle.letters,
      foundWords,
      timeLeft,
    });
  }, [mode, gameOver, puzzle, foundWords, timeLeft]);

  const score = useMemo(
    () => foundWords.reduce((sum, w) => sum + scoreWordForPuzzle(w, solution.pangrams.includes(w)), 0),
    [foundWords, solution]
  );
  const rank = getRankProgress(score, targetScore);

  const queueAchievements = (newOnes: Achievement[]) => {
    if (newOnes.length > 0) setAchievementQueue((q) => [...q, ...newOnes]);
  };

  const handleTimeUp = async () => {
    setGameOver(true);
    setResultsVisible(true);
    // Clear saved progress — the game is over.
    await clearQuickPlayProgress();
    let stats = statsRef.current ?? (await loadHexHiveStats());
    stats = { ...stats, practicePuzzlesPlayed: stats.practicePuzzlesPlayed + 1 };
    statsRef.current = stats;
    setFinalStats(stats);
    await saveHexHiveStats(stats);

    const roundAch = await checkPracticeRoundAchievements(stats);
    queueAchievements(roundAch);
  };

  useEffect(() => {
    if (mode !== 'practice') return;
    const interval = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(interval);
          handleTimeUp();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const flashFeedback = (fb: Feedback) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback(fb);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 1200);
  };

  const handleSubmit = async () => {
    if (gameOver) return;
    if (mode === 'daily' && dailyWon) return;
    const result = checkGuess(currentGuess, puzzle, foundSet);

    if (result.status !== 'valid') {
      // Deliberately silent. Probing words that aren't in the list is normal
      // play here — the median puzzle has ~105 findable words and players try
      // far more than that. Buzzing every miss would punish the core loop.
      // (HapticManager.hexHive.invalidWord/duplicateWord are intentional no-ops.)
      flashFeedback(
        result.status === 'already_found'
          ? 'already_found'
          : result.status === 'too_short'
          ? 'too_short'
          : result.status === 'missing_center'
          ? 'missing_center'
          : result.status === 'invalid_letters'
          ? 'invalid_letters'
          : result.status === 'not_a_word'
          ? 'invalid'
          : null
      );
      // Only a true dictionary miss is worth reporting. 'too_short',
      // 'invalid_letters' and 'missing_center' are the player breaking Hex
      // Hive's own rules, not the word list being wrong, and 'already_found'
      // means the word IS in the list.
      if (result.status === 'not_a_word') {
        recordRejectedWord('hexhive', currentGuess);
      }
      setCurrentGuess('');
      return;
    }

    const word = currentGuess.trim().toLowerCase();
    const newFound = [...foundWords, word];
    setFoundWords(newFound);
    setCurrentGuess('');
    flashFeedback(result.isPangram ? 'pangram' : 'valid');
    // A pangram is rare and the best moment in the game — the one success()
    // Hex Hive gets. Everything else is a light tick.
    if (result.isPangram) {
      HapticManager.hexHive.pangram();
    } else {
      HapticManager.hexHive.wordFound();
    }

    // Compute the up-to-date score/rank including this word — `score`/`rank`
    // from render still reflect the pre-submit state since setFoundWords
    // hasn't re-rendered yet.
    const newScore = score + scoreWordForPuzzle(word, result.isPangram);
    const newRank = getRankProgress(newScore, targetScore);
    // Climbing a rank is real progress — mark it, but only when it changes.
    // Delayed so it reads as a separate beat from the word pulse just fired.
    if (newRank.index > rank.index) {
      setTimeout(() => HapticManager.hexHive.rankUp(), 220);
    }
    // Since input is blocked the instant dailyWon flips true, reaching this
    // line with mode === 'daily' means the player hasn't won yet — so a
    // crossing here is always the first (and only) time it happens today.
    // Winning = reaching Master, the top of the (rescaled) rank ladder.
    const justWon = mode === 'daily' && newRank.isMaxRank;

    if (mode === 'daily') {
      await saveDailyProgress({ dateISO: dailyDateISO ?? getTodayDateString(), foundWords: newFound });
      // wordsAtMaster is the found count at the moment Master is reached;
      // the board only reads it when reachedMaster is true.
      hexSubmitter?.update({
        reachedMaster: justWon,
        wordsAtMaster: newFound.length,
        score: newScore,
        masterTarget: targetScore,
      });
    }

    // Update stats — daily and Quick Play each get their own lifetime
    // counters, plus a combined lifetime total used for the volume ladder.
    let stats = statsRef.current ?? (await loadHexHiveStats());
    stats = { ...stats };

    if (mode === 'daily') {
      stats = bumpStreakForToday(stats);
      stats.dailyWordsFound += 1;
      if (result.isPangram) stats.dailyPangramsFound += 1;
    } else {
      stats.practiceWordsFound += 1;
      if (result.isPangram) stats.practicePangramsFound += 1;
    }

    stats.totalWordsFound += 1;
    if (result.isPangram) stats.totalPangramsFound += 1;
    if (word.length > stats.longestWordFound.length) stats.longestWordFound = word;

    if (mode === 'daily') {
      stats.bestDailyScore = Math.max(stats.bestDailyScore, newScore);
      stats.bestDailyRankIndex = Math.max(stats.bestDailyRankIndex, newRank.index);
      stats.bestDailyWordCount = Math.max(stats.bestDailyWordCount, newFound.length);
      if (justWon) {
        stats = bumpFullClearStreakForToday(stats);
        stats.fullClears += 1;
      }
    } else {
      stats.practiceBestScore = Math.max(stats.practiceBestScore, newScore);
      stats.practiceBestWordCount = Math.max(stats.practiceBestWordCount, newFound.length);
    }
    statsRef.current = stats;
    await saveHexHiveStats(stats);

    if (mode === 'daily') {
      await saveDailyHistoryEntry({
        dateISO: dailyDateISO ?? getTodayDateString(),
        score: newScore,
        maxScore: targetScore,
        wordsFound: newFound.length,
        totalWords: solution.words.length,
        rankIndex: newRank.index,
        rankName: newRank.name,
        fullyCleared: justWon,
      });

      if (justWon) {
        setDailyWon(true);
        setShowWinCelebration(true);
        maybeRequestReview(stats.currentStreak ?? 0);
        maybeFlagReminderOptIn(stats.currentStreak ?? 0);
      }
      syncDailyReminder();
    }

    const wordAch = await checkWordAchievements({ word, isPangram: result.isPangram }, stats);
    const progressAch = await checkProgressAchievements(stats, newRank.index, newRank.name, justWon);
    queueAchievements([...wordAch, ...progressAch]);
  };

  const handleLetterPress = (letter: string) => {
    if (gameOver) return;
    setCurrentGuess((g) => {
      if (g.length >= 20) return g; // buffer full — no letter, no tick
      HapticManager.hexHive.hexTap();
      return g + letter;
    });
  };
  const handleDelete = () =>
    setCurrentGuess((g) => {
      if (g.length === 0) return g; // nothing to delete — no tick
      HapticManager.hexHive.hexTap();
      return g.slice(0, -1);
    });
  // ── Quick Play hints ──────────────────────────────────────────────────────
  // Practice only. The Daily is the same hive for everybody, so a hint there
  // would quietly change what a rank means; Quick Play has no streak and no
  // shared result, which turns a hint from a difficulty valve into a way to
  // learn what this puzzle type even wants from you.
  //
  // What it reveals is deliberately the cheapest useful help: the opening two
  // letters and the length of a word you haven't found. That tells you where to
  // look without handing over the answer, and it's the same shape of help a
  // Spelling Bee two-letter list gives.
  const MAX_HINTS = 3;
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintText, setHintText] = useState<string | null>(null);

  // Quick Play's Play Again swaps the puzzle prop rather than remounting the
  // screen, so without this the next round would start with the previous
  // round's hints already spent and its hint text still on screen.
  useEffect(() => {
    setHintsUsed(0);
    setHintText(null);
  }, [puzzle]);

  const handleHint = () => {
    if (mode !== 'practice' || hintsUsed >= MAX_HINTS) return;
    // `solution` is already memoized above — getPuzzleSolution is cached, but
    // shadowing the memo with a second call is how the two drift apart later.
    const unfound = solution.words.filter((w) => !foundSet.has(w));
    if (unfound.length === 0) {
      setHintText('Nothing left to find — you have them all.');
      return;
    }
    // Shortest first, so the hint points at something actually reachable
    // rather than the obscure nine-letter word nobody was going to get.
    const shortest = unfound.reduce((a, b) => (b.length < a.length ? b : a), unfound[0]);
    const opening = shortest.slice(0, 2).toUpperCase();
    setHintText(`Try a ${shortest.length}-letter word starting with ${opening}`);
    setHintsUsed((h) => h + 1);
    HapticManager.hexHive.hexTap();
  };

  const handleShuffle = () => {
    HapticManager.hexHive.hexTap();
    setOuterLetters((prev) => shuffleLetters(prev));
  };

  // Rank ladder as a pip bar — same "climb visualized as blocks" idea as
  // the other games' shares, using the hive's own rank tiers instead of an
  // arbitrary score threshold.
  const buildRankBar = (rankIndex: number) => {
    const filled = rankIndex + 1;
    return '🔶'.repeat(filled) + '⬜'.repeat(Math.max(0, RANKS.length - filled));
  };

  const handleShareResult = async () => {
    const pangramCount = foundWords.filter((w) => solution.pangrams.includes(w)).length;
    const lines = [
      'HEX HIVE',
      buildRankBar(rank.index),
      `Rank: ${rank.name}`,
      `${score} pts · ${foundWords.length} word${foundWords.length === 1 ? '' : 's'}${pangramCount > 0 ? ` · ${pangramCount} pangram${pangramCount === 1 ? '' : 's'}` : ''}`,
      '',
      'wordfury.app',
    ];
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {}
  };

  const handleShareWin = async () => {
    // Spoiler-safe: same reasoning as every other Daily share — the day's
    // hive is shared by everyone, so the actual found words stay out of
    // it. Rank/score/pangram COUNT don't give away which words they were.
    const pangramCount = foundWords.filter((w) => solution.pangrams.includes(w)).length;
    const streak = statsRef.current?.currentStreak ?? 0;
    const lines = [
      `HEX HIVE DAILY — ${formatDisplayDate()}`,
      buildRankBar(rank.index),
      `Rank: ${rank.name} — Solved`,
      `${score} pts · ${foundWords.length} word${foundWords.length === 1 ? '' : 's'}${pangramCount > 0 ? ` · ${pangramCount} pangram${pangramCount === 1 ? '' : 's'}` : ''}`,
    ];
    if (streak > 1) lines.push(`${streak} day streak`);
    lines.push('', 'wordfury.app');
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {}
  };

  const sortedFound = useMemo(() => [...foundWords].sort(), [foundWords]);

  const timerColor = timeLeft > 20 ? background.textColor : timeLeft > 10 ? '#f59e0b' : '#e94560';

  const BG = background.backgroundColor;
  const TEXT = background.textColor;
  const SUBTEXT = background.secondaryText;
  const CARD = background.cardColor;
  const BORDER = background.borderColor;

  const pangramsFound = foundWords.filter((w) => solution.pangrams.includes(w)).length;
  const longestWord = foundWords.reduce((longest, w) => (w.length > longest.length ? w : longest), '');

  // Six hexes, echoing the puzzle's own honeycomb, filled toward the next
  // rank rather than the whole 10-rank ladder -- "how close to levelling up"
  // reads better than "how far along a ladder only the game code sees."
  const renderRankLadder = (rp: RankProgress, currentScore: number) => {
    const HEX = 10;
    const filled = rp.isMaxRank || rp.nextThreshold == null
      ? 6
      : Math.max(
          0,
          Math.min(6, Math.round(((currentScore - rp.currentThreshold) / (rp.nextThreshold - rp.currentThreshold)) * 6))
        );
    return (
      <Card padding={16} style={styles.rankCard}>
        <View style={styles.rankPipRow}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Svg key={i} width={HEX * 2} height={HEX * 2}>
              <Polygon
                points={hexPipPoints(HEX)}
                fill={i < filled ? ACCENT : 'transparent'}
                stroke={ACCENT}
                strokeWidth={1.5}
              />
            </Svg>
          ))}
        </View>
        <Text style={[styles.rankNote, { color: SUBTEXT }]}>
          {rp.isMaxRank || rp.nextName == null
            ? 'Top rank reached'
            : `${Math.max(0, (rp.nextThreshold ?? currentScore) - currentScore)} pts to ${rp.nextName}`}
        </Text>
      </Card>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: BG }]}>
      <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />

      <AchievementPopup
        achievements={achievementQueue}
        onDismiss={() => setAchievementQueue([])}
        backgroundColor={CARD}
        textColor={TEXT}
      />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onGoHome}>
          <Text style={[styles.backText, { color: SUBTEXT }]}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.titleWrap} pointerEvents="box-none">
          {mode === 'practice' && !gameOver ? (
            <Text style={[styles.title, { color: timerColor }]}>{formatTime(timeLeft)}</Text>
          ) : (
            <Text style={[styles.title, { color: TEXT }]}>{mode === 'daily' ? 'Daily Hex Hive' : 'Hex Hive'}</Text>
          )}
        </View>
      </View>

      <View style={styles.rankBarWrap}>
        <RankProgressBar
          rankIndex={rank.index}
          score={score}
          accentColor={ACCENT}
          textColor={TEXT}
          borderColor={BORDER}
        />
      </View>

      {mode === 'daily' && dailyWon ? (
        <View style={[styles.boardCard, styles.solvedCard, { borderColor: BORDER, backgroundColor: CARD }]}>
          <Text style={[styles.title2, { color: TEXT, marginTop: 0 }]}>Solved!</Text>
          <Text style={[styles.subtitle, { color: SUBTEXT }]}>
            You reached {rank.name} rank today. Come back tomorrow for a new hive.
          </Text>
        </View>
      ) : (
        <View style={styles.boardCard}>
          <HexGrid
            outerLetters={outerLetters}
            center={puzzle.center}
            currentGuess={currentGuess}
            feedback={feedback}
            onLetterPress={handleLetterPress}
            onDelete={handleDelete}
            onShuffle={handleShuffle}
            onSubmit={handleSubmit}
            accentColor={ACCENT}
            textColor={TEXT}
            secondaryTextColor={SUBTEXT}
            tileColor={ACCENT + '17'}
            cardColor={CARD}
            borderColor={BORDER}
          />
        </View>
      )}

      {/* Practice-only hint control. Absent entirely in the Daily rather than
          shown disabled — a greyed-out button invites people to wonder what
          they're missing. */}
      {mode === 'practice' && !dailyWon && (
        <View style={styles.hintRow}>
          <Pressable
            onPress={handleHint}
            disabled={hintsUsed >= MAX_HINTS}
            style={({ pressed }) => [
              styles.hintButton,
              { borderColor: BORDER, backgroundColor: CARD, opacity: hintsUsed >= MAX_HINTS ? 0.45 : pressed ? 0.8 : 1 },
            ]}
          >
            <Lightbulb size={14} color={ACCENT} />
            <Text style={[styles.hintButtonText, { color: TEXT }]}>
              Hint {MAX_HINTS - hintsUsed > 0 ? `(${MAX_HINTS - hintsUsed})` : ''}
            </Text>
          </Pressable>
          {hintText ? (
            <Text style={[styles.hintText, { color: SUBTEXT }]} numberOfLines={2}>
              {hintText}
            </Text>
          ) : null}
        </View>
      )}

      <ScrollView
        style={styles.wordListWrap}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => Keyboard.dismiss()}
      >
        <WordList
          foundWords={sortedFound}
          pangrams={new Set(solution.pangrams)}
          textColor={TEXT}
          secondaryTextColor={SUBTEXT}
          accentColor={ACCENT}
          borderColor={BORDER}
        />
      </ScrollView>

      {mode === 'practice' && gameOver && (() => {
        const pills: PillTriple = [
          { label: 'Words', value: `${foundWords.length}` },
          { label: 'Pangrams', value: `${pangramsFound}` },
          { label: 'Longest', value: longestWord ? longestWord.toUpperCase() : '\u2014' },
        ];
        const lifetime: LifetimeSpec | undefined = finalStats
          ? {
              pills: [
                { label: 'Best Score', value: `${finalStats.practiceBestScore}` },
                { label: 'Rounds', value: `${finalStats.practicePuzzlesPlayed}` },
                { label: 'Best Words', value: `${finalStats.practiceBestWordCount}` },
              ],
            }
          : undefined;
        return (
          <ResultsScreen
            visible={resultsVisible}
            gameName="HEX HIVE"
            onClose={() => {
              setResultsVisible(false);
              setResultsClosed(true);
            }}
            title="Time's Up!"
            subtitle={`${foundWords.length} word${foundWords.length !== 1 ? 's' : ''} \u00b7 ${score} points`}
            badge={[rank.name]}
            hero={{ label: 'Score', value: `${score}` }}
            pills={pills}
            signature={renderRankLadder(rank, score)}
            lifetime={lifetime}
            onMainMenu={onResultsMainMenu}
            onPlayAgain={onPlayAgain}
            onViewPuzzle={() => {
              setResultsVisible(false);
              setResultsClosed(true);
            }}
            onShare={handleShareResult}
            shareLabel="Share Result"
          />
        );
      })()}

      {(() => {
        const pills: PillTriple = [
          { label: 'Words', value: `${foundWords.length}` },
          { label: 'Pangrams', value: `${pangramsFound}` },
          { label: 'Longest', value: longestWord ? longestWord.toUpperCase() : '\u2014' },
        ];
        const dailyStatsNow = statsRef.current;
        const lifetime: LifetimeSpec | undefined = dailyStatsNow
          ? {
              pills: [
                { label: 'Streak', value: `${dailyStatsNow.currentStreak}` },
                { label: 'Best Streak', value: `${dailyStatsNow.bestStreak}` },
                { label: 'Days Played', value: `${dailyStatsNow.daysPlayed}` },
              ],
            }
          : undefined;
        return (
          <ResultsScreen
            visible={mode === 'daily' && showWinCelebration}
            gameName="HEX HIVE"
            onClose={() => {
              setShowWinCelebration(false);
              setResultsClosed(true);
            }}
            title="Solved!"
            subtitle={`${foundWords.length} word${foundWords.length !== 1 ? 's' : ''} \u00b7 ${score} points`}
            badge={[rank.name]}
            hero={{ label: 'Score', value: `${score}` }}
            heroCorner={
              <DailyRankMark
                gameId="hexhive"
                dateISO={dailyDateISO}
                visible={mode === 'daily' && showWinCelebration}
              />
            }
            pills={pills}
            signature={renderRankLadder(rank, score)}
            lifetime={lifetime}
            onMainMenu={onResultsMainMenu}
            onViewPuzzle={() => {
              setShowWinCelebration(false);
              setResultsClosed(true);
            }}
            onShare={handleShareWin}
            shareLabel="Share Result"
          />
        );
      })()}

      <ResultsPill
        visible={resultsClosed && !resultsVisible && !showWinCelebration}
        onPress={() => (mode === 'practice' ? setResultsVisible(true) : setShowWinCelebration(true))}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    position: 'relative',
  },
  backButton: { padding: 8, marginLeft: -8, zIndex: 1 },
  backText: { fontSize: 16, fontWeight: '500' },
  titleWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  title: { fontSize: 18, fontWeight: 'bold' },
  rankBarWrap: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 },
  // Results screen -- six-hex rank ladder signature card
  rankCard: { marginTop: 16, alignItems: 'center' },
  rankPipRow: { flexDirection: 'row', gap: 6 },
  rankNote: { fontSize: 13, fontWeight: '700', marginTop: 10 },
  boardCard: {
    marginHorizontal: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  solvedCard: {
    borderWidth: 1.5,
    borderRadius: 18,
    paddingVertical: 28,
    alignItems: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  hintButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  hintButtonText: { fontSize: 12, fontWeight: '800' },
  hintText: { fontSize: 11.5, flex: 1, fontWeight: '600' },
  wordListWrap: { flex: 1, marginTop: 14 },

  // Result overlay — mirrors Wordle's full-page WordleResultOverlay layout/colors.
  // Rendered inside a native Modal, so this just needs to fill it.
  title2: { textAlign: 'center', fontSize: 22, fontWeight: '900', marginBottom: 4, marginTop: 12 },
  subtitle: { textAlign: 'center', fontSize: 14, fontWeight: '600', marginBottom: 12 },
});
