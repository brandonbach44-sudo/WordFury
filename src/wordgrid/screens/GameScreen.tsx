// src/wordgrid/screens/GameScreen.tsx
import { router } from 'expo-router';
import { AchievementIcon } from '../../shared/AchievementIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Dimensions,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../../shared/ThemeContext';
import { ResultsScreen, Card, WordTiles, type PillTriple, type LifetimeSpec } from '../../shared/ResultsScreen';
import { ResultsPill } from '../../shared/ResultsPill';
import { COLORS } from '../../shared/theme';
import { maybeRequestReview } from '../../shared/reviewPrompt';
import { syncDailyReminder, maybeFlagReminderOptIn } from '../../shared/dailyReminders';
import { submitDaily } from '../../shared/leaderboards/submit';
import { DailyRankMark } from '../../shared/leaderboards/ui';
import { TodayLeaderboardCard } from '../../shared/leaderboards/TodayLeaderboardCard';
import { AchievementPopup } from '../../shared/AchievementPopup';
import { FallingLetters } from '../../shared/FallingLetters';
import GridWithGesture, { type GridWithGestureHandle } from '../components/GridWithGesture';
import { FeedbackOverlay } from './FeedbackOverlay';
import { DailyChallengeCard } from '../components/DailyChallengeCard';
import DailyCalendar, { type CalendarHistory } from '../../shared/DailyCalendar';
import { HapticManager } from '../../shared/HapticManager';
import { recordRejectedWord } from '../../shared/wordReports';
import { secondsLeft } from '../../shared/dailyClock';
import { generateGrid } from '../utils/gridGenerator';
import {
  buildWordGridDailyShareText,
  clearWordGridDailyProgress,
  generateDailyGrid,
  getTodayDateString,
  loadDailyWordGridStats,
  loadWordGridDailyProgress,
  saveDailyWordGridResult,
  loadWordGridDailyHistory,
  saveWordGridDailyHistoryEntry,
  saveWordGridDailyProgress,
  loadWordGridQuickPlayProgress,
  saveWordGridQuickPlayProgress,
  clearWordGridQuickPlayProgress,
  buildWordGridDailyResultsView,
  loadWordGridDailyResultWords,
  saveWordGridDailyResultWords,
  type DailyWordGridStats,
  type WordGridDailyResultsView,
  type WordGridDailyProgress,
  type WordGridFoundWord,
  useCountdownToMidnight,
  WORDGRID_DAILY_SECONDS,
} from '../utils/dailyChallenge';
import { validatePath, type Position } from '../utils/pathFinder';
import { basePoints, GRID_BUSTER_BONUS, scoreRoundWord } from '../utils/scoring';
import { formatMultiplier, NO_STREAK, STREAK_WINDOW_MS, type HotStreak } from '../utils/hotStreak';
import { longestWordLength } from '../utils/gridSolver';
import {
  loadWordGridStats,
  updateStatsAfterGame,
  recordQuickPlayScore,
  type WordGridStats,
} from '../utils/storage';
import {
  checkAchievements,
  getUnlockedAchievements,
  recheckScoreAchievements,
  ACHIEVEMENTS,
  type Achievement,
} from '../utils/achievements';

const { width } = Dimensions.get('window');

// savedDaily: today's finished Daily rebuilt from saved data (View Puzzle
// after the menu's View Results), read-only and apart from the live game.
type Screen = 'menu' | 'game' | 'results' | 'savedDaily';
type GameMode = 'quick' | 'daily';
type MenuTab = 'play' | 'stats';

const ROUND_DURATION = WORDGRID_DAILY_SECONDS;

// The point table on How to Play. Words stop at 8 letters in play.
const POINTS_TABLE: [number, number][] = [3, 4, 5, 6, 7, 8].map((n) => [n, basePoints(n)]);

type Feedback = { points: number; success: boolean; alreadyFound?: boolean; bonus?: string; key: number };

// ─── Stats Card (matches WordBuilder) ────────────────────────────────────────

const StatsCard = ({
  label,
  value,
  wide = false,
  textColor,
  secondaryText,
  cardColor,
  borderColor,
}: {
  label: string;
  value: string;
  wide?: boolean;
  textColor: string;
  secondaryText: string;
  cardColor: string;
  borderColor: string;
}) => (
  <View style={[
    styles.statsCard,
    wide && styles.statsCardWide,
    { backgroundColor: cardColor, borderColor },
  ]}>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.statsValue, { color: textColor }]}>{value}</Text>
    <Text style={[styles.statsLabel, { color: secondaryText }]}>{label}</Text>
  </View>
);

// ─── Main Component ───────────────────────────────────────────────────────────

export default function GameScreen() {
  const { background } = useTheme();
  const bg = background;
  const dailyCountdown = useCountdownToMidnight();
  // Manual insets (not SafeAreaView) for the results screen specifically —
  // SafeAreaView was found to report a 0 top inset inside the results
  // <Modal>, which jammed the header under the notch and clipped the brand
  // title. The plain "game" screen below isn't in a Modal, so its
  // SafeAreaView is unaffected and left as-is.

  // ── Screen / tab state ────────────────────────────────────────────────────
  const [screen, setScreen] = useState<Screen>('menu');
  const [menuTab, setMenuTab] = useState<MenuTab>('play');

  // Tab swipe animation (2 tabs: play, stats)
  const TABS: MenuTab[] = ['play', 'stats'];
  const tabAnim = useRef(new Animated.Value(0)).current;
  // Measured directly instead of trusting flex propagation through the
  // Animated.View row below. This is belt-and-suspenders after flex:1 alone
  // did not reliably give the row (and its ScrollView pages) the full
  // height, which was letting content sit un-scrollable-into below a fixed line.
  const [tabAreaHeight, setTabAreaHeight] = useState(0);
  const currentTabIdxRef = useRef(0);
  const dragBase = useRef(0);

  useEffect(() => {
    currentTabIdxRef.current = TABS.indexOf(menuTab);
  }, [menuTab]);

  const switchToTab = useCallback((tab: MenuTab) => {
    const newIdx = TABS.indexOf(tab);
    setMenuTab(tab);
    Animated.spring(tabAnim, {
      toValue: newIdx,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  }, []);

  const menuPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderGrant: () => {
        tabAnim.stopAnimation();
        dragBase.current = currentTabIdxRef.current;
      },
      onPanResponderMove: (_, gs) => {
        const raw = dragBase.current - gs.dx / width;
        tabAnim.setValue(Math.max(0, Math.min(TABS.length - 1, raw)));
      },
      onPanResponderRelease: (_, gs) => {
        const base = dragBase.current;
        // Linear navigation. The tab strip is a single left-to-right track and
        // its left end is the way out of the game, so a right-swipe while
        // already on the first tab pops back instead of dead-ending. This is
        // what the root Stack's full-screen back gesture used to do from
        // anywhere on screen -- which is exactly why it had to go: it swallowed
        // these horizontal pans, so tabs became unreachable by swipe and a
        // right-swipe deep in Stats jumped straight out of the game.
        if (gs.dx > 25 || gs.vx > 0.3) {
          if (base <= 0) {
            Animated.spring(tabAnim, {
              toValue: 0,
              useNativeDriver: true,
              tension: 70,
              friction: 12,
            }).start();
            router.back();
            return;
          }
        }
        let newIdx = Math.round(base);
        if (gs.dx < -25 || gs.vx < -0.3) newIdx = Math.min(Math.floor(base) + 1, TABS.length - 1);
        else if (gs.dx > 25 || gs.vx > 0.3) newIdx = Math.max(Math.ceil(base) - 1, 0);
        currentTabIdxRef.current = newIdx;
        setMenuTab(TABS[newIdx]);
        Animated.spring(tabAnim, {
          toValue: newIdx,
          useNativeDriver: true,
          tension: 70,
          friction: 12,
        }).start();
      },
    })
  ).current;

  // ── Stats & achievements ──────────────────────────────────────────────────
  const [stats, setStats] = useState<WordGridStats | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyWordGridStats | null>(null);
  const [dailyHistory, setDailyHistory] = useState<CalendarHistory>({});
  const [unlockedAchievements, setUnlockedAchievements] = useState<
    (Achievement & { unlockedAt: string })[]
  >([]);
  const [pendingAchievements, setPendingAchievements] = useState<Achievement[]>([]);

  useEffect(() => {
    // The single-game score thresholds were lowered in 1.0.1, so grant any
    // the existing high score already earns before loading the unlocked list.
    // This only ever returns something once per achievement, and several at
    // once collapse into one card in AchievementPopup.
    loadWordGridStats()
      .then(async (loaded) => {
        setStats(loaded);
        const newly = await recheckScoreAchievements(loaded.highScore);
        if (newly.length > 0) setPendingAchievements((prev) => [...prev, ...newly]);
      })
      .catch(() => {})
      .finally(() => {
        getUnlockedAchievements().then(setUnlockedAchievements);
      });
    loadDailyWordGridStats().then(setDailyStats);
    loadWordGridDailyHistory()
      .then((h) => setDailyHistory(h as CalendarHistory))
      .catch(() => {});
  }, []);

  // ── Game mode & daily ─────────────────────────────────────────────────────
  const [gameMode, setGameMode] = useState<GameMode>('quick');
  const [dailyShareText, setDailyShareText] = useState('');
  // Quick Play's results screen shows this run's rank among today's runs
  // instead of a lifetime figure it would otherwise repeat.
  const [quickPlayRank, setQuickPlayRank] = useState<number | null>(null);

  const dailyPlayedToday = dailyStats?.lastPlayedDate === getTodayDateString();
  // Set while the results screen shows today's finished Daily reopened from
  // the menu (View Results). The results then come from what was saved when
  // the Daily finished, not from the in-memory round, which after a Quick
  // Play or an app restart is a different game.
  const [dailyResultsView, setDailyResultsView] = useState<WordGridDailyResultsView | null>(null);

  // ── Game state ────────────────────────────────────────────────────────────
  const [grid, setGrid] = useState<string[][]>(() => generateGrid(4));
  const [score, setScore] = useState(0);
  const [foundWords, setFoundWords] = useState<WordGridFoundWord[]>([]);
  // Length of the longest word hidden in this grid, for Grid Buster only.
  // Worked out whenever the grid changes (new round, Daily, or a restored
  // round); never shown to the player.
  const gridLongest = useMemo(() => longestWordLength(grid), [grid]);
  // Hot Streak. The ref drives scoring (it must be current between renders);
  // streakSteps is what the header shows, and drops back to x1.0 once the
  // 4-second window passes with no 4+ letter word.
  const hotStreakRef = useRef<HotStreak>(NO_STREAK);
  const [streakSteps, setStreakSteps] = useState(0);
  const streakFadeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetHotStreak = useCallback(() => {
    hotStreakRef.current = NO_STREAK;
    if (streakFadeRef.current) clearTimeout(streakFadeRef.current);
    streakFadeRef.current = null;
    setStreakSteps(0);
  }, []);
  // A new grid is a new round (Quick Play, Daily, Play Again, or restored).
  useEffect(() => {
    resetHotStreak();
  }, [grid, resetHotStreak]);
  useEffect(() => () => {
    if (streakFadeRef.current) clearTimeout(streakFadeRef.current);
  }, []);
  const [foundWordSet, setFoundWordSet] = useState<Set<string>>(new Set());
  const [timeLeft, setTimeLeft] = useState(ROUND_DURATION);
  const [gameOver, setGameOver] = useState(false);
  // The results were closed onto the finished board (View Puzzle or the X);
  // the Results pill on the board brings them back. Cleared when a round ends.
  const [resultsClosed, setResultsClosed] = useState(false);
  // Today's Daily grid for the savedDaily screen (seeded by the date).
  const savedDailyGrid = useMemo(() => (screen === 'savedDaily' ? generateDailyGrid() : []), [screen]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const feedbackKeyRef = useRef(0);
  const gridRef = useRef<GridWithGestureHandle>(null);
  const [selectionPath, setSelectionPath] = useState<Position[]>([]);
  const stripShakeAnim = useRef(new Animated.Value(0)).current;
  const handleTapRejected = useCallback(() => {
    HapticManager.wordGrid.invalidWord();
    stripShakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(stripShakeAnim, { toValue: 1, duration: 45, useNativeDriver: true }),
      Animated.timing(stripShakeAnim, { toValue: -1, duration: 45, useNativeDriver: true }),
      Animated.timing(stripShakeAnim, { toValue: 1, duration: 45, useNativeDriver: true }),
      Animated.timing(stripShakeAnim, { toValue: 0, duration: 45, useNativeDriver: true }),
    ]).start();
  }, [stripShakeAnim]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Set true when an in-progress Daily attempt was restored on app launch —
  // tells startDailyGame to enter the already-loaded game instead of
  // wiping it with a fresh grid/score/foundWords.
  const resumedDailyRef = useRef(false);
  // Set true when an in-progress Quick Play attempt was restored on app launch.
  const resumedQuickPlayRef = useRef(false);
  // Epoch ms the current Daily round started, or null outside a Daily round.
  // The Daily clock runs off this, so it keeps going while the app is left;
  // Quick Play leaves it null and keeps its pausing countdown.
  const dailyStartedAtRef = useRef<number | null>(null);
  // True when an in-progress Daily save exists for today — shows "Continue" button.
  const [dailyInProgressToday, setDailyInProgressToday] = useState(false);

  // Resume an in-progress attempt (app closed/backgrounded mid-game). Daily and
  // Quick Play are decided in ONE effect, deliberately.
  //
  // These used to be two effects that both fired on mount, and the Quick Play
  // one guarded itself with `if (resumedDailyRef.current) return` — a ref that
  // the Daily effect only sets AFTER its own async storage read resolves. Which
  // read won was a race, so a restored Daily could end up wearing Quick Play's
  // grid (or vice versa): the player taps Daily, gets a round that isn't
  // today's puzzle, and its result lands in the wrong bucket.
  //
  // Gated on dailyStats having loaded, too — `dailyPlayedToday` is derived from
  // it and reads false while it is still null, which let a finished Daily
  // resume itself from stale progress.
  useEffect(() => {
    if (dailyStats === null) return;
    let cancelled = false;
    (async () => {
      const dailyProgress = dailyPlayedToday ? null : await loadWordGridDailyProgress();
      if (cancelled) return;

      if (dailyProgress) {
        const left = secondsLeft(dailyProgress.startedAt, ROUND_DURATION);
        dailyStartedAtRef.current = dailyProgress.startedAt;
        setGameMode('daily');
        setGrid(generateDailyGrid());
        setScore(dailyProgress.score);
        setFoundWords(dailyProgress.foundWords);
        setFoundWordSet(new Set(dailyProgress.foundWords.map((w) => w.word)));
        setTimeLeft(left);
        if (left <= 0) {
          // Time ran out while the player was away: end the round with the
          // words found before they left and save the Daily as usual.
          setGameOver(true);
          return;
        }
        setDailyInProgressToday(true);
        resumedDailyRef.current = true;
        return;
      }

      const quickProgress = await loadWordGridQuickPlayProgress();
      if (cancelled || !quickProgress) return;
      setGameMode('quick');
      setGrid(quickProgress.grid);
      setScore(quickProgress.score);
      setFoundWords(quickProgress.foundWords);
      setFoundWordSet(new Set(quickProgress.foundWords.map((w) => w.word)));
      setTimeLeft(quickProgress.timeLeft);
      resumedQuickPlayRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
     
  }, [dailyStats, dailyPlayedToday]);

  // Autosave Daily progress on every change so the attempt survives the app
  // being backgrounded, force-quit, or swiped away mid-game.
  useEffect(() => {
    if (gameMode !== 'daily' || gameOver || screen !== 'game') return;
    const startedAt = dailyStartedAtRef.current;
    if (startedAt === null) return;
    saveWordGridDailyProgress({
      dateISO: getTodayDateString(),
      foundWords,
      score,
      startedAt,
    });
  }, [gameMode, gameOver, screen, foundWords, score]);

  // Autosave Quick Play progress on every change.
  useEffect(() => {
    if (gameMode !== 'quick' || gameOver || screen !== 'game') return;
    saveWordGridQuickPlayProgress({ grid, foundWords, score, timeLeft });
  }, [gameMode, gameOver, screen, grid, foundWords, score, timeLeft]);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        // Daily: read the wall clock, so time spent outside the app counts.
        // Quick Play: count down one tick at a time, which pauses when left.
        const startedAt = dailyStartedAtRef.current;
        const next = startedAt !== null ? secondsLeft(startedAt, ROUND_DURATION) : prev - 1;
        if (next <= 0) {
          if (timerRef.current) clearInterval(timerRef.current);
          timerRef.current = null;
          setGameOver(true);
          HapticManager.wordGrid.roundOver();
          return 0;
        }
        // Single warning on crossing 10s left, not a repeating countdown buzz.
        if (prev > 10 && next <= 10) HapticManager.wordGrid.timeRunningOut();
        return next;
      });
    }, 1000);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Coming back to the app mid-Daily: resync the clock straight away, and end
  // the round if it ran out while the player was gone.
  useEffect(() => {
    if (screen !== 'game' || gameOver) return;
    const sub = AppState.addEventListener('change', (state) => {
      const startedAt = dailyStartedAtRef.current;
      if (state !== 'active' || startedAt === null) return;
      const left = secondsLeft(startedAt, ROUND_DURATION);
      setTimeLeft(left);
      if (left <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        setGameOver(true);
      }
    });
    return () => sub.remove();
  }, [screen, gameOver]);

  const handlePathComplete = useCallback(
    (path: Position[]) => {
      const { word, valid } = validatePath(grid, path);
      const key = ++feedbackKeyRef.current;

      if (valid && !foundWordSet.has(word)) {
        const isAllTile = path.length === 16;
        const { points, gridBuster, gridBusterBonus: bonus, streakSteps: steps, streak } = scoreRoundWord(word, {
          isAllTile,
          longestInGrid: gridLongest,
          gridBusterAwarded: foundWords.some((w) => w.gridBuster),
          streak: hotStreakRef.current,
          now: Date.now(),
        });
        if (streak !== hotStreakRef.current) {
          // A 4+ letter word: show its multiplier, and fade it after the window.
          hotStreakRef.current = streak;
          setStreakSteps(steps);
          if (streakFadeRef.current) clearTimeout(streakFadeRef.current);
          streakFadeRef.current = setTimeout(() => setStreakSteps(0), STREAK_WINDOW_MS);
        }

        setScore((prev) => prev + points + bonus);
        setFoundWords((prev) => [gridBuster ? { word, points, gridBuster } : { word, points }, ...prev]);
        setFoundWordSet((prev) => new Set([...prev, word]));
        setFeedbacks((prev) => [
          ...prev,
          { points, success: true, key, bonus: gridBuster ? `Grid Buster +${GRID_BUSTER_BONUS}` : undefined },
        ]);
        HapticManager.wordGrid.wordFound();
      } else {
        const alreadyFound = valid && foundWordSet.has(word);
        setFeedbacks((prev) => [...prev, { points: 0, success: false, alreadyFound, key }]);
        // Only when the path was a legal chain of adjacent tiles but the word
        // wasn't recognised. An already-found word is already in the list, and
        // rapid guessing is the intended play pattern here, so the plausibility
        // filter inside does the rest of the work.
        if (!valid && !alreadyFound) recordRejectedWord('wordgrid', word);
        // Soft selection tick rather than a warning: rapid guessing is the
        // intended play pattern under a 60-second clock, so a miss is not a
        // mistake worth punishing.
        HapticManager.wordGrid.invalidWord();
      }
    },
    [grid, gridLongest, foundWords, foundWordSet]
  );

  const removeFeedback = useCallback((key: number) => {
    setFeedbacks((prev) => prev.filter((f) => f.key !== key));
  }, []);

  // Save stats + check achievements when game ends, then go to results screen
  useEffect(() => {
    if (!gameOver) return;
    setResultsClosed(false);
    resetHotStreak();
    (async () => {
      const finalScore = score;
      const finalFoundWords = foundWords;

      const newStats = await updateStatsAfterGame({ score: finalScore, words: finalFoundWords });
      setStats(newStats);

      const newly = await checkAchievements({
        score: finalScore,
        words: finalFoundWords,
        gamesPlayed: newStats.gamesPlayed,
        totalWordsFound: newStats.totalWordsFound,
        totalScore: newStats.totalScore,
      });

      if (newly.length > 0) {
        setPendingAchievements((prev) => [...prev, ...newly]);
        getUnlockedAchievements().then(setUnlockedAchievements);
      }

      if (gameMode === 'daily') {
        // saveDailyWordGridResult keeps the first result of the day; only a
        // run that actually became today's result goes to the leaderboard.
        const alreadySaved =
          (await loadDailyWordGridStats()).lastPlayedDate === getTodayDateString();
        const newDailyStats = await saveDailyWordGridResult(finalScore, finalFoundWords.length);
        if (!alreadySaved) {
          submitDaily('wordgrid', { score: finalScore });
          // The found words, for View Results later today.
          await saveWordGridDailyResultWords({ dateISO: getTodayDateString(), foundWords: finalFoundWords });
        }
        setDailyStats(newDailyStats);
        // Record the day for the Daily History calendar. Word Grid is a score
        // race with no win/lose state, so every completed day is 'played'.
        const updatedHistory = await saveWordGridDailyHistoryEntry({
          dateISO: getTodayDateString(),
          result: 'played',
          detail: `${finalScore.toLocaleString()} pts · ${finalFoundWords.length} words`,
        });
        setDailyHistory(updatedHistory as CalendarHistory);
        resumedDailyRef.current = false;
        await clearWordGridDailyProgress();
        const text = buildWordGridDailyShareText({
          score: finalScore,
          wordsCount: finalFoundWords.length,
          streak: newDailyStats.streak,
        });
        setDailyShareText(text);
        // No win/lose state in Word Grid (score race, not solve/fail), so
        // the streak itself — built just by showing up — is the "good
        // moment" signal here instead of a win flag.
        maybeRequestReview(newDailyStats.streak);
        maybeFlagReminderOptIn(newDailyStats.streak);
        syncDailyReminder();
        setDailyResultsView(null);
        setScreen('results');
      } else {
        await clearWordGridQuickPlayProgress();
        setQuickPlayRank(await recordQuickPlayScore(finalScore));
        setDailyResultsView(null);
        setScreen('results');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);

  const startGame = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    dailyStartedAtRef.current = null;

    // Resuming an in-progress Quick Play attempt restored on launch.
    if (resumedQuickPlayRef.current) {
      resumedQuickPlayRef.current = false;
      setGameMode('quick');
      setGameOver(false);
      setFeedbacks([]);
      setScreen('game');
      setTimeout(startTimer, 100);
      return;
    }

    // Fresh game — wipe any stale quickplay save.
    clearWordGridQuickPlayProgress().catch(() => {});
    setGameMode('quick');
    setGrid(generateGrid(4));
    setScore(0);
    setFoundWords([]);
    setFoundWordSet(new Set());
    setTimeLeft(ROUND_DURATION);
    setGameOver(false);
    setFeedbacks([]);
    setScreen('game');
    setTimeout(startTimer, 100);
  }, [startTimer]);

  const startDailyGame = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);

    // Resuming an in-progress attempt restored on launch — grid/score/
    // foundWords are already populated, just enter the game. The clock kept
    // running while the player was away, so the round may already be over.
    if (resumedDailyRef.current && dailyStartedAtRef.current !== null) {
      resumedDailyRef.current = false;
      setGameMode('daily');
      const left = secondsLeft(dailyStartedAtRef.current, ROUND_DURATION);
      setTimeLeft(left);
      setFeedbacks([]);
      if (left <= 0) {
        setGameOver(true);
        return;
      }
      setGameOver(false);
      setScreen('game');
      setTimeout(startTimer, 100);
      return;
    }

    dailyStartedAtRef.current = Date.now();
    setGameMode('daily');
    setGrid(generateDailyGrid());
    setScore(0);
    setFoundWords([]);
    setFoundWordSet(new Set());
    setTimeLeft(ROUND_DURATION);
    setGameOver(false);
    setFeedbacks([]);
    setScreen('game');
    setTimeout(startTimer, 100);
  }, [startTimer]);

  const handlePlayAgain = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    // Play Again is always a fresh Quick Play round on a random grid, so the
    // mode has to be set explicitly. Leaving gameMode as 'daily' meant the
    // round finished into the Daily bookkeeping path and could overwrite a
    // real Daily result with this throwaway one.
    setGameMode('quick');
    resumedQuickPlayRef.current = false;
    dailyStartedAtRef.current = null;
    setGrid(generateGrid(4));
    setScore(0);
    setFoundWords([]);
    setFoundWordSet(new Set());
    setTimeLeft(ROUND_DURATION);
    setGameOver(false);
    setFeedbacks([]);
    setScreen('game');
    setTimeout(startTimer, 100);
  }, [startTimer]);

  const handleBackToMenu = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setGameOver(false);
    setScreen('menu');
    switchToTab('play');
  }, [switchToTab]);

  // View Results: today's finished Daily, from storage.
  const openDailyResults = useCallback(async () => {
    const [savedStats, savedWords] = await Promise.all([loadDailyWordGridStats(), loadWordGridDailyResultWords()]);
    const view = buildWordGridDailyResultsView(savedStats, savedWords, getTodayDateString());
    if (!view) return;
    setDailyStats(savedStats);
    setDailyResultsView(view);
    setScreen('results');
  }, []);

  // Closing the reopened Daily results only returns to the menu; the
  // in-memory round (a Quick Play in progress, say) is left exactly as it was.
  const closeDailyResults = useCallback(() => {
    setDailyResultsView(null);
    setScreen('menu');
    switchToTab('play');
  }, [switchToTab]);

  const handleShareResult = useCallback(async () => {
    try {
      let text: string;
      if (dailyResultsView) {
        text = buildWordGridDailyShareText({
          score: dailyResultsView.score,
          wordsCount: dailyResultsView.wordsCount,
          streak: dailyResultsView.streak,
        });
      } else if (gameMode === 'daily') {
        // Spoiler-safe: same reasoning as Furdle/Anagrams — the Daily grid
        // is shared by everyone that day, so revealing which words were
        // found would give away valid answers to friends who haven't
        // played yet. Score/word-count/streak only.
        text = buildWordGridDailyShareText({
          score,
          wordsCount: foundWords.length,
          streak: dailyStats?.streak ?? 0,
        });
      } else {
        // Quick Play grids are randomly generated per game, so there's no
        // shared puzzle to spoil — safe to flex the actual best word found.
        const bestLenForShare = foundWords.length > 0
          ? foundWords.reduce((max, w) => Math.max(max, w.word.length), 0)
          : 0;
        const topWordForShare = foundWords.length > 0
          ? foundWords.reduce((best, w) => (w.points > best.points ? w : best), foundWords[0])
          : null;
        const lines = [
          'WORD GRID',
          `Score: ${score} pts · ${foundWords.length} word${foundWords.length !== 1 ? 's' : ''}`,
        ];
        if (topWordForShare) {
          lines.push(`Best word: ${topWordForShare.word.toUpperCase()} (${topWordForShare.points} pts, ${bestLenForShare} letters)`);
        }
        lines.push('', 'wordfury.app');
        text = lines.join('\n');
      }
      await Share.share({ message: text });
    } catch (e) {
      console.warn('Share failed', e);
    }
  }, [foundWords, score, gameMode, dailyStats, dailyResultsView]);

  // Daily is a single continuous attempt. Leaving mid-game doesn't lock in
  // the result: score/foundWords and the round's start time are autosaved
  // above, and coming back today resumes it via the restore effect. The
  // Daily clock keeps running while the player is away, though, so a round
  // that ran out in the meantime ends on return with the words already found.

  // Quick Play progress is autosaved too, and its clock pauses while away.
  const handleGameplayBackPress = useCallback(() => {
    handleBackToMenu();
  }, [handleBackToMenu]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const timerColor =
    timeLeft > 30 ? bg.textColor : timeLeft > 10 ? '#f59e0b' : COLORS.danger;

  const { lockedAchievements } = useMemo(() => {
    const unlockedSet = new Set(unlockedAchievements.map((a) => a.id));
    const clamp = (v: number, t: number) => Math.min(v / t, 1);
    const gp = stats?.gamesPlayed ?? 0;
    const tw = stats?.totalWordsFound ?? 0;
    const ls = stats?.totalScore ?? 0;
    const progressMap: Record<string, number> = {
      games_10:          clamp(gp, 10),
      games_50:          clamp(gp, 50),
      games_100:         clamp(gp, 100),
      games_250:         clamp(gp, 250),
      games_500:         clamp(gp, 500),
      total_words_250:   clamp(tw, 250),
      total_words_1000:  clamp(tw, 1000),
      total_words_5000:  clamp(tw, 5000),
      lifetime_50000:    clamp(ls, 50000),
      lifetime_100000:   clamp(ls, 100000),
      lifetime_500000:   clamp(ls, 500000),
      lifetime_1000000:  clamp(ls, 1000000),
    };
    const lockedAchievements = ACHIEVEMENTS
      .filter((a) => !unlockedSet.has(a.id))
      .map((a) => ({ ...a, progress: progressMap[a.id] ?? 0 }));
    return { unlockedSet, lockedAchievements };
  }, [unlockedAchievements, stats]);

  // ─────────────────────────────────────────────────────────────────────────
  // RESULTS SCREEN — swipeable carousel like WordBuilder
  // ─────────────────────────────────────────────────────────────────────────
  if (screen === 'results') {
    // Today's Daily reopened from the menu, or the round that just ended.
    const shownScore = dailyResultsView ? dailyResultsView.score : score;
    const shownWords = dailyResultsView ? dailyResultsView.foundWords ?? [] : foundWords;
    const shownCount = dailyResultsView ? dailyResultsView.wordsCount : foundWords.length;
    // A Daily finished before its words were saved: score and count only.
    const wordsUnknown = !!dailyResultsView && dailyResultsView.foundWords === null;
    // The round that just ended closes onto its finished board (locked, since
    // gameOver stays set). Today's Daily reopened from the menu closes onto
    // that Daily rebuilt from saved data (savedDaily), never the live game.
    const viewPuzzle = () => {
      if (dailyResultsView) {
        setScreen('savedDaily');
        return;
      }
      setResultsClosed(true);
      setScreen('game');
    };
    const closeResults = viewPuzzle;
    const bestLen = shownWords.length > 0
      ? shownWords.reduce((max, w) => w.word.length > max ? w.word.length : max, 0)
      : 0;
    const topWordEntry = shownWords.length > 0
      ? shownWords.reduce((best, w) => (w.points > best.points ? w : best), shownWords[0])
      : null;
    const isDaily = !!dailyResultsView || gameMode === 'daily';
    const gridBusterWord = shownWords.find((w) => w.gridBuster) ?? null;
    const sortedWords = [...shownWords].sort((a, b) => b.points - a.points);

    const wordListContent = shownWords.length > 0 ? (
      <View>
        {sortedWords.map((item) => (
          <View key={item.word} style={styles.wordListRow}>
            <Text style={[styles.wordListWord, { color: bg.textColor }]}>{item.word}</Text>
            <Text style={[styles.wordListPoints, { color: bg.secondaryText }]}>
              {item.points.toLocaleString()} pts{item.gridBuster ? ` + ${GRID_BUSTER_BONUS} Grid Buster` : ''}
            </Text>
          </View>
        ))}
      </View>
    ) : null;

    const pills: PillTriple = isDaily
      ? [
          { label: 'Words', value: `${shownCount}` },
          { label: 'Best', value: wordsUnknown ? '-' : topWordEntry ? `${topWordEntry.points}` : '0' },
          { label: 'Longest', value: wordsUnknown ? '-' : bestLen > 0 ? `${bestLen}` : '0' },
        ]
      : [
          { label: 'Words', value: `${foundWords.length}` },
          { label: 'Best', value: topWordEntry ? `${topWordEntry.points}` : '0' },
          // Quick Play's third pill: this run's rank among today's runs,
          // not a lifetime figure the ghost row below would just repeat.
          { label: 'Rank', value: `#${quickPlayRank ?? 1}` },
        ];

    const signature = topWordEntry ? (
      <Card padding={16} style={styles.bestWordCard}>
        <Text style={[styles.bestWordLabel, { color: bg.secondaryText }]}>BEST WORD</Text>
        <WordTiles word={topWordEntry.word.toUpperCase()} solved />
        <Text style={[styles.bestWordPoints, { color: bg.textColor }]}>{topWordEntry.points.toLocaleString()} pts</Text>
        {gridBusterWord ? (
          <Text style={[styles.gridBusterLine, { color: bg.accentColor }]}>
            GRID BUSTER +{GRID_BUSTER_BONUS} ({gridBusterWord.word.toUpperCase()})
          </Text>
        ) : null}
      </Card>
    ) : undefined;

    // High score can't be recomputed from this round alone, so it stays.
    // Total words and best-in-a-game are already on the stats page; the
    // streak takes their place on Daily, where it carries weight right
    // after finishing, the same reasoning Furdle's trim uses.
    const lifetime: LifetimeSpec | undefined = stats
      ? {
          pills: isDaily
            ? [
                { label: 'Streak', value: `${dailyStats?.streak ?? 0}` },
                { label: 'High Score', value: stats.highScore.toLocaleString() },
                { label: 'Games', value: `${stats.gamesPlayed}` },
              ]
            : [
                { label: 'High Score', value: stats.highScore.toLocaleString() },
                { label: 'Games', value: `${stats.gamesPlayed}` },
                { label: 'Total Words', value: stats.totalWordsFound.toLocaleString() },
              ],
        }
      : undefined;

    const commonProps = {
      visible: true as const,
      gameName: 'WORD GRID',
      onClose: closeResults,
      title: "Time's Up!",
      subtitle: `${shownCount} word${shownCount !== 1 ? 's' : ''} \u00b7 ${shownScore} points`,
      badge: !isDaily ? ['Quick Play'] : undefined,
      hero: { label: 'Score', value: shownScore.toLocaleString() },
      pills,
      signature,
      toggle: wordListContent ? { label: 'Words Found', content: wordListContent } : undefined,
      lifetime,
      onMainMenu: dailyResultsView ? closeDailyResults : handleBackToMenu,
      onViewPuzzle: viewPuzzle,
      onShare: handleShareResult,
      shareLabel: 'Share Result',
    };

    return isDaily ? (
      <ResultsScreen
        {...commonProps}
        heroCorner={<DailyRankMark gameId="wordgrid" visible />}
        countdown={{ label: 'Next daily in', value: dailyCountdown }}
      />
    ) : (
      <ResultsScreen {...commonProps} onPlayAgain={handlePlayAgain} />
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SAVED DAILY: today's finished Daily, read-only. The grid is the day's
  // (generateDailyGrid is seeded by the date) and the words are the ones
  // saved when it finished. Back goes to the menu; the pill reopens results.
  // ─────────────────────────────────────────────────────────────────────────
  if (screen === 'savedDaily' && dailyResultsView) {
    const savedWords = dailyResultsView.foundWords;
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: bg.backgroundColor }]}>
        <StatusBar barStyle={bg.statusBar === 'dark' ? 'dark-content' : 'light-content'} />
        <View style={styles.gameHeader}>
          <TouchableOpacity onPress={closeDailyResults} activeOpacity={0.6} hitSlop={10}>
            <Text style={[styles.backText, { color: bg.secondaryText }]}>← Back</Text>
          </TouchableOpacity>
          <Text style={[styles.timerText, { color: bg.textColor }]}>Daily</Text>
          <Text style={[styles.scoreText, { color: background.accentColor }]}>{dailyResultsView.score} pts</Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={styles.gridWrapper}>
          <GridWithGesture grid={savedDailyGrid} onPathComplete={() => {}} disabled />
        </View>
        <View style={styles.foundWordsSection}>
          <Text style={[styles.foundWordsTitle, { color: bg.secondaryText }]}>
            Found: {dailyResultsView.wordsCount}
          </Text>
          {!!savedWords && (
            <View style={styles.foundWordsWrap}>
              {savedWords.slice(0, 24).map((item) => (
                <View key={item.word} style={[styles.foundWordBadge, { borderColor: background.accentColor }]}>
                  <Text style={[styles.foundWordText, { color: background.accentColor }]}>{item.word.toUpperCase()}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <ResultsPill visible onPress={() => setScreen('results')} />
      </SafeAreaView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GAME SCREEN — matches WordBuilder layout
  // ─────────────────────────────────────────────────────────────────────────
  if (screen === 'game') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: bg.backgroundColor }]}>
        <StatusBar barStyle={bg.statusBar === 'dark' ? 'dark-content' : 'light-content'} />

        <AchievementPopup
          achievements={pendingAchievements}
          onDismiss={() => setPendingAchievements([])}
          backgroundColor={bg.cardColor}
          textColor={bg.textColor}
        />

        {/* Tapping empty space clears an in-progress tap selection. Taps that
            land on the header, grid, or word strip are consumed by those and
            never reach this. */}
        <Pressable
          style={{ flex: 1 }}
          onPress={() => gridRef.current?.clearSelection()}
        >
          {/* Header: Back | Timer | Score */}
          <View style={styles.gameHeader}>
            <TouchableOpacity onPress={handleGameplayBackPress} activeOpacity={0.6} hitSlop={10}>
              <Text style={[styles.backText, { color: bg.secondaryText }]}>← Back</Text>
            </TouchableOpacity>
            <Text style={[styles.timerText, { color: timerColor }, timeLeft <= 10 && styles.timerWarning]}>
              {formatTime(timeLeft)}
            </Text>
            <View style={styles.scoreWrap}>
              {/* Always laid out so the score does not jump when it appears. */}
              <Text
                style={[styles.streakText, { color: background.accentColor, opacity: streakSteps > 0 ? 1 : 0 }]}
                accessibilityElementsHidden={streakSteps === 0}
                accessibilityLabel={`Hot Streak ${formatMultiplier(streakSteps)}`}
              >
                {formatMultiplier(streakSteps)}
              </Text>
              <Text style={[styles.scoreText, { color: background.accentColor }]}>{score} pts</Text>
            </View>
          </View>

          {/* Spacer pushes grid toward middle/bottom for thumb reach -- also
              where the word-in-progress strip lives (2a), present only while
              a word is being built. */}
          <View style={{ flex: 1 }}>
            {selectionPath.length > 0 && (
              <View style={styles.wordStripWrap}>
                <Animated.View
                  style={{
                    transform: [
                      {
                        translateX: stripShakeAnim.interpolate({
                          inputRange: [-1, 1],
                          outputRange: [-6, 6],
                        }),
                      },
                    ],
                  }}
                >
                  <TouchableOpacity
                    activeOpacity={selectionPath.length >= 3 ? 0.7 : 1}
                    disabled={selectionPath.length < 3}
                    onPress={() => gridRef.current?.submitSelection()}
                    style={[
                      styles.wordStrip,
                      { backgroundColor: bg.cardColor, borderColor: background.accentColor },
                      selectionPath.length < 3 && styles.wordStripDimmed,
                    ]}
                  >
                    <Text style={[styles.wordStripText, { color: bg.textColor }]}>
                      {selectionPath.map((pos) => grid[pos.row][pos.col]).join('')}
                    </Text>
                  </TouchableOpacity>
                </Animated.View>
              </View>
            )}
          </View>

          {/* Grid */}
          <View style={styles.gridWrapper}>
            <GridWithGesture
              ref={gridRef}
              grid={grid}
              onPathComplete={handlePathComplete}
              onSelectionChange={setSelectionPath}
              onTapRejected={handleTapRejected}
              disabled={gameOver}
            />
            {feedbacks.map((f) => (
              <FeedbackOverlay
                key={f.key}
                points={f.points}
                bonus={f.bonus}
                success={f.success}
                alreadyFound={f.alreadyFound}
                onComplete={() => removeFeedback(f.key)}
              />
            ))}
          </View>

          <View style={{ flex: 1 }} />

          {/* Found words — same badge style as WordBuilder */}
          <View style={styles.foundWordsSection}>
            <Text style={[styles.foundWordsTitle, { color: bg.secondaryText }]}>
              Found: {foundWords.length}
            </Text>
            <View style={styles.foundWordsWrap}>
              {foundWords.slice(0, 24).map((item, index) => (
                <View key={index} style={[styles.foundWordBadge, { borderColor: background.accentColor }]}>
                  <Text style={[styles.foundWordText, { color: background.accentColor }]}>{item.word.toUpperCase()}</Text>
                </View>
              ))}
            </View>
          </View>
        </Pressable>

        <ResultsPill visible={gameOver && resultsClosed} onPress={() => setScreen('results')} />
      </SafeAreaView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MENU SCREEN
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bg.backgroundColor }]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={bg.statusBar === 'dark' ? 'dark-content' : 'light-content'} />
      <FallingLetters />

      <AchievementPopup
        achievements={pendingAchievements}
        onDismiss={() => setPendingAchievements([])}
        backgroundColor={bg.cardColor}
        textColor={bg.textColor}
      />

      {/* Header */}
      <View style={styles.appHeader}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={[styles.backText, { color: bg.secondaryText }]}>← Games</Text>
        </TouchableOpacity>
        <Text style={[styles.appTitle, { color: bg.textColor }]}>Word Grid</Text>
        <View style={{ flex: 1 }} />
      </View>

      {/* Segment Switcher pill (matches WordBuilder) */}
      <View style={[styles.segmentSwitcher, { backgroundColor: bg.cardColor }]}>
        {TABS.map((tab) => {
          const isActive = tab === menuTab;
          return (
            <Pressable
              key={tab}
              style={[styles.segmentButton, isActive && { backgroundColor: bg.backgroundColor }]}
              onPress={() => switchToTab(tab)}
            >
              <Text style={[
                styles.segmentButtonText,
                { color: bg.secondaryText },
                isActive && { color: bg.textColor, fontWeight: '600' },
              ]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Swipeable tab strip */}
      <View
        style={styles.tabStripWrapper}
        {...menuPanResponder.panHandlers}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - tabAreaHeight) > 1) setTabAreaHeight(h);
        }}
      >
        <Animated.View style={[
          styles.tabStrip,
          tabAreaHeight ? { height: tabAreaHeight } : null,
          {
            transform: [{
              translateX: tabAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -width],
              }),
            }],
          },
        ]}>

          {/* ── PLAY TAB ── */}
          <ScrollView
            style={{ width, flex: 1 }}
            contentContainerStyle={styles.playContainer}
            showsVerticalScrollIndicator={false}
          >
            {/* Daily Challenge card */}
            <DailyChallengeCard
              played={dailyPlayedToday}
              inProgress={dailyInProgressToday}
              score={dailyStats?.lastScore ?? 0}
              wordsCount={dailyStats?.lastWordsCount ?? 0}
              streak={dailyStats?.streak ?? 0}
              bestStreak={dailyStats?.bestStreak ?? 0}
              shareText={dailyShareText || (dailyStats
                ? buildWordGridDailyShareText({
                    score: dailyStats.lastScore,
                    wordsCount: dailyStats.lastWordsCount,
                    streak: dailyStats.streak,
                  })
                : '')}
              onPlay={dailyPlayedToday
                ? () => {
                    if (!dailyShareText && dailyStats) {
                      setDailyShareText(buildWordGridDailyShareText({
                        score: dailyStats.lastScore,
                        wordsCount: dailyStats.lastWordsCount,
                        streak: dailyStats.streak,
                      }));
                    }
                    openDailyResults().catch((e) => console.warn('View Results failed', e));
                  }
                : startDailyGame
              }
            />

            <TodayLeaderboardCard gameId="wordgrid" />

            {/* Quick Play button */}
            <TouchableOpacity
              style={[styles.quickPlayButton, { backgroundColor: bg.cardColor, borderColor: bg.borderColor }]}
              onPress={startGame}
              activeOpacity={0.7}
            >
              <Text style={[styles.quickPlayTitle, { color: bg.textColor }]}>Quick Play</Text>
              <Text style={[styles.quickPlaySub, { color: bg.secondaryText }]}>1 minute · 16 letters</Text>
            </TouchableOpacity>

            {/* How to Play */}
            <View style={[styles.rulesCard, { backgroundColor: bg.cardColor, borderColor: bg.borderColor }]}>
              <Text style={[styles.rulesTitle, { color: bg.textColor }]}>How to Play</Text>
              {[
                'Swipe across adjacent letters to form a word',
                'Letters must connect horizontally, vertically, or diagonally',
                'Each letter can only be used once per word',
                'Words must be 3 or more letters long',
              ].map((rule, i) => (
                <View key={i} style={styles.ruleItem}>
                  <Text style={[styles.ruleNumber, { color: background.accentColor }]}>{i + 1}</Text>
                  <Text style={[styles.ruleText, { color: bg.secondaryText }]}>{rule}</Text>
                </View>
              ))}

              <Text style={[styles.rulesSubtitle, { color: bg.textColor }]}>Points</Text>
              <Text style={[styles.ruleText, { color: bg.secondaryText }]}>
                Longer words are worth much more, so one long word beats a handful of short ones.
              </Text>
              <View style={styles.pointsTable}>
                {POINTS_TABLE.map(([letters, points]) => (
                  <View key={letters} style={[styles.pointsRow, { borderColor: bg.borderColor }]}>
                    <Text style={[styles.pointsLetters, { color: bg.secondaryText }]}>{letters} letters</Text>
                    <Text style={[styles.pointsValue, { color: bg.textColor }]}>{points.toLocaleString()}</Text>
                  </View>
                ))}
              </View>
              {[
                ['Rare letters', 'Each Q, Z, J or X in a word adds 100.'],
                ['Grid Buster', `Find a word as long as the longest word hidden in the grid for +${GRID_BUSTER_BONUS}. Once per round.`],
                ['Hot Streak', 'Find words of 4 or more letters within 4 seconds of each other and each one is worth more: x1.1, then x1.2, up to x1.5. Wait longer than 4 seconds and it starts again at x1.0. 3-letter words do not count toward it, and do not end it either.'],
              ].map(([name, text]) => (
                <Text key={name} style={[styles.ruleText, styles.bonusRule, { color: bg.secondaryText }]}>
                  <Text style={{ color: bg.textColor, fontWeight: '800' }}>{name}: </Text>
                  {text}
                </Text>
              ))}
            </View>

            <View style={{ height: 40 }} />
          </ScrollView>

          {/* ── STATS TAB ── */}
          <ScrollView
            style={{ width, flex: 1 }}
            contentContainerStyle={styles.statsContainer}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.statsTitle, { color: bg.textColor }]}>Daily Word Grid</Text>

            {dailyStats ? (
              <View style={styles.statsGrid}>
                <StatsCard label="Current Streak" value={(dailyStats.streak ?? 0).toString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Best Streak" value={(dailyStats.bestStreak ?? 0).toString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Games Played" value={(dailyStats.gamesPlayed ?? 0).toString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Last Score" value={(dailyStats.lastScore ?? 0).toString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
              </View>
            ) : (
              <Text style={[styles.loadingText, { color: bg.secondaryText }]}>Loading stats...</Text>
            )}

            <Text style={[styles.statsTitle, { color: bg.textColor, marginTop: 25 }]}>Quick Play</Text>

            {stats ? (
              <View style={styles.statsGrid}>
                <StatsCard
                  label="Games Played"
                  value={Math.max(0, stats.gamesPlayed - (dailyStats?.gamesPlayed ?? 0)).toString()}
                  textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor}
                />
                <StatsCard label="High Score" value={stats.highScore.toLocaleString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Total Words" value={stats.totalWordsFound.toLocaleString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Best Words/Game" value={stats.bestWordsInGame.toString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} />
                <StatsCard label="Lifetime Score" value={stats.totalScore.toLocaleString()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} wide />
                {stats.longestWord ? (
                  <StatsCard label="Longest Word" value={stats.longestWord.toUpperCase()} textColor={bg.textColor} secondaryText={bg.secondaryText} cardColor={bg.cardColor} borderColor={bg.borderColor} wide />
                ) : null}
              </View>
            ) : (
              <Text style={[styles.loadingText, { color: bg.secondaryText }]}>Loading stats...</Text>
            )}

            {/* ── DAILY HISTORY CALENDAR ── matches the other seven games */}
            <Text style={[styles.statsTitle, { color: bg.textColor, marginTop: 25 }]}>Daily History</Text>
            <View style={{ paddingHorizontal: 4, marginBottom: 8 }}>
              <DailyCalendar
                history={dailyHistory}
                accentColor={background.accentColor}
                textColor={bg.textColor}
                secondaryTextColor={bg.secondaryText}
                cardColor={bg.cardColor}
                borderColor={bg.borderColor}
              />
            </View>

            {/* Achievements — same grid layout as WordBuilder */}
            <Text style={[styles.statsTitle, { color: bg.textColor, marginTop: 25 }]}>
              Achievements ({unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </Text>

            {/* Unlocked */}
            {unlockedAchievements.length > 0 && (
              <View style={styles.achievementsGrid}>
                {ACHIEVEMENTS.filter(a => unlockedAchievements.some(u => u.id === a.id)).map((achievement) => (
                  <View
                    key={achievement.id}
                    style={[styles.achievementCard, { backgroundColor: bg.cardColor, borderColor: bg.borderColor }]}
                  >
                    <View style={styles.achievementEmoji}>
                      <AchievementIcon category={achievement.category} size={26} color={bg.textColor} />
                    </View>
                    <Text style={[styles.achievementName, { color: bg.textColor }]}>{achievement.name}</Text>
                    <Text style={[styles.achievementDesc, { color: bg.secondaryText }]}>{achievement.description}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Locked divider */}
            {unlockedAchievements.length > 0 && lockedAchievements.length > 0 && (
              <View style={styles.lockedDivider}>
                <View style={[styles.dividerLine, { backgroundColor: bg.borderColor }]} />
                <Text style={[styles.dividerText, { color: bg.secondaryText }]}>Locked</Text>
                <View style={[styles.dividerLine, { backgroundColor: bg.borderColor }]} />
              </View>
            )}

            {/* Locked */}
            {lockedAchievements.length > 0 && (
              <View style={styles.achievementsGrid}>
                {lockedAchievements.map((achievement) => (
                  <View
                    key={achievement.id}
                    style={[styles.achievementCard, styles.achievementCardLocked, { backgroundColor: bg.cardColor, borderColor: bg.borderColor }]}
                  >
                    <View style={[styles.achievementEmoji, { opacity: 0.5 }]}>
                      <AchievementIcon category={achievement.category} size={26} color={bg.textColor} />
                    </View>
                    <Text style={[styles.achievementName, { color: bg.textColor, opacity: 0.5 }]}>{achievement.name}</Text>
                    <Text style={[styles.achievementDesc, { color: bg.secondaryText, opacity: 0.5 }]}>{achievement.description}</Text>
                    {achievement.progress > 0 && (
                      <View style={[styles.progressTrack, bg.isDark && { backgroundColor: 'rgba(255, 255, 255, 0.15)' }]}>
                        <View style={[styles.progressFill, { width: `${Math.round(achievement.progress * 100)}%` }]} />
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}

            <View style={{ height: 40 }} />
          </ScrollView>

        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },

  // ── Menu header ──
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 5,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  backBtn: { flex: 1, alignItems: 'flex-start' },
  backText: { fontSize: 16, fontWeight: '500' },

  // ── Segment switcher ──
  segmentSwitcher: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 999,
    padding: 4,
  },
  segmentButton: { paddingVertical: 8, paddingHorizontal: 24, borderRadius: 999 },
  segmentButtonText: { fontSize: 14, fontWeight: '500' },

  // ── Tab strip ──
  tabStripWrapper: { flex: 1, overflow: 'hidden', alignItems: 'flex-start' },
  // flex:1 is required here. Without it, this row has no definite height for
  // its ScrollView children to stretch into, so content gets clipped by the
  // overflow:hidden wrapper before it reaches the true screen bottom.
  tabStrip: { flex: 1, width: width * 2, flexDirection: 'row', alignSelf: 'flex-start' },

  // ── Play tab ──
  playContainer: {
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 40,
  },
  quickPlayButton: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 20,
    marginBottom: 12,
    alignItems: 'center',
  },
  quickPlayTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  quickPlaySub: {
    fontSize: 14,
  },

  rulesCard: { borderRadius: 14, borderWidth: 1.5, padding: 16 },
  rulesTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
  ruleItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  ruleNumber: { fontSize: 18, fontWeight: 'bold', width: 28 },
  ruleText: { fontSize: 14, flex: 1, lineHeight: 20 },
  rulesSubtitle: { fontSize: 16, fontWeight: 'bold', marginTop: 8, marginBottom: 6 },
  pointsTable: { marginVertical: 10 },
  pointsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pointsLetters: { fontSize: 14 },
  pointsValue: { fontSize: 14, fontWeight: '700' },
  bonusRule: { marginTop: 8 },

  // ── Stats tab ──
  statsContainer: {
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 40,
  },
  statsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 15,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  statsCard: {
    width: '48%',
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsCardWide: { width: '100%' },
  statsValue: { fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center' },
  statsLabel: { fontSize: 12, textAlign: 'center' },
  loadingText: { fontSize: 16, textAlign: 'center', marginTop: 20 },

  // ── Achievements grid ──
  achievementsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  achievementCard: {
    width: '48%',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achievementCardLocked: { opacity: 0.5 },
  achievementEmoji: { fontSize: 32, marginBottom: 6 },
  achievementName: { fontSize: 14, fontWeight: 'bold', textAlign: 'center', marginBottom: 2 },
  achievementDesc: { fontSize: 11, textAlign: 'center' },
  progressTrack: { marginTop: 8, width: '100%', height: 4, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.1)', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: '#22c55e' },
  lockedDivider: { flexDirection: 'row', alignItems: 'center', marginVertical: 20 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { marginHorizontal: 15, fontSize: 14, fontWeight: '500' },

  // ── Game screen ──
  gameHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 20,
    paddingTop: 10,
    marginBottom: 10,
  },
  timerText: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  timerWarning: {
    color: COLORS.danger,
  },
  scoreText: {
    fontSize: 18,
    fontWeight: '600',
  },
  scoreWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  streakText: {
    fontSize: 13,
    fontWeight: '800',
    marginRight: 6,
  },
  gridWrapper: {
    alignItems: 'center',
    position: 'relative',
  },
  wordStripWrap: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    flex: 1,
    paddingBottom: 12,
  },
  wordStrip: {
    minWidth: 120,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
  },
  wordStripDimmed: {
    opacity: 0.5,
  },
  wordStripText: {
    fontSize: 22,
    fontWeight: 'bold',
    letterSpacing: 4,
  },
  foundWordsSection: {
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 8,
    height: 180,
    overflow: 'hidden',
  },
  foundWordsTitle: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  foundWordsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  foundWordBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(78,204,163,0.15)',
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  foundWordText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.accent,
  },

  // ── Results screen ──
  wordListRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingVertical: 4,
  },
  wordListWord: { fontSize: 14, fontWeight: '700' },
  wordListPoints: { fontSize: 13, fontWeight: '600' },
  bestWordCard: { marginTop: 16, alignItems: 'center' },
  bestWordLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, textTransform: 'uppercase', marginBottom: 8 },
  bestWordPoints: { fontSize: 14, fontWeight: '800', marginTop: 8 },
  gridBusterLine: { fontSize: 13, fontWeight: '800', marginTop: 6, letterSpacing: 0.5 },
  // Results page — Wordle/Hangman card style

  // Words page

  // Page indicator
});
