// The Sudoku play screen (SUDOKU_PLAN.md 7). Header: back on the left; How
// to Play, Settings and the three-dot menu (Hint, Check, Reveal Solution)
// on the right. Under it, centred: the level and the clock (tap to pause;
// the pause panel hides the board). Then the board, a hint line, the
// Pen | Pencil switch with Undo, the number pad (two rows of five, the last
// key erases) and the Auto Pencil checkbox (Easy and the daily). Fits a
// 375x667 iPhone SE with no scrolling: the board takes whatever height is
// left, and on taller phones the whole block is centred.
//
// Every action is a pure function from engine/game.ts; this screen keeps the
// state, saves it (debounced 300 ms, and at once when the app goes to the
// background or the screen closes), and turns events into haptics and
// ripples. The solve stops the clock, ripples the board, then opens the
// results.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../shared/ThemeContext';
import { HapticManager } from '../../shared/HapticManager';
import { MotionPreference } from '../../shared/motionPreference';
import { usePausingStopwatch } from '../../shared/usePausingStopwatch';
import { formatClock } from '../../shared/leaderboards/boards';
import { withOpacity } from '../../shared/ResultsScreen';
import { SUDOKU_INK } from '../../shared/gameColors';
import { acceptsPlayInput, createFinishLatch, showPausePanel } from '../../shared/playSession';
import { digitCounts } from '../engine/board';
import {
  ActionEvents,
  ActionResult,
  GameContext,
  GameState,
  applyHint,
  check,
  enterDigit,
  erase,
  flagExistingMistakes,
  newGame,
  reveal,
  setAutoCandidates,
  toggleNote,
  totalAssists,
  undo,
  wrongCells,
} from '../engine/game';
import { findHint } from '../engine/hints';
import { Puzzle, PuzzleId, buildPuzzle, cleanPuzzleId } from '../engine/puzzle';
import { finalSeconds as computeFinal } from '../engine/scoring';
import { SudokuBoard, SudokuBoardHandle, boardColors } from '../components/SudokuBoard';
import { NumberPad } from '../components/NumberPad';
import { SudokuResults } from '../components/SudokuResults';
import { SudokuHowToPlay } from '../components/SudokuHowToPlay';
import {
  DEFAULT_SETTINGS,
  FinishedGame,
  GameResult,
  SavedGame,
  SudokuMode,
  SudokuSettings,
  SudokuStats,
  loadSettings,
  loadStats,
  saveGame,
  saveSettings,
} from '../utils/storage';
import { finishDaily, finishQuickPlay } from '../utils/finish';
import { LEVEL_LABELS } from '../utils/share';

interface Props {
  mode: SudokuMode;
  dateISO?: string;
  puzzleId: PuzzleId;
  /** A saved game to resume (or a finished daily to view). */
  initial: SavedGame | null;
  onExit: () => void;
  onResultsMainMenu: () => void;
  onPlayAgain?: () => void;
  /** Called once when the game ends (solved or revealed) in this session. */
  onFinished?: () => void;
}

const MISTAKE = {
  light: '#D92D20',
  dark: '#FF6B6B',
  cbLight: '#1D63D8',
  cbDark: '#6CA8FF',
};

export function SudokuPlayScreen(props: Props) {
  const { mode, dateISO, puzzleId } = props;
  const { background, colorBlindMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const puzzle: Puzzle = useMemo(() => buildPuzzle(puzzleId), [puzzleId]);
  const ctx: GameContext = useMemo(() => ({ givens: puzzle.givens, solution: puzzle.solution }), [puzzle]);
  const level = puzzleId.level;
  const autoAllowed = level === 'easy' || mode === 'daily';

  const [game, setGame] = useState<GameState>(() => props.initial?.state ?? newGame(ctx));
  const [finished, setFinished] = useState<FinishedGame | null>(props.initial?.finished ?? null);
  const [selected, setSelected] = useState<number | null>(null);
  /** Pencil (notes) is on; off is Pen (answers). */
  const [pencil, setPencil] = useState(false);
  const [settings, setSettings] = useState<SudokuSettings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(props.initial?.elapsed ?? 0);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [resultsVisible, setResultsVisible] = useState(!!props.initial?.finished);
  const [stats, setStats] = useState<SudokuStats | null>(null);
  const [previousBest, setPreviousBest] = useState<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState(MotionPreference.isReduceMotionActive());

  const boardRef = useRef<SudokuBoardHandle>(null);
  const stopwatch = usePausingStopwatch();
  const startedAt = useRef(props.initial?.startedAt ?? Date.now());
  const gameRef = useRef(game);
  gameRef.current = game;
  const finishedRef = useRef(finished);
  finishedRef.current = finished;
  // Set the moment the game ends, before React re-renders, so the game can
  // only finish once and no tap after the solve changes the board.
  const finishLatch = useRef(createFinishLatch(!!props.initial?.finished)).current;

  useEffect(() => MotionPreference.subscribe(() => setReduceMotion(MotionPreference.isReduceMotionActive())), []);

  useEffect(() => {
    loadSettings().then(setSettings);
    if (props.initial?.finished) loadStats().then(setStats);
  }, [props.initial]);

  // ── Clock ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (finished) return;
    stopwatch.start(props.initial?.elapsed ?? 0);
    const t = setInterval(() => setElapsed(stopwatch.read()), 500);
    return () => {
      clearInterval(t);
      stopwatch.stop();
    };
    // Start once per game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback(() => {
    if (finishedRef.current) return;
    setElapsed(stopwatch.stop());
    setPaused(true);
  }, [stopwatch]);

  const resume = useCallback(() => {
    stopwatch.start(elapsed);
    setPaused(false);
  }, [stopwatch, elapsed]);

  // Opening the menu, Settings or How to Play pauses like tapping the timer
  // (plan 7.5), and closing it resumes, unless the player had already
  // paused. The Reveal confirm keeps the game paused until it closes.
  const pausedByMenu = useRef(false);
  const pauseForOverlay = useCallback(() => {
    if (!paused && !finishedRef.current) {
      pause();
      pausedByMenu.current = true;
    }
  }, [paused, pause]);
  const openMenu = useCallback(() => {
    pauseForOverlay();
    setMenuOpen(true);
  }, [pauseForOverlay]);
  const resumeFromMenu = useCallback(() => {
    if (pausedByMenu.current && !finishedRef.current) resume();
    pausedByMenu.current = false;
  }, [resume]);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    resumeFromMenu();
  }, [resumeFromMenu]);

  // ── Saving ───────────────────────────────────────────────────────────────
  const snapshot = useCallback(
    (): SavedGame => ({
      v: 1,
      mode,
      dateISO,
      id: cleanPuzzleId(puzzleId),
      state: gameRef.current,
      elapsed: finishedRef.current ? finishedRef.current.clockSeconds : stopwatch.read(),
      startedAt: startedAt.current,
      finished: finishedRef.current ?? undefined,
    }),
    [mode, dateISO, puzzleId, stopwatch],
  );

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSoon = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      saveGame(snapshot());
    }, 300);
  }, [snapshot]);
  const saveNow = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    saveGame(snapshot());
  }, [snapshot]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') saveNow();
    });
    return () => {
      sub.remove();
      saveNow();
    };
  }, [saveNow]);

  // ── Finishing ────────────────────────────────────────────────────────────
  /** Ends the game once: false if it had already ended. */
  const finish = useCallback(
    (state: GameState, solved: boolean): boolean => {
      if (!finishLatch.claim()) return false;
      const clock = stopwatch.stop();
      setElapsed(clock);
      const assists = totalAssists(state.assists);
      const final = solved ? computeFinal(clock, assists) : null;
      const done: FinishedGame = {
        solved,
        clockSeconds: clock,
        finalSeconds: final,
        assists,
        finishedAt: Date.now(),
      };
      setFinished(done);
      finishedRef.current = done;
      // A finished game is never paused: Reveal Solution from the menu must
      // not leave the Paused panel over the board.
      setPaused(false);
      pausedByMenu.current = false;
      setSelected(null);
      setMessage(null);
      saveNow();
      props.onFinished?.();
      const result: GameResult = {
        mode,
        level,
        dateISO,
        solved,
        clockSeconds: clock,
        finalSeconds: final,
        assists,
        autoCandidates: state.usedAutoCandidates,
        digitsPlaced: state.digitsPlaced,
        notesWritten: state.notesWritten,
        unitsCompleted: state.unitsCompleted,
      };
      (mode === 'daily' ? finishDaily(result) : finishQuickPlay(result))
        .then((out) => {
          const lv = mode === 'daily' ? out.before.daily.levels[level] : out.before.quickplay.levels[level];
          setPreviousBest(lv.bestTime);
          setStats(out.after);
        })
        .catch((e) => console.warn('sudoku: could not record the finished game', e));
      return true;
    },
    // props.onFinished is read when the game ends; it does not need to recreate finish.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finishLatch, stopwatch, saveNow, mode, level, dateISO],
  );

  const playSolve = useCallback(
    async (from: number) => {
      HapticManager.sudoku.solve();
      boardRef.current?.rippleAll(from);
      // Straight from the completion ripple to the results.
      setTimeout(() => setResultsVisible(true), reduceMotion ? 300 : 900);
    },
    [reduceMotion],
  );

  // ── Applying actions ─────────────────────────────────────────────────────
  const apply = useCallback(
    (r: ActionResult, cell: number | null) => {
      if (!r.events.changed) return;
      setGame(r.state);
      gameRef.current = r.state;
      saveSoon();
      react(r.events, cell);
      if (r.events.solved && finish(r.state, true)) playSolve(cell ?? 40);
    },
    [saveSoon, finish, playSolve],
  );

  function react(e: ActionEvents, cell: number | null) {
    if (e.solved) return;
    if (e.mistakeFlagged) HapticManager.sudoku.mistakeShown();
    else if (e.completedUnits.length) HapticManager.sudoku.unitComplete();
    else if (e.digitDone) HapticManager.sudoku.digitComplete();
    if (e.completedUnits.length && cell !== null) boardRef.current?.ripple(e.completedUnits, cell);
  }

  const engineSettings = useMemo(
    () => ({
      autoRemoveNotes: settings.autoRemoveNotes,
      highlightMistakes: settings.highlightMistakes,
    }),
    [settings.autoRemoveNotes, settings.highlightMistakes],
  );

  const locked = !acceptsPlayInput({ paused, finishedState: !!finished, finishedNow: finishLatch.done });
  /** The Paused panel, and the hidden board, only while playing. */
  const pausedView = showPausePanel(paused, !!finished || finishLatch.done);

  const onDigit = useCallback(
    (d: number) => {
      if (locked || selected === null || ctx.givens[selected]) return;
      setMessage(null);
      if (pencil) {
        // Pencil only writes notes; a square with an answer takes none.
        if (gameRef.current.values[selected]) return;
        HapticManager.sudoku.note();
        apply(toggleNote(gameRef.current, ctx, selected, d), selected);
      } else {
        const r = enterDigit(gameRef.current, ctx, engineSettings, selected, d);
        if (r.events.placed) HapticManager.sudoku.place();
        apply(r, selected);
      }
    },
    [locked, selected, pencil, ctx, engineSettings, apply],
  );

  const onLongDigit = useCallback(
    (d: number) => {
      if (locked || selected === null || ctx.givens[selected] || gameRef.current.values[selected]) return;
      HapticManager.sudoku.note();
      apply(toggleNote(gameRef.current, ctx, selected, d), selected);
    },
    [locked, selected, ctx, apply],
  );

  const onErase = () => {
    if (locked || selected === null) return;
    HapticManager.sudoku.erase();
    apply(erase(gameRef.current, ctx, selected), selected);
  };

  const onUndo = () => {
    if (locked) return;
    HapticManager.sudoku.erase();
    apply(undo(gameRef.current), null);
  };

  // Hint and Check run from the menu, which paused the game: they close it
  // (resuming the clock) and act, so they check only for a finished game.
  const onHint = () => {
    closeMenu();
    if (finishedRef.current || finishLatch.done) return;
    const h = findHint(gameRef.current.values, ctx.givens, ctx.solution, selected);
    if (!h) return;
    HapticManager.sudoku.hint();
    setSelected(h.cell);
    setMessage(h.message);
    apply(applyHint(gameRef.current, ctx, engineSettings, h), h.cell);
  };

  const onAuto = () => {
    if (locked) return;
    HapticManager.sudoku.note();
    apply(setAutoCandidates(gameRef.current, !gameRef.current.autoCandidates), null);
  };

  const onCheck = () => {
    closeMenu();
    if (finishedRef.current || finishLatch.done) return;
    const r = check(gameRef.current, ctx);
    apply(r, null);
    const n = r.state.checkMarks.length;
    if (n) HapticManager.sudoku.mistakeShown();
    setMessage(n === 0 ? 'Everything so far is right.' : n === 1 ? '1 square is wrong.' : `${n} squares are wrong.`);
  };

  const onReveal = () => {
    setMenuOpen(false);
    if (finishedRef.current || finishLatch.done) return;
    Alert.alert(
      'Reveal the solution?',
      mode === 'daily'
        ? 'This ends today’s puzzle. It still counts for your streak, but your time is not ranked.'
        : 'This ends the game. It is not counted as a solve.',
      [
        { text: 'Keep playing', style: 'cancel', onPress: resumeFromMenu },
        {
          text: 'Reveal',
          style: 'destructive',
          onPress: () => {
            pausedByMenu.current = false;
            // Checked first, so the board is only revealed for a game still in play.
            if (finishLatch.done) return;
            const s = reveal(gameRef.current, ctx);
            setGame(s);
            gameRef.current = s;
            finish(s, false);
            setTimeout(() => setResultsVisible(true), 900);
          },
        },
      ],
    );
  };

  const changeSetting = (key: keyof SudokuSettings, value: boolean) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
    if (key === 'highlightMistakes' && value && !finished) {
      apply(flagExistingMistakes(gameRef.current, ctx), null);
    }
  };

  // ── Layout ───────────────────────────────────────────────────────────────
  const counts = useMemo(() => digitCounts(game.values), [game.values]);
  const mistakes = useMemo(() => {
    const s = new Set<number>(game.checkMarks);
    if (settings.highlightMistakes && !finished) for (const i of wrongCells(game, ctx)) s.add(i);
    return s;
  }, [game, ctx, settings.highlightMistakes, finished]);

  const wrongColor = background.isDark
    ? colorBlindMode
      ? MISTAKE.cbDark
      : MISTAKE.dark
    : colorBlindMode
      ? MISTAKE.cbLight
      : MISTAKE.light;
  const colors = useMemo(() => boardColors(background, wrongColor), [background, wrongColor]);
  const keyColor = background.isDark ? 'rgba(255, 255, 255, 0.08)' : background.cardColor;
  const keyBorder = withOpacity(background.textColor, 0.15);
  const ink = background.isDark ? SUDOKU_INK.dark : SUDOKU_INK.light;
  const onInk = background.isDark ? SUDOKU_INK.light : SUDOKU_INK.dark;

  // Everything but the board has a fixed height; the board gets the rest,
  // up to the screen width. The Auto Pencil row is only there when allowed.
  const showAuto = autoAllowed && !finished;
  // Short screens (an iPhone SE is 667) get shorter keys, so the board gets the space.
  const keyHeight = height < 700 ? KEY_H_SHORT : KEY_H;
  const chrome =
    insets.top +
    Math.max(insets.bottom, 8) +
    HEADER_H +
    INFO_H +
    BOARD_GAP +
    MESSAGE_H +
    CONTROLS_H +
    CONTROLS_GAP +
    (keyHeight * 2 + 6) +
    (showAuto ? AUTO_H : 0) +
    BOTTOM_GAP;
  const boardSize = Math.floor(Math.min(width - 16, 520, height - chrome));
  const padWidth = Math.min(width - 16, Math.max(boardSize, 340));

  const assists = totalAssists(game.assists);
  const text = background.textColor;
  const sub = background.secondaryText;

  const exit = () => {
    saveNow();
    props.onExit();
  };

  const openSettings = () => {
    pauseForOverlay();
    setSettingsOpen(true);
  };
  const closeSettings = () => {
    setSettingsOpen(false);
    resumeFromMenu();
  };
  const openHelp = () => {
    pauseForOverlay();
    setHelpOpen(true);
  };
  const closeHelp = () => {
    setHelpOpen(false);
    resumeFromMenu();
  };

  const clock = formatClock(finished ? finished.clockSeconds : elapsed);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: background.backgroundColor,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <HeaderButton icon="chevron-back" size={26} label="Back" color={text} onPress={exit} />
        <View style={{ flex: 1 }} />
        <HeaderButton icon="help-circle-outline" label="How to Play" color={text} onPress={openHelp} />
        <HeaderButton icon="settings-outline" label="Settings" color={text} onPress={openSettings} />
        <HeaderButton
          icon="ellipsis-horizontal"
          label="More: Hint, Check, Reveal Solution"
          color={text}
          onPress={openMenu}
          disabled={!!finished}
        />
      </View>

      <View style={styles.middle}>
        {/* Level and clock, centred above the board */}
        <View style={styles.info}>
          <Text style={[styles.levelText, { color: text }]}>
            {mode === 'daily' ? `Daily · ${LEVEL_LABELS[level]}` : LEVEL_LABELS[level]}
          </Text>
          <Pressable
            onPress={paused ? resume : pause}
            disabled={!!finished}
            hitSlop={10}
            style={styles.timerWrap}
            accessibilityRole="button"
            accessibilityLabel={`Time ${clock}${finished ? '' : paused ? ', paused, tap to resume' : ', tap to pause'}`}
          >
            {settings.showTimer || finished ? (
              <Text style={[styles.timer, { color: text }]}>{clock}</Text>
            ) : null}
            {!finished && <Ionicons name={paused ? 'play' : 'pause'} size={15} color={sub} />}
          </Pressable>
          {assists > 0 && !finished && (
            <Text
              style={[styles.assists, { color: sub }]}
              accessibilityLabel={`${assists} hints used, 30 seconds each`}
            >
              +{assists * 30}s
            </Text>
          )}
        </View>

        {/* Board */}
        <View style={styles.boardWrap}>
          <SudokuBoard
            ref={boardRef}
            size={boardSize}
            values={game.values}
            givens={ctx.givens}
            notes={game.notes}
            selected={selected}
            mistakes={mistakes}
            highlightSame={settings.highlightSameNumbers}
            reduceMotion={reduceMotion}
            hidden={pausedView}
            colors={colors}
            onCellPress={(i) => !locked && (setSelected(i === selected ? null : i), setMessage(null))}
          />
          {pausedView && (
            <View
              style={[
                styles.pausePanel,
                {
                  width: boardSize,
                  height: boardSize,
                  backgroundColor: background.cardColor,
                },
              ]}
            >
              <Text style={[styles.pauseTitle, { color: text }]}>Paused</Text>
              <Text style={[styles.pauseTime, { color: sub }]}>{formatClock(elapsed)}</Text>
              <Pressable
                onPress={resume}
                style={[styles.bigButton, { backgroundColor: text }]}
                accessibilityRole="button"
              >
                <Text style={[styles.bigButtonText, { color: background.backgroundColor }]}>Resume</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Hint line */}
        <View style={styles.messageLine}>
          {!finished && message ? (
            <Text style={[styles.message, { color: text }]} numberOfLines={2} accessibilityLiveRegion="polite">
              {message}
            </Text>
          ) : null}
        </View>

        {finished ? (
          <View style={styles.endRow}>
            <Pressable
              onPress={() => setResultsVisible(true)}
              style={[styles.bigButton, { backgroundColor: text }]}
              accessibilityRole="button"
            >
              <Text style={[styles.bigButtonText, { color: background.backgroundColor }]}>View Results</Text>
            </Pressable>
            {mode === 'quickplay' && props.onPlayAgain && (
              <Pressable
                onPress={props.onPlayAgain}
                style={[styles.bigButton, styles.ghostButton, { borderColor: keyBorder }]}
                accessibilityRole="button"
              >
                <Text style={[styles.bigButtonText, { color: text }]}>New Game</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
            {/* Pen | Pencil, and Undo */}
            <View style={[styles.controls, { width: padWidth }]}>
              <View
                style={[styles.switch, { borderColor: ink }]}
                accessibilityRole="radiogroup"
                accessibilityLabel="Entry mode"
              >
                {(['Pen', 'Pencil'] as const).map((side) => {
                  const on = side === 'Pencil' ? pencil : !pencil;
                  return (
                    <Pressable
                      key={side}
                      onPress={() => {
                        if (on || locked) return;
                        HapticManager.sudoku.note();
                        setPencil(side === 'Pencil');
                      }}
                      disabled={locked}
                      style={[styles.switchSide, on && { backgroundColor: ink }, locked && { opacity: 0.5 }]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on, disabled: locked }}
                      accessibilityLabel={side}
                      accessibilityHint={side === 'Pen' ? 'Numbers go in as answers' : 'Numbers go in as notes'}
                    >
                      <Text style={[styles.switchText, { color: on ? onInk : ink }]}>{side}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                onPress={onUndo}
                disabled={!game.undo.length || locked}
                style={({ pressed }) => [
                  styles.undo,
                  { backgroundColor: keyColor, borderColor: keyBorder },
                  { opacity: !game.undo.length || locked ? 0.35 : pressed ? 0.6 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Undo"
                accessibilityState={{ disabled: !game.undo.length || locked }}
              >
                <Ionicons name="arrow-undo" size={17} color={text} />
                <Text style={[styles.undoText, { color: text }]}>Undo</Text>
              </Pressable>
            </View>

            <NumberPad
              keyHeight={keyHeight}
              width={padWidth}
              counts={counts}
              pencil={pencil}
              disabled={locked}
              paused={paused}
              textColor={text}
              keyColor={keyColor}
              borderColor={keyBorder}
              reduceMotion={reduceMotion}
              onDigit={onDigit}
              onLongDigit={onLongDigit}
              onErase={onErase}
            />

            {showAuto && (
              <View style={styles.autoRow}>
                <Pressable
                  onPress={onAuto}
                  disabled={locked}
                  hitSlop={8}
                  style={[styles.autoPress, locked && { opacity: 0.5 }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: game.autoCandidates, disabled: locked }}
                  accessibilityLabel="Auto Pencil"
                  accessibilityHint="Fills in and updates the notes in every empty square"
                >
                  <View
                    style={[
                      styles.checkbox,
                      { borderColor: ink },
                      game.autoCandidates && { backgroundColor: ink },
                    ]}
                  >
                    {game.autoCandidates && <Ionicons name="checkmark" size={15} color={onInk} />}
                  </View>
                  <Text style={[styles.autoText, { color: text }]}>Auto Pencil</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </View>

      {/* Three-dot menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={closeMenu}>
        <Pressable style={styles.scrim} onPress={closeMenu} accessibilityLabel="Close menu">
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: background.cardColor,
                paddingBottom: insets.bottom + 12,
              },
            ]}
          >
            <MenuRow
              icon="bulb-outline"
              label="Hint"
              note="Fills one square and says why, adds 30 seconds"
              color={text}
              sub={sub}
              onPress={onHint}
            />
            <MenuRow
              icon="checkmark-done-outline"
              label="Check"
              note="Marks wrong squares, adds 30 seconds"
              color={text}
              sub={sub}
              onPress={onCheck}
            />
            <MenuRow
              icon="eye-outline"
              label="Reveal Solution"
              note="Ends the game"
              color={text}
              sub={sub}
              onPress={onReveal}
            />
          </View>
        </Pressable>
      </Modal>

      <SudokuHowToPlay visible={helpOpen} onClose={closeHelp} />

      {/* Settings */}
      <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={closeSettings}>
        <View style={styles.scrim}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: background.cardColor,
                paddingBottom: insets.bottom + 12,
              },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: text }]}>Settings</Text>
              <Pressable onPress={closeSettings} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={[styles.sheetDone, { color: text }]}>Done</Text>
              </Pressable>
            </View>
            <SettingRow
              label="Highlight Mistakes"
              note="Shows wrong numbers. Each one adds 30 seconds."
              value={settings.highlightMistakes}
              onChange={(v) => changeSetting('highlightMistakes', v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Auto-remove Notes"
              note="Placing a number clears it from notes nearby."
              value={settings.autoRemoveNotes}
              onChange={(v) => changeSetting('autoRemoveNotes', v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Highlight Same Numbers"
              value={settings.highlightSameNumbers}
              onChange={(v) => changeSetting('highlightSameNumbers', v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Show Timer"
              value={settings.showTimer}
              onChange={(v) => changeSetting('showTimer', v)}
              color={text}
              sub={sub}
            />
          </View>
        </View>
      </Modal>

      {finished && (
        <SudokuResults
          visible={resultsVisible}
          mode={mode}
          dateISO={dateISO}
          level={level}
          solved={finished.solved}
          clockSeconds={finished.clockSeconds}
          finalSeconds={finished.finalSeconds}
          assists={finished.assists}
          values={game.values}
          givens={ctx.givens}
          autoCandidates={game.usedAutoCandidates}
          stats={stats}
          previousBest={previousBest}
          onClose={() => setResultsVisible(false)}
          onMainMenu={props.onResultsMainMenu}
          onPlayAgain={props.onPlayAgain}
        />
      )}
    </View>
  );
}

function HeaderButton(p: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  color: string;
  onPress: () => void;
  size?: number;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.headerButton, { opacity: p.disabled ? 0.35 : pressed ? 0.6 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityState={{ disabled: p.disabled }}
    >
      <Ionicons name={p.icon} size={p.size ?? 24} color={p.color} />
    </Pressable>
  );
}

function MenuRow(p: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  note?: string;
  color: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      <Ionicons name={p.icon} size={22} color={p.color} style={{ width: 32 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuLabel, { color: p.color }]}>{p.label}</Text>
        {p.note ? <Text style={[styles.menuNote, { color: p.sub }]}>{p.note}</Text> : null}
      </View>
    </Pressable>
  );
}

function SettingRow(p: {
  label: string;
  note?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  color: string;
  sub: string;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={[styles.menuLabel, { color: p.color }]}>{p.label}</Text>
        {p.note ? <Text style={[styles.menuNote, { color: p.sub }]}>{p.note}</Text> : null}
      </View>
      <Switch value={p.value} onValueChange={p.onChange} accessibilityLabel={p.label} />
    </View>
  );
}

// Fixed heights, in points, that the board's size is worked out from.
const HEADER_H = 44;
const INFO_H = 30;
const BOARD_GAP = 4;
const MESSAGE_H = 30;
const CONTROLS_H = 40;
const CONTROLS_GAP = 10;
const KEY_H = 58;
const KEY_H_SHORT = 50;
const AUTO_H = 40;
const BOTTOM_GAP = 6;

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  header: {
    height: HEADER_H,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  // Everything under the header, centred in the height it has.
  middle: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', paddingBottom: BOTTOM_GAP },
  info: {
    height: INFO_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: BOARD_GAP,
  },
  levelText: { fontSize: 16, fontWeight: '700' },
  timerWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timer: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  assists: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boardWrap: { alignItems: 'center', justifyContent: 'center' },
  pausePanel: {
    position: 'absolute',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseTitle: { fontSize: 24, fontWeight: '800' },
  pauseTime: {
    fontSize: 16,
    marginTop: 4,
    marginBottom: 20,
    fontVariant: ['tabular-nums'],
  },
  messageLine: { height: MESSAGE_H, justifyContent: 'center', paddingHorizontal: 16 },
  message: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  controls: {
    height: CONTROLS_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: CONTROLS_GAP,
  },
  switch: {
    height: CONTROLS_H,
    flexDirection: 'row',
    borderWidth: 1.5,
    borderRadius: 10,
    overflow: 'hidden',
  },
  switchSide: {
    width: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: { fontSize: 15, fontWeight: '700' },
  undo: {
    height: CONTROLS_H,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  undoText: { fontSize: 15, fontWeight: '600' },
  autoRow: { height: AUTO_H, alignItems: 'center', justifyContent: 'flex-end' },
  autoPress: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoText: { fontSize: 15, fontWeight: '600' },
  endRow: { flexDirection: 'row', gap: 12, marginTop: 8, marginBottom: 24 },
  bigButton: {
    height: 48,
    paddingHorizontal: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostButton: { backgroundColor: 'transparent', borderWidth: 1.5 },
  bigButtonText: { fontSize: 16, fontWeight: '800' },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 12,
    paddingHorizontal: 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  sheetDone: { fontSize: 16, fontWeight: '700' },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  menuLabel: { fontSize: 16, fontWeight: '600' },
  menuNote: { fontSize: 12, marginTop: 2 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
});
