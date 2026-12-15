import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AchievementIcon } from '../../src/shared/AchievementIcon';
import {
  Alert,
  AppState,
  Dimensions,
  PanResponder,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
  StyleSheet,
  Animated,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useNavigation } from '@react-navigation/native';
import { usePreventRemove } from '@react-navigation/core';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Flame, RotateCw, Share2, Trophy } from 'lucide-react-native';

// Components
import { GameTile } from '../../src/wordbuilder/components/GameTile';
import { CustomizeScreen } from '../../src/wordbuilder/components/CustomizeScreen';
import { AchievementPopup } from '../../src/shared/AchievementPopup';
import { FallingLetters } from '../../src/shared/FallingLetters';
import DailyCalendar, { type CalendarHistory } from '../../src/shared/DailyCalendar';

// Shared Managers
import { HapticManager } from '../../src/shared/HapticManager';
import { recordRejectedWord } from '../../src/shared/wordReports';
import { DAILY_CLOCK_NOTE, secondsLeft } from '../../src/shared/dailyClock';
import { submitDaily } from '../../src/shared/leaderboards/submit';
import { DailyRankMark } from '../../src/shared/leaderboards/ui';
import { TodayLeaderboardCard } from '../../src/shared/leaderboards/TodayLeaderboardCard';

// Theme
import { useTheme } from '../../src/shared/ThemeContext';
import { ResultsScreen, Card, Pill } from '../../src/shared/ResultsScreen';
import { ResultsPill } from '../../src/shared/ResultsPill';
import Svg, { Circle } from 'react-native-svg';
import { COLORS } from '../../src/shared/theme';
import { maybeRequestReview } from '../../src/shared/reviewPrompt';
import { syncDailyReminder, maybeFlagReminderOptIn } from '../../src/shared/dailyReminders';

// Utils
import { generateLetters } from '../../src/wordbuilder/utils/letterGenerator';
import { generateDailyLetters, getTodayDateString } from '../../src/wordbuilder/utils/dailyLetters';
import { calculateWordScoreWithBonus } from '../../src/wordbuilder/utils/scoring';
import { findAllPossibleWords, getPossibleWordsStats, PossibleWord } from '../../src/wordbuilder/utils/wordFinder';
import { 
  PlayerStats,
  PlayerTiles,
  DailyChallenge,
  loadStats, 
  loadTiles,
  loadDailyChallenge,
  updateStatsAfterGame,
  saveDailyResult,
  getAverageScore,
  getWordsPerGame,
  getFavoriteMode,
  getFavoriteLetterCount,
  getDailyAverageScore,
  getDailyAverageWords,
  hasPlayedTodayDaily,
  getTodayDailyResult,
  DEBUG_UNLOCK_ALL,
  unlockAllTilesForTesting,
  loadDailyBuilderProgress,
  saveDailyBuilderProgress,
  clearDailyBuilderProgress,
  type WordBuilderDailyProgress,
  loadWordsmithDailyHistory,
  saveWordsmithDailyHistoryEntry,
  loadCachedDailyLetters,
  saveCachedDailyLetters,
  WORDSMITH_DAILY_SECONDS,
} from '../../src/wordbuilder/utils/storage';
import { TierName } from '../../src/wordbuilder/utils/tiers';
import {
  Achievement,
  ACHIEVEMENTS,
  checkAchievements,
  getUnlockedAchievements,
  GameResult,
  PlayerProgress,
} from '../../src/wordbuilder/utils/achievements';

// Data
import { VALID_WORDS } from '../../src/shared/words';

const { width } = Dimensions.get('window');

type SegmentKey = 'play' | 'customize' | 'stats';
type GameMode = 'menu' | 'daily' | 'blitz' | 'standard';

// Simple stats card component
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
    { backgroundColor: cardColor, borderColor }
  ]}>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.statsValue, { color: textColor }]}>{value}</Text>
    <Text style={[styles.statsLabel, { color: secondaryText }]}>{label}</Text>
  </View>
);

// Stat Pill for daily challenge (like Wordle style)
const DailyStatPill = ({ 
  label, 
  value, 
  icon: Icon,
  iconColor,
  highlight = false,
  secondaryText,
}: { 
  label: string; 
  value: number;
  icon: React.ComponentType<{ size: number; color: string }>;
  iconColor: string;
  highlight?: boolean;
  secondaryText: string;
}) => {
  const { background } = useTheme();
  const { isDark, textColor } = background;
  return (
    <View style={[
      styles.dailyStatPill,
      isDark && { backgroundColor: 'rgba(255, 255, 255, 0.08)' },
      highlight && styles.dailyStatPillHighlight,
    ]}>
      <Text style={[styles.dailyStatPillLabel, { color: isDark ? textColor : secondaryText }]}>{label}</Text>
      <View style={styles.dailyStatPillValueRow}>
        <Icon size={18} color={iconColor} />
        <Text style={[styles.dailyStatPillValue, isDark && { color: textColor }]}>{value}</Text>
      </View>
    </View>
  );
};

// Hook for countdown timer to next daily challenge
const useCountdownToMidnight = () => {
  const [timeLeft, setTimeLeft] = useState('');
  
  useEffect(() => {
    const calculateTimeLeft = () => {
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);
      
      const diff = tomorrow.getTime() - now.getTime();
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      
      return `${hours}h ${minutes}m ${seconds}s`;
    };
    
    setTimeLeft(calculateTimeLeft());
    const interval = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);
    
    return () => clearInterval(interval);
  }, []);
  
  return timeLeft;
};

function getWordBuilderProgress(
  id: string,
  stats: PlayerStats | null,
  daily: DailyChallenge | null
): number {
  if (!stats && !daily) return 0;
  const clamp = (v: number, t: number) => Math.min(v / t, 1);
  const gp   = stats?.gamesPlayed        ?? 0;
  const ts   = stats?.totalScore         ?? 0;
  const tw   = stats?.totalWordsFound    ?? 0;
  const hs   = stats?.highScore          ?? 0;
  const bz   = stats?.blitzGamesPlayed   ?? 0;
  const bbs  = stats?.bestBlitzScore     ?? 0;
  const sg   = stats?.standardGamesPlayed ?? 0;
  const bss  = stats?.bestStandardScore  ?? 0;
  const dgp  = daily?.dailyGamesPlayed   ?? 0;
  const bds  = daily?.bestDailyScore     ?? 0;
  const streak = Math.max(daily?.dailyStreak ?? 0, daily?.bestDailyStreak ?? 0);

  switch (id) {
    // Score milestones (single-game best)
    case 'score_2000':  return clamp(hs, 2000);
    case 'score_4000':  return clamp(hs, 4000);
    case 'score_6000':  return clamp(hs, 6000);
    case 'score_10000': return clamp(hs, 10000);
    case 'score_15000': return clamp(hs, 15000);
    case 'score_20000': return clamp(hs, 20000);
    // Daily streak
    case 'streak_1':   return clamp(streak, 1);
    case 'streak_2':   return clamp(streak, 2);
    case 'streak_5':   return clamp(streak, 5);
    case 'streak_10':  return clamp(streak, 10);
    case 'streak_15':  return clamp(streak, 15);
    case 'streak_20':  return clamp(streak, 20);
    case 'streak_30':  return clamp(streak, 30);
    case 'streak_40':  return clamp(streak, 40);
    case 'streak_50':  return clamp(streak, 50);
    case 'streak_75':  return clamp(streak, 75);
    case 'streak_100': return clamp(streak, 100);
    case 'streak_125': return clamp(streak, 125);
    case 'streak_150': return clamp(streak, 150);
    case 'streak_175': return clamp(streak, 175);
    case 'streak_200': return clamp(streak, 200);
    case 'streak_250': return clamp(streak, 250);
    case 'streak_300': return clamp(streak, 300);
    case 'streak_365': return clamp(streak, 365);
    case 'streak_500': return clamp(streak, 500);
    case 'streak_730': return clamp(streak, 730);
    // Words found (cumulative)
    case 'words_10':   return clamp(tw, 10);
    case 'words_100':  return clamp(tw, 100);
    case 'words_500':  return clamp(tw, 500);
    case 'words_1000': return clamp(tw, 1000);
    case 'words_5000': return clamp(tw, 5000);
    // Games played
    case 'games_1':    return clamp(gp, 1);
    case 'games_10':   return clamp(gp, 10);
    case 'games_50':   return clamp(gp, 50);
    case 'games_100':  return clamp(gp, 100);
    case 'games_250':  return clamp(gp, 250);
    case 'games_500':  return clamp(gp, 500);
    // Lifetime score
    case 'lifetime_5000':      return clamp(ts, 5000);
    case 'lifetime_25000':     return clamp(ts, 25000);
    case 'lifetime_100000':    return clamp(ts, 100000);
    case 'lifetime_250000':    return clamp(ts, 250000);
    case 'lifetime_500000':    return clamp(ts, 500000);
    case 'lifetime_1000000':   return clamp(ts, 1000000);
    case 'lifetime_2500000':   return clamp(ts, 2500000);
    case 'lifetime_5000000':   return clamp(ts, 5000000);
    case 'lifetime_10000000':  return clamp(ts, 10000000);
    case 'lifetime_25000000':  return clamp(ts, 25000000);
    case 'lifetime_30000000':  return clamp(ts, 30000000);
    // Daily challenges
    case 'daily_10':  return clamp(dgp, 10);
    case 'daily_30':  return clamp(dgp, 30);
    case 'daily_100': return clamp(dgp, 100);
    case 'daily_250': return clamp(dgp, 250);
    case 'daily_500': return clamp(dgp, 500);
    // Daily score bests
    case 'daily_score_3000': return clamp(bds, 3000);
    case 'daily_score_5000': return clamp(bds, 5000);
    case 'daily_score_8000': return clamp(bds, 8000);
    // Blitz games
    case 'blitz_25':  return clamp(bz, 25);
    case 'blitz_50':  return clamp(bz, 50);
    case 'blitz_100': return clamp(bz, 100);
    case 'blitz_200': return clamp(bz, 200);
    // Blitz score bests
    case 'blitz_score_1000': return clamp(bbs, 1000);
    case 'blitz_score_2000': return clamp(bbs, 2000);
    case 'blitz_score_3000': return clamp(bbs, 3000);
    // Standard games
    case 'standard_10': return clamp(sg, 10);
    case 'standard_25': return clamp(sg, 25);
    case 'standard_50': return clamp(sg, 50);
    // Standard score bests
    case 'standard_score_3000': return clamp(bss, 3000);
    case 'standard_score_5000': return clamp(bss, 5000);
    case 'standard_score_8000': return clamp(bss, 8000);
    default: return 0; // binary/single-event achievements — no bar
  }
}

export default function WordBuilder() {
  // Theme
  const { background } = useTheme();
  
  // Countdown timer for next daily challenge
  const countdownToNextDaily = useCountdownToMidnight();
  
  // Segment State
  const [segment, setSegment] = useState<SegmentKey>('play');
  const SEGMENT_KEYS: SegmentKey[] = ['play', 'customize', 'stats'];

  // Tab slide animation
  const tabAnim = useRef(new Animated.Value(0)).current;
  // Measured directly instead of trusting flex propagation through the
  // Animated.View row below. This is belt-and-suspenders after flex:1 alone
  // did not reliably give the row (and its ScrollView pages) the full
  // height, which was letting content sit un-scrollable-into below a fixed line.
  const [tabAreaHeight, setTabAreaHeight] = useState(0);
  const currentTabIdxRef = useRef(0);
  const dragBase = useRef(0);

  // Keep currentTabIdxRef in sync with segment state
  useEffect(() => {
    currentTabIdxRef.current = SEGMENT_KEYS.indexOf(segment);
  }, [segment]);

  const handleSegmentPress = (key: SegmentKey) => {
    const newIdx = SEGMENT_KEYS.indexOf(key);
    setSegment(key);
    Animated.spring(tabAnim, {
      toValue: newIdx,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  };

  const panLockedRef = React.useRef(false);
  const setPanLocked = (v: boolean) => { panLockedRef.current = v; };

  const menuPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        !panLockedRef.current && Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderGrant: () => {
        tabAnim.stopAnimation();
        dragBase.current = currentTabIdxRef.current;
      },
      onPanResponderMove: (_, gs) => {
        const raw = dragBase.current - gs.dx / width;
        tabAnim.setValue(Math.max(0, Math.min(SEGMENT_KEYS.length - 1, raw)));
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
        if (gs.dx < -25 || gs.vx < -0.3) newIdx = Math.min(Math.floor(base) + 1, SEGMENT_KEYS.length - 1);
        else if (gs.dx > 25 || gs.vx > 0.3) newIdx = Math.max(Math.ceil(base) - 1, 0);
        currentTabIdxRef.current = newIdx;
        setSegment(SEGMENT_KEYS[newIdx]);
        Animated.spring(tabAnim, {
          toValue: newIdx,
          useNativeDriver: true,
          tension: 70,
          friction: 12,
        }).start();
      },
    })
  ).current;

  // Mode Selection State (for two-step selection)
  const [modeSelection, setModeSelection] = useState<'none' | 'blitz' | 'standard'>('none');
  
  // Game State
  const [gameMode, setGameMode] = useState<GameMode>('menu');
  const [letterCount, setLetterCount] = useState(6);
  const [letters, setLetters] = useState<string[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [currentWord, setCurrentWord] = useState('');
  const [score, setScore] = useState(0);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [message, setMessage] = useState('Tap letters to build words!');
  const [timeLeft, setTimeLeft] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  // The results were closed onto the finished board (View Puzzle or the X);
  // the board stays locked and the Results pill brings the results back.
  const [resultsClosed, setResultsClosed] = useState(false);
  useEffect(() => {
    if (gameOver) setResultsClosed(false);
  }, [gameOver]);
  // Quick Play's (Blitz/Standard) results screen shows this instead of a
  // daily streak, which doesn't apply outside the Daily.
  const [roundsThisSession, setRoundsThisSession] = useState(0);
  // Height of the pinned bottom footer (buttons + share + page dots), measured
  // via onLayout so the scrollable pages above can pad themselves out by
  // exactly that much and never render content underneath it.
  const [possibleWords, setPossibleWords] = useState<PossibleWord[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set true when an in-progress Daily attempt was restored on app launch —
  // tells startDailyChallenge to enter the already-loaded game instead of
  // wiping it with fresh letters/score/foundWords.
  const resumedDailyRef = useRef(false);
  // Epoch ms the current Daily round started, or null outside the Daily.
  // The Daily clock runs off this so it keeps going while the app is left;
  // Blitz/Standard leave it null and keep their pausing countdown.
  const dailyStartedAtRef = useRef<number | null>(null);

  // Player Data State
  const [playerStats, setPlayerStats] = useState<PlayerStats | null>(null);
  const [dailyHistory, setDailyHistory] = useState<CalendarHistory>({});
  const [playerTiles, setPlayerTiles] = useState<PlayerTiles | null>(null);
  const [dailyChallenge, setDailyChallenge] = useState<DailyChallenge | null>(null);
  const [dailyPlayed, setDailyPlayed] = useState(false);
  const [dailyResult, setDailyResult] = useState<{ score: number; words: string[] } | null>(null);
  const [showDailyResultModal, setShowDailyResultModal] = useState(false);
  // Data behind the "View Results" screen, fetched fresh from storage each
  // time it opens (see openDailyResultsModal) rather than read off dailyResult.
  // possibleWords is null when the day's letters were never cached (an older
  // build, or storage cleared) -- foundCount still comes straight from the
  // stored result either way, since that is always authoritative.
  const [dailyResultsView, setDailyResultsView] = useState<{
    score: number;
    foundCount: number;
    possibleWords: PossibleWord[] | null;
    /** Today's letters (null when never cached) and the words found, for
     * View Puzzle's read-only saved-Daily screen. */
    letters: string[] | null;
    words: string[];
  } | null>(null);
  // View Puzzle from View Results: today's finished Daily rebuilt from the
  // stored result and cached letters, read-only and apart from the live game.
  const [viewingSavedDaily, setViewingSavedDaily] = useState(false);
  const [equippedTier, setEquippedTier] = useState<TierName>('default');
  const [equippedVariant, setEquippedVariant] = useState<number>(1);

  // Achievement State
  const [unlockedAchievements, setUnlockedAchievements] = useState<(Achievement & { unlockedAt: string })[]>([]);
  const [pendingAchievements, setPendingAchievements] = useState<Achievement[]>([]);

  // Swipe Tooltip State
  const SWIPE_TOOLTIP_KEY = 'wordbuilder_swipe_tooltip_shown';

  // Initialize managers and load all player data on mount
  useEffect(() => {
    const initializeApp = async () => {
      // Initialize haptic manager
      await HapticManager.init();
      
      if (DEBUG_UNLOCK_ALL) {
        await unlockAllTilesForTesting();
      }
      
      const [stats, tiles, daily, achievements, hist] = await Promise.all([
        loadStats(),
        loadTiles(),
        loadDailyChallenge(),
        getUnlockedAchievements(),
        loadWordsmithDailyHistory().catch(() => ({})),
      ]);
      
      setPlayerStats(stats);
      setPlayerTiles(tiles);
      setDailyChallenge(daily);
      setEquippedTier(tiles.equippedTier);
      setEquippedVariant(tiles.equippedVariant);
      setUnlockedAchievements(achievements);
      setDailyHistory((hist as CalendarHistory) ?? {});
      
      const todayResult = await getTodayDailyResult();
      setDailyPlayed(todayResult.played);
      if (todayResult.played) {
        setDailyResult({ score: todayResult.score, words: todayResult.words });
      } else {
        // Resume an in-progress Daily attempt (app closed/backgrounded mid-game).
        // Stay on the menu screen — startDailyChallenge() picks this up when tapped.
        const savedProgress = await loadDailyBuilderProgress();
        if (savedProgress) {
          const left = secondsLeft(savedProgress.startedAt, WORDSMITH_DAILY_SECONDS);
          dailyStartedAtRef.current = savedProgress.startedAt;
          setLetters(savedProgress.letters);
          setFoundWords(savedProgress.foundWords);
          setScore(savedProgress.score);
          setTimeLeft(left);
          setLetterCount(6);
          if (left <= 0) {
            // Time ran out while the player was away: entering daily mode at
            // zero lets the timer effect end the round with the words found
            // before they left and save the Daily as usual.
            setGameMode('daily');
          } else {
            resumedDailyRef.current = true;
          }
        }
      }
    };
    initializeApp();
  }, []);

  // Check if we should show swipe tooltip when game ends
  useEffect(() => {
    const checkSwipeTooltip = async () => {
      if (gameOver) {
        const hasSeenTooltip = await AsyncStorage.getItem(SWIPE_TOOLTIP_KEY);
        if (!hasSeenTooltip) {
        }
      }
    };
    checkSwipeTooltip();
  }, [gameOver]);


  const handleAchievementDismiss = () => {
    setPendingAchievements([]);
  };

  const refreshPlayerData = async () => {
    const [stats, tiles, daily, achievements] = await Promise.all([
      loadStats(),
      loadTiles(),
      loadDailyChallenge(),
      getUnlockedAchievements(),
    ]);
    setPlayerStats(stats);
    setPlayerTiles(tiles);
    setDailyChallenge(daily);
    setEquippedTier(tiles.equippedTier);
    setEquippedVariant(tiles.equippedVariant);
    setUnlockedAchievements(achievements);
    
    const todayResult = await getTodayDailyResult();
    setDailyPlayed(todayResult.played);
    if (todayResult.played) {
      setDailyResult({ score: todayResult.score, words: todayResult.words });
    }
  };

  const getTileSize = () => {
    if (letterCount <= 6) return Math.floor((width - 90) / 3);  // 3 per row
    return Math.floor((width - 70) / 4);  // 4 per row
  };

  // Returns letter indices split into rows for explicit row layout
  const getLetterRows = (): number[][] => {
    if (letterCount <= 6) {
      // 3 + 3
      return [
        Array.from({ length: 3 }, (_, i) => i),
        Array.from({ length: letters.length - 3 }, (_, i) => i + 3),
      ];
    } else if (letterCount === 7) {
      // 4 + 3
      return [
        Array.from({ length: 4 }, (_, i) => i),
        Array.from({ length: 3 }, (_, i) => i + 4),
      ];
    } else {
      // 4 + 4
      return [
        Array.from({ length: 4 }, (_, i) => i),
        Array.from({ length: 4 }, (_, i) => i + 4),
      ];
    }
  };

  // Timer effect
  useEffect(() => {
    if (timeLeft > 0 && !gameOver) {
      // Daily reads the wall clock, so time spent outside the app counts.
      // Blitz/Standard count down a tick at a time, which pauses when left.
      const startedAt = gameMode === 'daily' ? dailyStartedAtRef.current : null;
      // The Daily tick lands just past the next whole second of the round, so
      // every tick changes timeLeft and this effect keeps re-arming itself.
      const delay = startedAt !== null
        ? 1000 - (Math.max(0, Date.now() - startedAt) % 1000) + 20
        : 1000;
      timerRef.current = setTimeout(() => {
        setTimeLeft(
          startedAt !== null
            ? secondsLeft(startedAt, WORDSMITH_DAILY_SECONDS)
            : timeLeft - 1,
        );
      }, delay);
      
      // Timer warning at 10 seconds
      if (timeLeft === 10) {
        HapticManager.timerWarning();
      }
    } else if (timeLeft === 0 && gameMode !== 'menu' && !gameOver) {
      setGameOver(true);
      setMessage('Time\'s up!');
      if (gameMode !== 'daily') {
        setRoundsThisSession((r) => r + 1);
      }
      
      // Game over feedback
      HapticManager.gameOver();

      // Calculate all possible words
      const allPossible = findAllPossibleWords(letters, foundWords);
      setPossibleWords(allPossible);
      
      const saveGameResults = async () => {
        let updatedStats = playerStats;
        let updatedDaily = dailyChallenge;
        
        if (gameMode === 'daily') {
          // Save daily challenge result. saveDailyResult no-ops if today was
          // already played (e.g. a second attempt slipped through), so local
          // state must come from what it actually stored, never from the
          // live score/foundWords -- otherwise the screen shows this run's
          // number while storage (and a later relaunch) still holds the
          // earlier, real result.
          const saveResult = await saveDailyResult(score, foundWords);
          updatedDaily = saveResult.daily;
          setDailyChallenge(updatedDaily);
          setDailyPlayed(true);
          setDailyResult({ score: updatedDaily.lastDailyScore, words: updatedDaily.lastDailyWords });
          resumedDailyRef.current = false;
          await clearDailyBuilderProgress();
          if (saveResult.wrote) {
            submitDaily('wordsmith', { score: updatedDaily.lastDailyScore });
            await saveWordsmithDailyHistoryEntry({
              dateISO: getTodayDateString(),
              result: 'played',
              detail: `${score} pts · ${foundWords.length} word${foundWords.length !== 1 ? 's' : ''}`,
            });
            loadWordsmithDailyHistory().catch(() => ({})).then(h => setDailyHistory((h as CalendarHistory) ?? {}));
          }
          // No win/lose state here either (score race, not solve/fail) — the
          // streak from showing up is the "good moment" signal.
          maybeRequestReview(updatedDaily?.dailyStreak ?? 0);
          maybeFlagReminderOptIn(updatedDaily?.dailyStreak ?? 0);
          syncDailyReminder();
        } else if (foundWords.length > 0 || score > 0) {
          // Save practice game result
          updatedStats = await updateStatsAfterGame(score, foundWords, gameMode, letterCount);
          setPlayerStats(updatedStats);
        }
        
        // Check achievements
        const gameResult: GameResult = {
          score,
          words: foundWords,
          mode: gameMode as 'blitz' | 'standard' | 'daily',
          letterCount,
        };
        
        const progress: PlayerProgress = {
          totalGamesPlayed: (updatedStats?.gamesPlayed || playerStats?.gamesPlayed || 0),
          totalScore: (updatedStats?.totalScore || playerStats?.totalScore || 0),
          totalWordsFound: (updatedStats?.totalWordsFound || playerStats?.totalWordsFound || 0) + (gameMode === 'daily' ? foundWords.length : 0),
          highScore: updatedStats?.highScore || playerStats?.highScore || 0,
          blitzGamesPlayed: updatedStats?.blitzGamesPlayed || playerStats?.blitzGamesPlayed || 0,
          standardGamesPlayed: updatedStats?.standardGamesPlayed || playerStats?.standardGamesPlayed || 0,
          bestBlitzScore: updatedStats?.bestBlitzScore || playerStats?.bestBlitzScore || 0,
          bestStandardScore: updatedStats?.bestStandardScore || playerStats?.bestStandardScore || 0,
          dailyGamesPlayed: updatedDaily?.dailyGamesPlayed || dailyChallenge?.dailyGamesPlayed || 0,
          dailyStreak: updatedDaily?.dailyStreak || dailyChallenge?.dailyStreak || 0,
          bestDailyStreak: updatedDaily?.bestDailyStreak || dailyChallenge?.bestDailyStreak || 0,
          dailyTotalScore: updatedDaily?.dailyTotalScore || dailyChallenge?.dailyTotalScore || 0,
        };
        
        const newAchievements = await checkAchievements(gameResult, progress);
        if (newAchievements.length > 0) {
          setPendingAchievements(prev => [...prev, ...newAchievements]);
          // Achievement feedback
          HapticManager.achievement();
        }
        
        await refreshPlayerData();
      };
      saveGameResults();
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [timeLeft, gameMode, gameOver, score, foundWords, letterCount, letters]);

  // Autosave Daily progress on every change so the attempt survives the app
  // being backgrounded, force-quit, or swiped away mid-game.
  useEffect(() => {
    if (gameMode !== 'daily' || gameOver) return;
    const startedAt = dailyStartedAtRef.current;
    if (startedAt === null) return;
    saveDailyBuilderProgress({
      dateISO: getTodayDateString(),
      letters,
      foundWords,
      score,
      startedAt,
    });
  }, [gameMode, gameOver, letters, foundWords, score]);

  // Coming back to the app mid-Daily: resync the clock straight away. At zero
  // the timer effect ends the round with the words already found.
  useEffect(() => {
    if (gameMode !== 'daily' || gameOver) return;
    const sub = AppState.addEventListener('change', (state) => {
      const startedAt = dailyStartedAtRef.current;
      if (state !== 'active' || startedAt === null) return;
      setTimeLeft(secondsLeft(startedAt, WORDSMITH_DAILY_SECONDS));
    });
    return () => sub.remove();
  }, [gameMode, gameOver]);

  const startDailyChallenge = async () => {
    const alreadyPlayed = await hasPlayedTodayDaily();
    if (alreadyPlayed) return;

    // Resuming an in-progress attempt restored on launch — letters/score/
    // foundWords are already populated, just enter the game. The clock kept
    // running while away; at zero the timer effect ends the round.
    if (resumedDailyRef.current && dailyStartedAtRef.current !== null) {
      resumedDailyRef.current = false;
      setTimeLeft(secondsLeft(dailyStartedAtRef.current, WORDSMITH_DAILY_SECONDS));
      setGameMode('daily');
      setSelectedIndices([]);
      setCurrentWord('');
      setMessage('Tap letters to build words!');
      setGameOver(false);
      setPossibleWords([]);
      return;
    }

    // Pin today's letters the first time they're generated (see
    // loadCachedDailyLetters/saveCachedDailyLetters) rather than recomputing
    // them fresh on every start. generateDailyLetters() now reads a frozen
    // word list, so recomputing gives the same letters; the cache is a
    // belt-and-braces pin.
    const cached = await loadCachedDailyLetters();
    let dailyLetters: string[];
    if (cached) {
      dailyLetters = cached.letters;
    } else {
      dailyLetters = generateDailyLetters();
      await saveCachedDailyLetters({ dateISO: getTodayDateString(), letters: dailyLetters });
    }

    setGameMode('daily');
    setLetterCount(6);
    setLetters(dailyLetters);
    setSelectedIndices([]);
    setCurrentWord('');
    setScore(0);
    setFoundWords([]);
    setMessage('Tap letters to build words!');
    setGameOver(false);
    setPossibleWords([]);
    dailyStartedAtRef.current = Date.now();
    setTimeLeft(WORDSMITH_DAILY_SECONDS);
  };

  const startPracticeGame = (mode: 'blitz' | 'standard', numLetters: number) => {
    dailyStartedAtRef.current = null;
    setGameMode(mode);
    setLetterCount(numLetters);
    setLetters(generateLetters(numLetters));
    setSelectedIndices([]);
    setCurrentWord('');
    setScore(0);
    setFoundWords([]);
    setMessage('Tap letters to build words!');
    setGameOver(false);
    setPossibleWords([]);
    setTimeLeft(mode === 'blitz' ? 30 : 60);
  };

  const handleShuffle = useCallback(() => {
    if (gameMode === 'daily') return;
    // Reorders the letters already on screen. Score, found words, the timer
    // and game-over state all survive a shuffle -- only the selection and
    // current word are cleared, since their indices no longer point at the
    // same letters once the order changes.
    setLetters((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setSelectedIndices([]);
    setCurrentWord('');
  }, [gameMode]);

  const handleLetterPress = useCallback((index: number) => {
    if (gameOver) return;
    
    // Haptic & sound feedback on tile tap
    HapticManager.tap();

    if (selectedIndices.includes(index)) {
      const newSelected = selectedIndices.filter((i: number) => i !== index);
      setSelectedIndices(newSelected);
      setCurrentWord(newSelected.map((i: number) => letters[i]).join(''));
    } else {
      const newSelected = [...selectedIndices, index];
      setSelectedIndices(newSelected);
      setCurrentWord(newSelected.map((i: number) => letters[i]).join(''));
    }
  }, [gameOver, selectedIndices, letters]);

  const handleSubmit = useCallback(() => {
    if (gameOver) return;
    const word = currentWord.toLowerCase();
    if (word.length < 3) {
      setMessage('Words must be at least 3 letters!');
      HapticManager.error();
      return;
    }
    if (foundWords.includes(word)) {
      setMessage('Already found that word!');
      HapticManager.error();
      return;
    }
    if (VALID_WORDS.has(word)) {
      const { score: points, bonusApplied } = calculateWordScoreWithBonus(word, letterCount);
      setScore(score + points);
      setFoundWords([...foundWords, word]);
      
      if (bonusApplied) {
        setMessage(`+${points} points — 2x ALL LETTERS BONUS!`);
        HapticManager.bonus();
      } else {
        setMessage(`+${points} points!`);
        HapticManager.validWord();
      }
      setSelectedIndices([]);
      setCurrentWord('');
      // Auto-clear score message after 2 seconds
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
      messageTimerRef.current = setTimeout(() => {
        setMessage('');
      }, 2000);
    } else {
      setMessage('Not a valid word!');
      HapticManager.invalidWord();
      // Noted for a possible dictionary report — the tiles were valid, only the
      // word wasn't recognised.
      recordRejectedWord('wordsmith', currentWord);
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
      messageTimerRef.current = setTimeout(() => {
        setMessage('');
      }, 2000);
    }
  }, [gameOver, currentWord, foundWords, score, letterCount]);

  const handleClear = useCallback(() => {
    if (gameOver) return;
    setSelectedIndices([]);
    setCurrentWord('');
    setMessage('Tap letters to build words!');
  }, [gameOver]);

  const backToMenu = () => {
    setGameMode('menu');
    setGameOver(false);
    setPossibleWords([]);
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  // Daily only allows one attempt per day — leaving mid-game (while it's
  // still running, not yet timed out) needs to actually lock in today's
  // result as-is, otherwise you could dodge a bad run by backing out and
  // trying again later.
  const lockInDailyResultOnLeave = async () => {
    try {
      // Same reasoning as the time-up handler: only ever set state from what
      // saveDailyResult actually stored, never from the live score/foundWords.
      const saveResult = await saveDailyResult(score, foundWords);
      if (saveResult.wrote) submitDaily('wordsmith', { score: saveResult.daily.lastDailyScore });
      setDailyChallenge(saveResult.daily);
      setDailyPlayed(true);
      setDailyResult({ score: saveResult.daily.lastDailyScore, words: saveResult.daily.lastDailyWords });
      resumedDailyRef.current = false;
      await clearDailyBuilderProgress();
      await refreshPlayerData();
    } catch (e) {
      console.warn('Failed to lock in daily result on leave', e);
    }
  };

  const handleGameplayBackPress = () => {
    if (gameMode === 'daily' && !gameOver) {
      Alert.alert(
        'Leave Daily Challenge?',
        "You've only got one Daily attempt per day — leaving now will end your run and lock in today's score.",
        [
          { text: 'Keep Playing', style: 'cancel' },
          {
            text: 'Leave',
            style: 'destructive',
            onPress: async () => {
              await lockInDailyResultOnLeave();
              backToMenu();
            },
          },
        ]
      );
      return;
    }
    backToMenu();
  };

  // Same protection as above, but for leaving the Word Builder screen
  // entirely (iOS swipe-back gesture, Android hardware back button) rather
  // than the in-app "← Back" button — a gesture/hardware-back would
  // otherwise skip handleGameplayBackPress altogether and escape with no
  // result recorded.
  const navigation = useNavigation();
  usePreventRemove(gameMode === 'daily' && !gameOver, ({ data }) => {
    Alert.alert(
      'Leave Daily Challenge?',
      "You've only got one Daily attempt per day — leaving now will end your run and lock in today's score.",
      [
        { text: 'Keep Playing', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            await lockInDailyResultOnLeave();
            navigation.dispatch(data.action);
          },
        },
      ]
    );
  });

  const backToAppMenu = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    router.back();
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatDate = () => {
    const today = new Date();
    return today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  };

  // Single share-text builder for both Daily and Practice (Blitz/Standard),
  // replacing what used to be two near-duplicate strings (shareDaily and
  // shareDailyFromMenu) that had already drifted slightly out of sync.
  // Daily never lists the actual found words — the day's letter set is the
  // same for everyone, so specific found words would give away valid
  // answers to friends who haven't played yet. Practice reveals its best
  // word since there's no shared puzzle to spoil.
  const buildWordsmithShareText = (params: {
    isDaily: boolean;
    scoreValue: number;
    wordsFound: number;
    totalPossible?: number;
    percentFound?: number;
    streak?: number;
    bestWord?: string;
    modeLabel?: string;
  }) => {
    const { isDaily, scoreValue, wordsFound, totalPossible, percentFound, streak, bestWord, modeLabel } = params;
    const lines: string[] = [isDaily ? `WORDSMITH DAILY — ${formatDate()}` : 'WORDSMITH'];
    if (!isDaily && modeLabel) lines.push(modeLabel);
    lines.push(`Score: ${scoreValue.toLocaleString()} pts`);
    lines.push(
      totalPossible != null && percentFound != null
        ? `${wordsFound}/${totalPossible} words · ${percentFound}%`
        : `${wordsFound} word${wordsFound === 1 ? '' : 's'}`
    );
    if (!isDaily && bestWord) lines.push(`Best word: ${bestWord.toUpperCase()}`);
    if (isDaily && streak && streak > 1) lines.push(`${streak} day streak`);
    lines.push('', 'wordfury.app');
    return lines.join('\n');
  };

  const shareDailyFromMenu = async () => {
    if (!dailyResult) return;
    const message = buildWordsmithShareText({
      isDaily: true,
      scoreValue: dailyResult.score,
      wordsFound: dailyResult.words.length,
      streak: dailyChallenge?.dailyStreak ?? 0,
    });
    try { await Share.share({ message }); } catch (e) {}
  };

  // Fetches today's actually-stored Daily result rather than reading local
  // state, so View Results can never show a live, possibly-discarded score.
  const openDailyResultsModal = async () => {
    const todayResult = await getTodayDailyResult();
    if (!todayResult.played) return;
    const cachedLetters = await loadCachedDailyLetters();
    const possibleWords = cachedLetters
      ? findAllPossibleWords(cachedLetters.letters, todayResult.words)
      : null;
    setDailyResultsView({
      score: todayResult.score,
      foundCount: todayResult.words.length,
      possibleWords,
      letters: cachedLetters ? cachedLetters.letters : null,
      words: todayResult.words,
    });
    setShowDailyResultModal(true);
  };

  const shareResult = async (opts: {
    isDaily: boolean;
    totalFound: number;
    totalPossible: number;
    percentFound: number;
    modeLabel?: string;
  }) => {
    const bestWord = !opts.isDaily && foundWords.length > 0
      ? foundWords.reduce((longest, w) => (w.length > longest.length ? w : longest), foundWords[0])
      : undefined;
    const message = buildWordsmithShareText({
      isDaily: opts.isDaily,
      scoreValue: score,
      wordsFound: opts.totalFound,
      totalPossible: opts.totalPossible,
      percentFound: opts.percentFound,
      streak: dailyChallenge?.dailyStreak ?? 0,
      bestWord,
      modeLabel: opts.modeLabel,
    });
    try {
      await Share.share({ message });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  // Dynamic styles based on theme
  const dynamicStyles = {
    container: { backgroundColor: background.backgroundColor },
    text: { color: background.textColor },
    textSecondary: { color: background.secondaryText },
    card: { backgroundColor: background.cardColor, borderColor: background.borderColor },
    button: { backgroundColor: background.backgroundColor, borderColor: background.borderColor },
  };

  // The one signature card both the just-finished screen and the "View
  // Results" re-open from the menu use: a progress ring (found/possible)
  // plus the four stats the redesign moved off the old pill row. The ring's
  // centre reads the found count rather than a percentage -- "4 of 14"
  // means something, "29%" doesn't. `possible` is null for the rare
  // legacy-data fallback (see openDailyResultsModal), where the ring simply
  // can't show a fraction.
  const renderWordsmithRing = (opts: {
    found: number;
    possible: number | null;
    longestWord: string | null;
    fourthStat: { label: string; value: string };
  }) => {
    const ringSize = 132;
    const strokeWidth = 12;
    const radius = (ringSize - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const fraction = opts.possible && opts.possible > 0 ? opts.found / opts.possible : 0;

    return (
      <Card padding={16} style={styles.ringCard}>
        <View style={styles.ringWrap}>
          <Svg width={ringSize} height={ringSize}>
            <Circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              stroke={background.borderColor}
              strokeOpacity={0.35}
              strokeWidth={strokeWidth}
              fill="none"
            />
            <Circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              stroke={background.accentColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={circumference * (1 - fraction)}
              fill="none"
              rotation="-90"
              origin={`${ringSize / 2}, ${ringSize / 2}`}
            />
          </Svg>
          <View style={styles.ringCenter} pointerEvents="none">
            <Text style={[styles.ringValue, { color: background.textColor }]}>{opts.found}</Text>
            <Text style={[styles.ringLabel, { color: background.secondaryText }]}>WORDS</Text>
          </View>
        </View>
        <View style={styles.ringStatsRow}>
          <View style={styles.ringStatFlex}>
            <Pill label="Found" value={`${opts.found}`} />
          </View>
          <View style={styles.ringStatFlex}>
            <Pill label="Possible" value={opts.possible != null ? `${opts.possible}` : '\u2014'} />
          </View>
          <View style={styles.ringStatFlex}>
            <Pill label="Longest" value={opts.longestWord ? opts.longestWord.toUpperCase() : '\u2014'} />
          </View>
          <View style={styles.ringStatFlex}>
            <Pill label={opts.fourthStat.label} value={opts.fourthStat.value} />
          </View>
        </View>
      </Card>
    );
  };

  // View Results from the menu (see the comment where it renders). A function
  // so the saved-Daily screen can render it too.
  // Closing View Results lands on the saved Daily when its letters are known;
  // without them (older build, storage cleared) it closes to the menu.
  function viewSavedDaily() {
    setShowDailyResultModal(false);
    if (dailyResultsView?.letters) setViewingSavedDaily(true);
  }

  function renderDailyResultsModal() {
    if (!showDailyResultModal || !dailyResultsView) return null;
    const foundCount = dailyResultsView.foundCount;
    // null when today's letters were never cached (older build, or
    // storage cleared) -- show what is actually known (found count,
    // score) rather than a possible/completion figure recomputed from
    // nothing, which would read as 0 of 0.
    const viewStats = dailyResultsView.possibleWords
      ? getPossibleWordsStats(dailyResultsView.possibleWords)
      : null;
    const viewFoundEntries = dailyResultsView.possibleWords?.filter((w) => w.found) ?? [];
    const viewLongest = viewFoundEntries.length > 0
      ? viewFoundEntries.reduce((longest, w) => (w.word.length > longest.word.length ? w : longest), viewFoundEntries[0])
      : null;
    const viewWordListContent = dailyResultsView.possibleWords && dailyResultsView.possibleWords.length > 0 ? (
      <View>
        {dailyResultsView.possibleWords.map((item) => (
          <View key={item.word} style={styles.wordListRow}>
            <Text
              style={[
                styles.wordListWord,
                { color: item.found ? background.accentColor : background.secondaryText },
              ]}
            >
              {item.word}
            </Text>
            <Text style={[styles.wordListPoints, { color: background.secondaryText }]}>
              {item.score} pts
            </Text>
          </View>
        ))}
      </View>
    ) : null;

    return (
      <ResultsScreen
        visible
        gameName="WORDSMITH"
        onClose={viewSavedDaily}
        title="Daily Complete!"
        subtitle={viewStats
          ? `${viewStats.totalFound} of ${viewStats.totalPossible} words · ${dailyResultsView.score} points`
          : `${foundCount} word${foundCount === 1 ? '' : 's'} · ${dailyResultsView.score} points`}
        hero={{ label: 'Score', value: dailyResultsView.score.toLocaleString() }}
        heroCorner={<DailyRankMark gameId="wordsmith" visible />}
        signature={renderWordsmithRing({
          found: viewStats ? viewStats.totalFound : foundCount,
          possible: viewStats ? viewStats.totalPossible : null,
          longestWord: viewLongest?.word ?? null,
          fourthStat: { label: 'Streak', value: `${dailyChallenge?.dailyStreak ?? 0}` },
        })}
        toggle={viewWordListContent ? { label: 'Possible Words', content: viewWordListContent } : undefined}
        countdown={{ label: 'Next daily in', value: countdownToNextDaily }}
        // Opened from the Wordsmith menu, so Main Menu closes back to it,
        // like Main Menu on the end-of-game results. Leaving for the Games
        // grid here showed the Wordsmith menu on the way out.
        onMainMenu={() => {
          setShowDailyResultModal(false);
          setViewingSavedDaily(false);
        }}
        onViewPuzzle={dailyResultsView.letters ? viewSavedDaily : undefined}
        onShare={shareDailyFromMenu}
        shareLabel="Share Result"
      />
    );
  }

  // ==================== GAME OVER SCREEN ====================
  if (gameOver && !resultsClosed) {
    const isDaily = gameMode === 'daily';
    const stats = getPossibleWordsStats(possibleWords);
    const modeLabel = !isDaily ? (gameMode === 'blitz' ? 'Blitz \u00b7 30s' : 'Standard \u00b7 60s') : undefined;

    const foundEntries = possibleWords.filter((w) => w.found);
    const longestFound = foundEntries.length > 0
      ? foundEntries.reduce((longest, w) => (w.word.length > longest.word.length ? w : longest), foundEntries[0])
      : null;

    // The possible-word list was a second swipe page of its own. It is worth
    // keeping (seeing what you missed is half the appeal), so it stays as a
    // toggle here, collapsed by default, rather than a page the shared layout
    // has no concept of.
    const wordListContent = possibleWords.length > 0 ? (
      <View>
        {possibleWords.map((item) => (
          <View key={item.word} style={styles.wordListRow}>
            <Text
              style={[
                styles.wordListWord,
                { color: item.found ? background.accentColor : background.secondaryText },
              ]}
            >
              {item.word}
            </Text>
            <Text style={[styles.wordListPoints, { color: background.secondaryText }]}>
              {item.score} pts
            </Text>
          </View>
        ))}
      </View>
    ) : null;

    const signature = renderWordsmithRing({
      found: stats.totalFound,
      possible: stats.totalPossible,
      longestWord: longestFound?.word ?? null,
      fourthStat: isDaily
        ? { label: 'Streak', value: `${dailyChallenge?.dailyStreak ?? 0}` }
        : { label: 'Rounds', value: `${roundsThisSession}` },
    });

    const commonProps = {
      visible: true as const,
      gameName: 'WORDSMITH',
      onClose: () => setResultsClosed(true),
      onViewPuzzle: () => setResultsClosed(true),
      title: isDaily ? "Daily Complete!" : "Time's Up!",
      subtitle: `${stats.totalFound} of ${stats.totalPossible} words \u00b7 ${score} points`,
      badge: modeLabel ? [modeLabel] : undefined,
      hero: { label: 'Score', value: score.toLocaleString() },
      signature,
      toggle: wordListContent ? { label: 'Possible Words', content: wordListContent } : undefined,
      onMainMenu: backToMenu,
      onShare: () => shareResult({
        isDaily,
        totalFound: stats.totalFound,
        totalPossible: stats.totalPossible,
        percentFound: stats.percentFound,
        modeLabel,
      }),
      shareLabel: 'Share Result',
    };

    return isDaily ? (
      <ResultsScreen {...commonProps} heroCorner={<DailyRankMark gameId="wordsmith" visible />} />
    ) : (
      <ResultsScreen {...commonProps} onPlayAgain={() => startPracticeGame(gameMode as 'blitz' | 'standard', letterCount)} />
    );
  }

  // ==================== SAVED DAILY (View Puzzle) ====================
  if (gameMode === 'menu' && viewingSavedDaily && dailyResultsView?.letters) {
    const savedLetters = dailyResultsView.letters;
    const n = savedLetters.length;
    const savedTileSize = n <= 6 ? Math.floor((width - 90) / 3) : Math.floor((width - 70) / 4);
    const firstRow = n <= 6 ? 3 : 4;
    const savedRows = [
      Array.from({ length: firstRow }, (_, i) => i),
      Array.from({ length: n - firstRow }, (_, i) => i + firstRow),
    ];
    return (
      <SafeAreaView style={[styles.gameplayContainer, dynamicStyles.container]}>
        <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setViewingSavedDaily(false)}>
            <Text style={[styles.backButton, dynamicStyles.textSecondary]}>← Back</Text>
          </TouchableOpacity>
          <Text style={[styles.timer, dynamicStyles.text]}>Daily</Text>
          <Text style={[styles.scoreText, { color: background.accentColor }]}>{dailyResultsView.score} pts</Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={styles.letterGrid}>
          {savedRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.letterRow}>
              {row.map((index) => (
                <GameTile
                  key={index}
                  letter={savedLetters[index]}
                  index={index}
                  isSelected={false}
                  selectionOrder={null}
                  onPress={() => {}}
                  tileSize={savedTileSize}
                  tierName={equippedTier}
                  variant={equippedVariant}
                  appBg={background.backgroundColor}
                />
              ))}
            </View>
          ))}
        </View>
        <View style={styles.foundWordsSection}>
          <Text style={[styles.foundWordsTitle, dynamicStyles.textSecondary]}>Found: {dailyResultsView.words.length}</Text>
          <View style={styles.foundWordsWrap}>
            {dailyResultsView.words.map((word) => (
              <View key={word} style={[styles.foundWordBadgeSmall, { borderColor: background.accentColor }]}>
                <Text style={[styles.foundWordTextSmall, { color: background.accentColor }]}>{word.toUpperCase()}</Text>
              </View>
            ))}
          </View>
        </View>
        <ResultsPill visible={!showDailyResultModal} onPress={() => setShowDailyResultModal(true)} />
        {renderDailyResultsModal()}
      </SafeAreaView>
    );
  }

  // ==================== GAMEPLAY SCREEN ====================
  if (gameMode !== 'menu') {
    const tileSize = getTileSize();
    const isDaily = gameMode === 'daily';

    const letterRows = getLetterRows();

    return (
      <SafeAreaView style={[styles.gameplayContainer, dynamicStyles.container]}>
        <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />

        <View style={styles.header}>
          <TouchableOpacity onPress={handleGameplayBackPress}>
            <Text style={[styles.backButton, dynamicStyles.textSecondary]}>← Back</Text>
          </TouchableOpacity>
          <Text style={[styles.timer, dynamicStyles.text, timeLeft <= 10 && styles.timerWarning]}>
            {formatTime(timeLeft)}
          </Text>
          <Text style={[styles.scoreText, { color: background.accentColor }]}>{score} pts</Text>
        </View>

        {/* Top spacer pushes interactive content toward bottom for thumb reach */}
        <View style={{ flex: 1 }} />

        <Text style={[styles.message, dynamicStyles.textSecondary]}>{message}</Text>

        <View style={styles.wordDisplay}>
          <Text style={currentWord ? [styles.currentWord, dynamicStyles.text] : [styles.currentWordPlaceholder, dynamicStyles.textSecondary]}>
            {currentWord || '_ _ _'}
          </Text>
        </View>

        {/* Letter grid rendered as explicit rows */}
        <View style={styles.letterGrid}>
          {letterRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.letterRow}>
              {row.map((index) => (
                <GameTile
                  key={index}
                  letter={letters[index]}
                  index={index}
                  isSelected={selectedIndices.includes(index)}
                  selectionOrder={selectedIndices.includes(index) ? selectedIndices.indexOf(index) + 1 : null}
                  onPress={handleLetterPress}
                  tileSize={tileSize}
                  tierName={equippedTier}
                  variant={equippedVariant}
                  appBg={background.backgroundColor}
                />
              ))}
            </View>
          ))}
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.clearButton} onPress={handleClear}>
            <Text style={styles.buttonText}>Clear</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
            <Text style={styles.buttonText}>Submit</Text>
          </TouchableOpacity>
        </View>

        {/* Matches the "Shuffle" button standard used across every game with
            this mechanism (Anagrams): an icon + "Shuffle" label, not a wide
            text-only "Refresh Letters" button. */}
        {!isDaily && (
          <TouchableOpacity
            style={[styles.refreshButton, dynamicStyles.button]}
            onPress={handleShuffle}
          >
            <RotateCw size={16} color={dynamicStyles.textSecondary.color} />
            <Text style={[styles.refreshButtonText, dynamicStyles.textSecondary]}>Shuffle</Text>
          </TouchableOpacity>
        )}

        <View style={styles.foundWordsSection}>
          <Text style={[styles.foundWordsTitle, dynamicStyles.textSecondary]}>Found: {foundWords.length}</Text>
          <View style={styles.foundWordsWrap}>
            {foundWords.map((word: string, index: number) => (
              <View key={index} style={[styles.foundWordBadgeSmall, { borderColor: background.accentColor }]}>
                <Text style={[styles.foundWordTextSmall, { color: background.accentColor }]}>{word.toUpperCase()}</Text>
              </View>
            ))}
          </View>
        </View>

        <ResultsPill visible={gameOver && resultsClosed} onPress={() => setResultsClosed(false)} />
      </SafeAreaView>
    );
  }

  // ==================== MAIN MENU WITH SEGMENTS ====================
  return (
    <SafeAreaView style={[styles.container, dynamicStyles.container]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={background.statusBar === 'light' ? 'light-content' : 'dark-content'} />
      <FallingLetters />

      {/* Achievement Popup */}
      <AchievementPopup
        achievements={pendingAchievements}
        onDismiss={handleAchievementDismiss}
        backgroundColor={background.cardColor}
        textColor={background.textColor}
      />
      
      {/* Header */}
      <View style={styles.appHeader}>
        <TouchableOpacity style={styles.backToGamesButton} onPress={backToAppMenu}>
          <Text style={[styles.backToGamesText, dynamicStyles.textSecondary]}>← Games</Text>
        </TouchableOpacity>
        <Text style={[styles.appTitle, dynamicStyles.text]}>Wordsmith</Text>
        <View style={{ flex: 1 }} />
      </View>
      
      {/* Segment Switcher */}
      <View style={[styles.segmentSwitcher, { backgroundColor: background.cardColor }]}>
        {(['play', 'customize', 'stats'] as SegmentKey[]).map((key) => {
          const isActive = key === segment;
          const label = key === 'play' ? 'Play' : key === 'customize' ? 'Customize' : 'Stats';

          return (
            <Pressable
              key={key}
              style={[
                styles.segmentButton,
                isActive && { backgroundColor: background.backgroundColor },
              ]}
              onPress={() => handleSegmentPress(key)}
            >
              <Text
                style={[
                  styles.segmentButtonText,
                  { color: background.secondaryText },
                  isActive && { color: background.textColor, fontWeight: '600' },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* ===== TAB STRIP (horizontal swipe pager) ===== */}
      <View
        style={styles.tabStripWrapper}
        {...menuPanResponder.panHandlers}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - tabAreaHeight) > 1) setTabAreaHeight(h);
        }}
      >
      <Animated.View
        style={[
          styles.tabStrip,
          tabAreaHeight ? { height: tabAreaHeight } : null,
          { transform: [{ translateX: tabAnim.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [0, -width, -width * 2],
          }) }] }
        ]}
      >

      {/* ===== PLAY TAB ===== */}
      <ScrollView
        style={{ width, flex: 1 }}
        contentContainerStyle={styles.playContainer}
        showsVerticalScrollIndicator={false}
      >
          {/* Daily Challenge Card */}
          <View style={[
            styles.dailyCard,
            dynamicStyles.card,
            { borderWidth: 2 },
            dailyPlayed && { borderColor: background.accentColor }
          ]}>
            <Text style={[styles.dailyTitle, dynamicStyles.text]}>Daily Challenge</Text>
            <Text style={[styles.dailySubtitle, dynamicStyles.textSecondary]}>
              {formatDate()}
            </Text>
            
            {/* Score display (only when completed) */}
            {dailyPlayed && dailyResult && (
              <View style={styles.dailyCompletedInfo}>
                <Text style={[styles.dailyCompletedScore, { color: background.accentColor }]}>{dailyResult.score}</Text>
                <Text style={[styles.dailyCompletedLabel, dynamicStyles.textSecondary]}>
                  Today's Score • {dailyResult.words.length} words
                </Text>
              </View>
            )}

            {/* Streak Stats */}
            <View style={styles.dailyStatPillRow}>
              <DailyStatPill
                label="Current streak"
                value={dailyChallenge?.dailyStreak || 0}
                icon={Flame}
                iconColor="#e85d04"
                highlight={true}
                secondaryText={background.secondaryText}
              />
              <DailyStatPill
                label="Best streak"
                value={dailyChallenge?.bestDailyStreak || 0}
                icon={Trophy}
                iconColor="#d4a017"
                secondaryText={background.secondaryText}
              />
            </View>

            {/* Play Button (only when not completed) */}
            {!dailyPlayed && (
              <TouchableOpacity 
                style={[styles.dailyButton, dynamicStyles.button, { borderWidth: 2 }]}
                onPress={startDailyChallenge}
              >
                <Text style={[styles.dailyButtonText, dynamicStyles.text]}>Play Today's Challenge</Text>
              </TouchableOpacity>
            )}
            {!dailyPlayed && (
              <Text style={[styles.dailyClockNote, dynamicStyles.textSecondary]}>{DAILY_CLOCK_NOTE}</Text>
            )}

            {/* View Results + Share (when completed) */}
            {dailyPlayed && (
              <View style={styles.dailyActionRow}>
                <TouchableOpacity
                  style={[styles.dailyActionButton, dynamicStyles.button, { borderWidth: 1.5 }]}
                  onPress={openDailyResultsModal}
                >
                  <Text style={[styles.dailyActionText, dynamicStyles.text]}>View Results</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.dailyShareIconButton, { borderColor: background.borderColor, backgroundColor: background.backgroundColor, borderWidth: 1.5 }]}
                  onPress={shareDailyFromMenu}
                >
                  <Share2 size={18} color={background.textColor} />
                </TouchableOpacity>
              </View>
            )}

            {/* Countdown Timer (only when completed) */}
            {dailyPlayed && (
              <View style={[styles.dailyCountdownContainer, background.isDark && { borderTopColor: 'rgba(255, 255, 255, 0.15)' }]}>
                <Text style={[styles.dailyCountdownLabel, dynamicStyles.textSecondary]}>
                  Next challenge in
                </Text>
                <Text style={[styles.dailyCountdownTime, dynamicStyles.text]}>
                  {countdownToNextDaily}
                </Text>
              </View>
            )}
          </View>

          <TodayLeaderboardCard gameId="wordsmith" />

          {/* Mode Selection */}
          {modeSelection === 'none' ? (
            // Step 1: Choose Mode
            <>
              <TouchableOpacity
                style={[styles.modeCard, dynamicStyles.card, { borderWidth: 2 }]}
                onPress={() => setModeSelection('blitz')}
                activeOpacity={0.7}
              >
                <Text style={[styles.modeCardTitle, dynamicStyles.text]}>Blitz Mode</Text>
                <Text style={[styles.modeCardSubtitle, dynamicStyles.textSecondary]}>30 seconds</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modeCard, dynamicStyles.card, { borderWidth: 2 }]}
                onPress={() => setModeSelection('standard')}
                activeOpacity={0.7}
              >
                <Text style={[styles.modeCardTitle, dynamicStyles.text]}>Standard Mode</Text>
                <Text style={[styles.modeCardSubtitle, dynamicStyles.textSecondary]}>60 seconds</Text>
              </TouchableOpacity>
            </>
          ) : (
            // Step 2: Choose Letter Count
            <View style={[styles.letterSelectCard, dynamicStyles.card, { borderWidth: 2 }]}>
              <Text style={[styles.letterSelectTitle, dynamicStyles.text]}>
                {modeSelection === 'blitz' ? 'Blitz Mode' : 'Standard Mode'}
              </Text>
              <Text style={[styles.letterSelectSubtitle, dynamicStyles.textSecondary]}>
                How many letters?
              </Text>
              
              <View style={styles.letterCountRow}>
                {[6, 7, 8].map((count) => (
                  <TouchableOpacity
                    key={count}
                    style={[styles.letterCountButton, dynamicStyles.button, { borderWidth: 2 }]}
                    onPress={() => {
                      startPracticeGame(modeSelection, count);
                      setModeSelection('none');
                    }}
                  >
                    <Text style={[styles.letterCountText, dynamicStyles.text]}>{count}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              
              <TouchableOpacity
                style={styles.backToModesButton}
                onPress={() => setModeSelection('none')}
              >
                <Text style={[styles.backToModesText, dynamicStyles.textSecondary]}>← Back</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* How to Play */}
          <Text style={[styles.sectionLabel, dynamicStyles.text, { marginTop: 24 }]}>How to Play</Text>
          <View style={[styles.rulesCard, dynamicStyles.card, { borderWidth: 1.5 }]}>
            {[
              'You are given a set of letters — form as many words as you can',
              'Words must be 3+ letters and use only the provided letters',
              'Each letter can only be used as many times as it appears',
              'Longer words score more points',
              'Race the clock — Blitz is 30s, Standard is 60s',
            ].map((rule, i) => (
              <View key={i} style={styles.ruleItem}>
                <Text style={[styles.ruleNumber, { color: background.accentColor }]}>{i + 1}</Text>
                <Text style={[styles.ruleText, dynamicStyles.textSecondary]}>{rule}</Text>
              </View>
            ))}
          </View>
          
          <View style={{ height: 40 }} />
        </ScrollView>

      {/* ===== CUSTOMIZE TAB ===== */}
      <View style={[styles.customizeContainer, { width }]}>
        <CustomizeScreen
          onBack={() => handleSegmentPress('play')}
          embedded
          onTileChange={refreshPlayerData}
          onPopupChange={setPanLocked}
          appBg={background.backgroundColor}
        />
      </View>

      {/* ===== STATS TAB ===== */}
      <ScrollView
        style={{ width, flex: 1 }}
        contentContainerStyle={styles.statsContainer}
        showsVerticalScrollIndicator={false}
      >
          
          {/* Daily Challenge Stats Section */}
          {dailyChallenge && dailyChallenge.dailyGamesPlayed > 0 && (
            <>
              <Text style={[styles.statsTitle, dynamicStyles.text]}>Daily Challenge Stats</Text>
              <View style={styles.statsGrid}>
                <StatsCard 
                  label="Dailies Played" 
                  value={dailyChallenge.dailyGamesPlayed.toString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Current Streak" 
                  value={`${dailyChallenge.dailyStreak} ${dailyChallenge.dailyStreak === 1 ? 'day' : 'days'}`}
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Best Streak" 
                  value={`${dailyChallenge.bestDailyStreak} ${dailyChallenge.bestDailyStreak === 1 ? 'day' : 'days'}`}
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Best Score" 
                  value={dailyChallenge.bestDailyScore.toString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Avg Score" 
                  value={getDailyAverageScore(dailyChallenge).toString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Best Words" 
                  value={dailyChallenge.bestDailyWords.toString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Avg Words" 
                  value={getDailyAverageWords(dailyChallenge).toString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
                <StatsCard 
                  label="Total Score" 
                  value={dailyChallenge.dailyTotalScore.toLocaleString()} 
                  textColor={background.textColor}
                  secondaryText={background.secondaryText}
                  cardColor={background.cardColor}
                  borderColor={background.borderColor}
                />
              </View>
            </>
          )}
          
          {/* Daily History Calendar */}
          {Object.keys(dailyHistory).length > 0 && (
            <>
              <Text style={[styles.statsTitle, dynamicStyles.text, { marginTop: 25 }]}>Daily History</Text>
              <DailyCalendar
                history={dailyHistory}
                accentColor={background.accentColor}
                textColor={background.textColor}
                secondaryTextColor={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
            </>
          )}

          {/* Standard & Blitz Stats Section */}
          <Text style={[styles.statsTitle, dynamicStyles.text, dailyChallenge && dailyChallenge.dailyGamesPlayed > 0 && { marginTop: 25 }]}>
            Standard & Blitz Stats
          </Text>
          
          {playerStats ? (
            <View style={styles.statsGrid}>
              <StatsCard 
                label="Games Played" 
                value={playerStats.gamesPlayed.toString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Total Score" 
                value={playerStats.totalScore.toLocaleString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="High Score" 
                value={playerStats.highScore.toString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Avg Score" 
                value={getAverageScore(playerStats).toString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Words Found" 
                value={playerStats.totalWordsFound.toString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Words/Game" 
                value={getWordsPerGame(playerStats).toString()} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Longest Word" 
                value={playerStats.longestWord.toUpperCase() || '-'} 
                wide
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Favorite Mode" 
                value={getFavoriteMode(playerStats)} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
              <StatsCard 
                label="Favorite Letters" 
                value={getFavoriteLetterCount(playerStats)} 
                textColor={background.textColor}
                secondaryText={background.secondaryText}
                cardColor={background.cardColor}
                borderColor={background.borderColor}
              />
            </View>
          ) : (
            <Text style={[styles.loadingText, dynamicStyles.textSecondary]}>Loading stats...</Text>
          )}
          
          {/* Achievements Section — unlocked first, then locked */}
          <Text style={[styles.statsTitle, dynamicStyles.text, { marginTop: 25 }]}>
            Achievements ({unlockedAchievements.length}/{ACHIEVEMENTS.length})
          </Text>

          {/* Unlocked */}
          {unlockedAchievements.length > 0 && (
            <View style={styles.achievementsGrid}>
              {ACHIEVEMENTS.filter(a => unlockedAchievements.some(u => u.id === a.id)).map((achievement) => (
                <View
                  key={achievement.id}
                  style={[styles.achievementCard, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
                >
                  <View style={styles.achievementEmoji}>
                    <AchievementIcon category={achievement.category} size={26} color={background.textColor} />
                  </View>
                  <Text style={[styles.achievementName, { color: background.textColor }]}>{achievement.name}</Text>
                  <Text style={[styles.achievementDesc, { color: background.secondaryText }]}>{achievement.description}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Divider */}
          {unlockedAchievements.length > 0 && unlockedAchievements.length < ACHIEVEMENTS.length && (
            <View style={styles.lockedDivider}>
              <View style={[styles.dividerLine, { backgroundColor: background.borderColor }]} />
              <Text style={[styles.dividerText, { color: background.secondaryText }]}>Locked</Text>
              <View style={[styles.dividerLine, { backgroundColor: background.borderColor }]} />
            </View>
          )}

          {/* Locked */}
          {ACHIEVEMENTS.filter(a => !unlockedAchievements.some(u => u.id === a.id)).length > 0 && (
            <View style={styles.achievementsGrid}>
              {ACHIEVEMENTS.filter(a => !unlockedAchievements.some(u => u.id === a.id)).map((achievement) => {
                const progress = getWordBuilderProgress(achievement.id, playerStats, dailyChallenge);
                return (
                  <View
                    key={achievement.id}
                    style={[styles.achievementCard, styles.achievementCardLocked, { backgroundColor: background.cardColor, borderColor: background.borderColor }]}
                  >
                    <View style={[styles.achievementEmoji, styles.achievementEmojiLocked]}>
                      <AchievementIcon category={achievement.category} size={26} color={background.textColor} />
                    </View>
                    <Text style={[styles.achievementName, styles.achievementTextLocked, { color: background.textColor }]}>{achievement.name}</Text>
                    <Text style={[styles.achievementDesc, styles.achievementTextLocked, { color: background.secondaryText }]}>{achievement.description}</Text>
                    {progress > 0 && (
                      <View style={[styles.progressTrack, background.isDark && { backgroundColor: 'rgba(255, 255, 255, 0.15)' }]}>
                        <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
          
          <View style={{ height: 40 }} />
        </ScrollView>

      </Animated.View>
      </View>

      {/* View Results, opened from the menu after the Daily is already
          complete. Routed through the same shared ResultsScreen every other
          game uses, driven by openDailyResultsModal's fresh storage read
          (dailyResultsView), never by live round state. */}
      {renderDailyResultsModal()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 5,
  },
  backToGamesButton: {
    flex: 1,
    alignItems: 'flex-start',
    padding: 8,
  },
  backToGamesText: {
    fontSize: 14,
    fontWeight: '500',
  },
  appTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  
  // Segment Switcher
  segmentSwitcher: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 999,
    padding: 4,
  },
  segmentButton: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
  },
  segmentButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  
  // Tab Strip
  tabStripWrapper: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'flex-start',
  },
  // flex:1 is required here. Without it, this row has no definite height for
  // its ScrollView children to stretch into, so content gets clipped by the
  // overflow:hidden wrapper before it reaches the true screen bottom.
  tabStrip: {
    flex: 1,
    width: width * 3,
    flexDirection: 'row',
    alignSelf: 'flex-start',
  },

  // Play Segment
  playContainer: {
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 40,
  },
  dailyCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
  },
  dailyTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
    textAlign: 'center',
  },
  dailySubtitle: {
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center',
  },
  dailyButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  dailyButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  dailyClockNote: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  dailyCompletedInfo: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  dailyCompletedScore: {
    fontSize: 48,
    fontWeight: 'bold',
    color: COLORS.accent,
  },
  dailyCompletedLabel: {
    fontSize: 14,
    marginTop: 4,
  },
  // Daily Stat Pills (streak display)
  dailyStatPillRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 16,
  },
  dailyStatPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#f3e7d7',
    minWidth: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyStatPillHighlight: {
    backgroundColor: 'rgba(78, 204, 163, 0.15)',
  },
  dailyStatPillLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  dailyStatPillValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dailyStatPillValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2c2416',
    textAlign: 'center',
  },
  // Daily action row (View Results + Share)
  dailyActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  dailyActionButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dailyActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  dailyShareIconButton: {
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Countdown Timer
  dailyCountdownContainer: {
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.1)',
  },
  dailyCountdownLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  dailyCountdownTime: {
    fontSize: 20,
    fontWeight: '600',
  },
  // Mode Selection Cards
  modeCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    alignItems: 'center',
  },
  sectionLabel: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  rulesCard: {
    borderRadius: 14,
    padding: 16,
    marginBottom: 8,
  },
  ruleItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  ruleNumber: {
    fontSize: 15,
    fontWeight: '800',
    width: 22,
    marginTop: 1,
  },
  ruleText: {
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
    modeCardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  modeCardSubtitle: {
    fontSize: 14,
  },
  
  // Letter Count Selection
  letterSelectCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    alignItems: 'center',
  },
  letterSelectTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  letterSelectSubtitle: {
    fontSize: 14,
    marginBottom: 16,
  },
  letterCountRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 16,
  },
  letterCountButton: {
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 28,
    minWidth: 80,
    alignItems: 'center',
  },
  letterCountText: {
    fontSize: 18,
    fontWeight: '600',
  },
  backToModesButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  backToModesText: {
    fontSize: 14,
  },
  
  // Customize Segment
  customizeContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  
  // Stats Segment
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
  statsCardWide: {
    width: '100%',
  },
  statsValue: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
    textAlign: 'center',
  },
  statsLabel: {
    fontSize: 12,
    textAlign: 'center',
  },
  loadingText: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 20,
  },
  
  // Achievements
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
  achievementEmoji: {
    fontSize: 32,
    marginBottom: 6,
  },
  achievementEmojiLocked: {
    opacity: 0.5,
  },
  achievementName: {
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 2,
  },
  achievementDesc: {
    fontSize: 11,
    textAlign: 'center',
  },
  progressTrack: {
    marginTop: 8,
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0,0,0,0.1)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#22c55e',
  },

  // Gameplay
  gameplayContainer: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  backButton: {
    fontSize: 16,
    fontWeight: '500',
  },
  timer: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  timerWarning: {
    color: COLORS.danger,
  },
  scoreText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.accent,
  },
  message: {
    fontSize: 16,
    marginBottom: 15,
    height: 20,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  wordDisplay: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginBottom: 12,
    minWidth: 240,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentWord: {
    fontSize: 36,
    fontWeight: 'bold',
    letterSpacing: 6,
  },
  currentWordPlaceholder: {
    fontSize: 36,
    fontWeight: 'bold',
    letterSpacing: 6,
    opacity: 0.3,
  },
  letterGrid: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    marginTop: 6,
  },
  letterRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 14,
  },
  clearButton: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 44,
    paddingVertical: 16,
    borderRadius: 30,
    minWidth: 120,
    alignItems: 'center',
  },
  submitButton: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 44,
    paddingVertical: 16,
    borderRadius: 30,
    minWidth: 120,
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    marginBottom: 12,
    borderWidth: 1.5,
    minWidth: 130,
  },
  refreshButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  // Found words — fixed height so nothing shifts when words are added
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
  foundWordBadgeSmall: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(78,204,163,0.15)',
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  foundWordTextSmall: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.accent,
  },

  // Game Over Screen
  wordListRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingVertical: 4,
  },
  wordListWord: { fontSize: 14, fontWeight: '700' },
  wordListPoints: { fontSize: 13, fontWeight: '600' },
  // Results screen -- progress ring signature card
  ringCard: { marginTop: 16, alignItems: 'center' },
  ringWrap: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontSize: 36, fontWeight: '900' },
  ringLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 2 },
  ringStatsRow: { flexDirection: 'row', gap: 8, marginTop: 16, alignSelf: 'stretch' },
  ringStatFlex: { flex: 1 },
  // Results card (Wordle-style)

  achievementCardLocked: { opacity: 0.5 },
  achievementTextLocked: { opacity: 0.7 },
  lockedDivider: { flexDirection: 'row', alignItems: 'center', marginVertical: 20 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { marginHorizontal: 15, fontSize: 14, fontWeight: '500' },
});
