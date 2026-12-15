// The Sudoku play screen (SUDOKU_PLAN.md 7): header with the level and the
// clock (tap to pause; the pause panel hides the board), the board, a hint
// line, the tool row and the number pad. Fits a 375x667 iPhone SE with no
// scrolling: the board takes whatever height is left.
//
// Every action is a pure function from engine/game.ts; this screen keeps the
// state, saves it (debounced 300 ms, and at once when the app goes to the
// background or the screen closes), and turns events into haptics and
// ripples. The solve stops the clock, ripples the board, flips every cell to
// its letter, lifts row 5 (the word), then opens the results.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../shared/ThemeContext";
import { HapticManager } from "../../shared/HapticManager";
import { MotionPreference } from "../../shared/motionPreference";
import { usePausingStopwatch } from "../../shared/usePausingStopwatch";
import { formatClock } from "../../shared/leaderboards/boards";
import { withOpacity } from "../../shared/ResultsScreen";
import { digitCounts } from "../engine/board";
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
} from "../engine/game";
import { findHint } from "../engine/hints";
import { Puzzle, PuzzleId, buildPuzzle } from "../engine/puzzle";
import { finalSeconds as computeFinal } from "../engine/scoring";
import {
  SudokuBoard,
  SudokuBoardHandle,
  boardColors,
} from "../components/SudokuBoard";
import { NumberPad } from "../components/NumberPad";
import { SudokuResults } from "../components/SudokuResults";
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
} from "../utils/storage";
import { finishDaily, finishQuickPlay } from "../utils/finish";
import { LEVEL_LABELS } from "../utils/share";

interface Props {
  mode: SudokuMode;
  dateISO?: string;
  puzzleId: PuzzleId;
  /** A saved game to resume (or a finished daily to view). */
  initial: SavedGame | null;
  onExit: () => void;
  onResultsMainMenu: () => void;
  onPlayAgain?: () => void;
}

const MISTAKE = {
  light: "#D92D20",
  dark: "#FF6B6B",
  cbLight: "#1D63D8",
  cbDark: "#6CA8FF",
};

export function SudokuPlayScreen(props: Props) {
  const { mode, dateISO, puzzleId } = props;
  const { background, colorBlindMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const puzzle: Puzzle = useMemo(() => buildPuzzle(puzzleId), [puzzleId]);
  const ctx: GameContext = useMemo(
    () => ({ givens: puzzle.givens, solution: puzzle.solution }),
    [puzzle],
  );
  const level = puzzleId.level;
  const autoAllowed = level === "easy" || mode === "daily";

  const [game, setGame] = useState<GameState>(
    () => props.initial?.state ?? newGame(ctx),
  );
  const [finished, setFinished] = useState<FinishedGame | null>(
    props.initial?.finished ?? null,
  );
  const [spotted, setSpotted] = useState(props.initial?.spotted ?? false);
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [settings, setSettings] = useState<SudokuSettings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(props.initial?.elapsed ?? 0);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showLetters, setShowLetters] = useState(!!props.initial?.finished);
  const [wordLifted, setWordLifted] = useState(!!props.initial?.finished);
  const [resultsVisible, setResultsVisible] = useState(
    !!props.initial?.finished,
  );
  const [stats, setStats] = useState<SudokuStats | null>(null);
  const [previousBest, setPreviousBest] = useState<number | null>(null);
  const [guess, setGuess] = useState("");
  const [guessOpen, setGuessOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    MotionPreference.isReduceMotionActive(),
  );

  const boardRef = useRef<SudokuBoardHandle>(null);
  const stopwatch = usePausingStopwatch();
  const startedAt = useRef(props.initial?.startedAt ?? Date.now());
  const gameRef = useRef(game);
  gameRef.current = game;
  const finishedRef = useRef(finished);
  finishedRef.current = finished;
  const spottedRef = useRef(spotted);
  spottedRef.current = spotted;

  useEffect(
    () =>
      MotionPreference.subscribe(() =>
        setReduceMotion(MotionPreference.isReduceMotionActive()),
      ),
    [],
  );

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

  // ── Saving ───────────────────────────────────────────────────────────────
  const snapshot = useCallback(
    (): SavedGame => ({
      v: 1,
      mode,
      dateISO,
      id: puzzleId,
      state: gameRef.current,
      elapsed: finishedRef.current
        ? finishedRef.current.clockSeconds
        : stopwatch.read(),
      startedAt: startedAt.current,
      spotted: spottedRef.current,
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
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") saveNow();
    });
    return () => {
      sub.remove();
      saveNow();
    };
  }, [saveNow]);

  // ── Finishing ────────────────────────────────────────────────────────────
  const finish = useCallback(
    async (state: GameState, solved: boolean) => {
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
      setSelected(null);
      setMessage(null);
      saveNow();
      const result: GameResult = {
        mode,
        level,
        dateISO,
        solved,
        clockSeconds: clock,
        finalSeconds: final,
        assists,
        autoCandidates: state.usedAutoCandidates,
        word: puzzle.word,
        spotted: spottedRef.current,
        digitsPlaced: state.digitsPlaced,
        notesWritten: state.notesWritten,
        unitsCompleted: state.unitsCompleted,
      };
      try {
        const out =
          mode === "daily"
            ? await finishDaily(result)
            : await finishQuickPlay(result);
        const lv =
          mode === "daily"
            ? out.before.daily.levels[level]
            : out.before.quickplay.levels[level];
        setPreviousBest(lv.bestTime);
        setStats(out.after);
      } catch (e) {
        console.warn("sudoku: could not record the finished game", e);
      }
    },
    [stopwatch, saveNow, mode, level, dateISO, puzzle.word],
  );

  const playSolve = useCallback(
    async (from: number) => {
      HapticManager.sudoku.solve();
      boardRef.current?.rippleAll(from);
      await new Promise((r) => setTimeout(r, reduceMotion ? 0 : 500));
      await boardRef.current?.flipToLetters(() =>
        HapticManager.sudoku.wordRevealTick(),
      );
      setShowLetters(true);
      setWordLifted(true);
      setTimeout(() => setResultsVisible(true), reduceMotion ? 300 : 1300);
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
      if (r.events.solved) {
        finish(r.state, true);
        playSolve(cell ?? 40);
      }
    },
    [saveSoon, finish, playSolve],
  );

  function react(e: ActionEvents, cell: number | null) {
    if (e.solved) return;
    if (e.mistakeFlagged) HapticManager.sudoku.mistakeShown();
    else if (e.completedUnits.length) HapticManager.sudoku.unitComplete();
    else if (e.digitDone) HapticManager.sudoku.digitComplete();
    if (e.completedUnits.length && cell !== null)
      boardRef.current?.ripple(e.completedUnits, cell);
  }

  const engineSettings = useMemo(
    () => ({
      autoRemoveNotes: settings.autoRemoveNotes,
      highlightMistakes: settings.highlightMistakes,
    }),
    [settings.autoRemoveNotes, settings.highlightMistakes],
  );

  const locked = !!finished || paused;

  const onDigit = useCallback(
    (d: number) => {
      if (locked || selected === null || ctx.givens[selected]) return;
      setMessage(null);
      if (notesMode && !gameRef.current.values[selected]) {
        HapticManager.sudoku.note();
        apply(toggleNote(gameRef.current, ctx, selected, d), selected);
      } else {
        const r = enterDigit(gameRef.current, ctx, engineSettings, selected, d);
        if (r.events.placed) HapticManager.sudoku.place();
        apply(r, selected);
      }
    },
    [locked, selected, notesMode, ctx, engineSettings, apply],
  );

  const onLongDigit = useCallback(
    (d: number) => {
      if (
        locked ||
        selected === null ||
        ctx.givens[selected] ||
        gameRef.current.values[selected]
      )
        return;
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

  const onHint = () => {
    if (locked) return;
    const h = findHint(
      gameRef.current.values,
      ctx.givens,
      ctx.solution,
      selected,
    );
    if (!h) return;
    HapticManager.sudoku.hint();
    setSelected(h.cell);
    setMessage(h.message);
    apply(applyHint(gameRef.current, ctx, engineSettings, h), h.cell);
  };

  const onAuto = () => {
    if (locked) return;
    HapticManager.sudoku.note();
    apply(
      setAutoCandidates(gameRef.current, !gameRef.current.autoCandidates),
      null,
    );
  };

  const onCheck = () => {
    setMenuOpen(false);
    if (locked) return;
    const r = check(gameRef.current, ctx);
    apply(r, null);
    const n = r.state.checkMarks.length;
    if (n) HapticManager.sudoku.mistakeShown();
    setMessage(
      n === 0
        ? "Everything so far is right."
        : n === 1
          ? "1 square is wrong."
          : `${n} squares are wrong.`,
    );
  };

  const onReveal = () => {
    setMenuOpen(false);
    if (locked) return;
    Alert.alert(
      "Reveal the solution?",
      mode === "daily"
        ? "This ends today’s puzzle. It still counts for your streak, but your time is not ranked."
        : "This ends the game. It is not counted as a solve.",
      [
        { text: "Keep playing", style: "cancel" },
        {
          text: "Reveal",
          style: "destructive",
          onPress: () => {
            const s = reveal(gameRef.current, ctx);
            setGame(s);
            gameRef.current = s;
            finish(s, false);
            setShowLetters(true);
            setWordLifted(true);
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
    if (key === "highlightMistakes" && value && !finished) {
      apply(flagExistingMistakes(gameRef.current, ctx), null);
    }
  };

  const submitGuess = () => {
    const g = guess.trim().toUpperCase();
    if (!g) return;
    if (g === puzzle.word) {
      setSpotted(true);
      spottedRef.current = true;
      setMessage("You spotted the word! Finish the grid to see it.");
      HapticManager.sudoku.unitComplete();
      saveSoon();
    } else {
      setMessage("Not the word. Keep solving.");
      HapticManager.sudoku.mistakeShown();
    }
    setGuess("");
    setGuessOpen(false);
  };

  // ── Layout ───────────────────────────────────────────────────────────────
  const counts = useMemo(() => digitCounts(game.values), [game.values]);
  const mistakes = useMemo(() => {
    const s = new Set<number>(game.checkMarks);
    if (settings.highlightMistakes && !finished)
      for (const i of wrongCells(game, ctx)) s.add(i);
    return s;
  }, [game, ctx, settings.highlightMistakes, finished]);

  const wrongColor = background.isDark
    ? colorBlindMode
      ? MISTAKE.cbDark
      : MISTAKE.dark
    : colorBlindMode
      ? MISTAKE.cbLight
      : MISTAKE.light;
  const colors = useMemo(
    () => boardColors(background, wrongColor),
    [background, wrongColor],
  );
  const keyColor = background.isDark
    ? "rgba(255, 255, 255, 0.08)"
    : background.cardColor;
  const keyBorder = withOpacity(background.textColor, 0.15);

  // Header 44, hint line 36, tools 52, pad 56, gaps: the board gets the rest.
  const chrome =
    insets.top +
    insets.bottom +
    44 +
    36 +
    52 +
    56 +
    40 +
    (settings.letterMode && !finished ? 40 : 0);
  const boardSize = Math.floor(Math.min(width - 16, 520, height - chrome));
  const padWidth = Math.min(width - 16, Math.max(boardSize, 340));
  // Tall phones have height to spare once the board is as wide as it can be:
  // give some of it to bigger number keys.
  const spare = Math.max(0, height - chrome - boardSize);
  const keyHeight = Math.round(Math.min(72, 56 + spare / 4));

  const assists = totalAssists(game.assists);
  const text = background.textColor;
  const sub = background.secondaryText;

  const exit = () => {
    saveNow();
    props.onExit();
  };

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
        <Pressable
          onPress={exit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.headerSide}
        >
          <Ionicons name="chevron-back" size={26} color={text} />
        </Pressable>
        <View style={styles.headerMid}>
          <View
            style={[styles.levelChip, { borderColor: withOpacity(text, 0.3) }]}
          >
            <Text style={[styles.levelText, { color: text }]}>
              {mode === "daily" ? "Daily · " : ""}
              {LEVEL_LABELS[level]}
            </Text>
          </View>
          {assists > 0 && !finished && (
            <Text
              style={[styles.assists, { color: sub }]}
              accessibilityLabel={`${assists} hints used, 30 seconds each`}
            >
              +{assists * 30}s
            </Text>
          )}
        </View>
        <Pressable
          onPress={paused ? resume : pause}
          disabled={!!finished}
          hitSlop={10}
          style={[styles.headerSide, styles.timerWrap]}
          accessibilityRole="button"
          accessibilityLabel={`Time ${formatClock(finished ? finished.clockSeconds : elapsed)}${finished ? "" : paused ? ", paused, tap to resume" : ", tap to pause"}`}
        >
          {settings.showTimer || finished ? (
            <Text style={[styles.timer, { color: text }]}>
              {formatClock(finished ? finished.clockSeconds : elapsed)}
            </Text>
          ) : null}
          {!finished && (
            <Ionicons
              name={paused ? "play" : "pause"}
              size={16}
              color={sub}
              style={{ marginLeft: 4 }}
            />
          )}
        </Pressable>
      </View>

      {/* Board, centred in whatever height the controls leave */}
      <View style={styles.boardArea}>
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
            letterMode={settings.letterMode && !finished}
            letters={puzzle.letters}
            showLetters={showLetters}
            wordLifted={wordLifted}
            reduceMotion={reduceMotion}
            hidden={paused}
            colors={colors}
            onCellPress={(i) =>
              !locked &&
              (setSelected(i === selected ? null : i), setMessage(null))
            }
          />
          {paused && (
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
              <Text style={[styles.pauseTime, { color: sub }]}>
                {formatClock(elapsed)}
              </Text>
              <Pressable
                onPress={resume}
                style={[styles.bigButton, { backgroundColor: text }]}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.bigButtonText,
                    { color: background.backgroundColor },
                  ]}
                >
                  Resume
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      {/* Hint line, or the word after the game */}
      <View style={styles.messageLine}>
        {finished ? (
          <Text
            style={[
              styles.message,
              { color: text, fontWeight: "800", letterSpacing: 3 },
            ]}
          >
            {puzzle.word}
          </Text>
        ) : message ? (
          <Text
            style={[styles.message, { color: text }]}
            numberOfLines={2}
            accessibilityLiveRegion="polite"
          >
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
            <Text
              style={[
                styles.bigButtonText,
                { color: background.backgroundColor },
              ]}
            >
              View Results
            </Text>
          </Pressable>
          {mode === "quickplay" && props.onPlayAgain && (
            <Pressable
              onPress={props.onPlayAgain}
              style={[
                styles.bigButton,
                styles.ghostButton,
                { borderColor: keyBorder },
              ]}
              accessibilityRole="button"
            >
              <Text style={[styles.bigButtonText, { color: text }]}>
                New Game
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          {/* Tools */}
          <View style={[styles.tools, { width: padWidth }]}>
            <Tool
              icon="arrow-undo-outline"
              label="Undo"
              color={text}
              disabled={!game.undo.length || locked}
              onPress={onUndo}
            />
            <Tool
              icon="backspace-outline"
              label="Erase"
              color={text}
              disabled={locked}
              onPress={onErase}
            />
            <Tool
              icon="pencil"
              label={notesMode ? "Notes on" : "Notes"}
              color={text}
              active={notesMode}
              activeBg={withOpacity(text, 0.14)}
              disabled={locked}
              onPress={() => setNotesMode((n) => !n)}
            />
            {autoAllowed && (
              <Tool
                icon="apps-outline"
                label="Auto"
                color={text}
                active={game.autoCandidates}
                activeBg={withOpacity(text, 0.14)}
                disabled={locked}
                onPress={onAuto}
                a11y={`Auto candidates ${game.autoCandidates ? "on" : "off"}`}
              />
            )}
            <Tool
              icon="bulb-outline"
              label="Hint"
              color={text}
              disabled={locked}
              onPress={onHint}
              a11y="Hint, adds 30 seconds"
            />
            <Tool
              icon="ellipsis-horizontal"
              label="More"
              color={text}
              disabled={!!finished}
              onPress={() => setMenuOpen(true)}
            />
          </View>

          {settings.letterMode && (
            <Pressable
              onPress={() => !spotted && !locked && setGuessOpen(true)}
              disabled={spotted || locked}
              style={[
                styles.guessRow,
                styles.guessButton,
                {
                  width: padWidth,
                  borderColor: keyBorder,
                  backgroundColor: keyColor,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                spotted ? "Word spotted" : "Guess the hidden word"
              }
            >
              <Ionicons
                name={spotted ? "checkmark-circle" : "help-circle-outline"}
                size={18}
                color={sub}
              />
              <Text style={[styles.guessButtonText, { color: sub }]}>
                {spotted ? "Word spotted!" : "Guess the hidden word"}
              </Text>
            </Pressable>
          )}

          <NumberPad
            keyHeight={keyHeight}
            width={padWidth}
            counts={counts}
            notesMode={notesMode}
            letterMode={settings.letterMode}
            letters={puzzle.letters}
            disabled={locked}
            textColor={text}
            secondaryText={sub}
            keyColor={keyColor}
            borderColor={keyBorder}
            reduceMotion={reduceMotion}
            onDigit={onDigit}
            onLongDigit={onLongDigit}
          />
        </>
      )}

      {/* Letter mode guess, near the top so the keyboard never covers it */}
      <Modal
        visible={guessOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setGuessOpen(false)}
      >
        <Pressable
          style={styles.guessScrim}
          onPress={() => setGuessOpen(false)}
          accessibilityLabel="Close"
        >
          <Pressable
            style={[
              styles.guessSheet,
              {
                backgroundColor: background.cardColor,
                marginTop: insets.top + 60,
              },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: text }]}>
              Guess the hidden word
            </Text>
            <Text style={[styles.menuNote, { color: sub, marginBottom: 12 }]}>
              Nine letters, each used once. It is row 5 of the solved grid.
            </Text>
            <TextInput
              value={guess}
              onChangeText={setGuess}
              onSubmitEditing={submitGuess}
              autoFocus
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              returnKeyType="done"
              style={[
                styles.guessInput,
                {
                  color: text,
                  borderColor: keyBorder,
                  backgroundColor: keyColor,
                },
              ]}
              accessibilityLabel="Your guess"
            />
            <View style={styles.guessActions}>
              <Pressable
                onPress={() => setGuessOpen(false)}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[styles.sheetDone, { color: sub }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={submitGuess}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[styles.sheetDone, { color: text }]}>Guess</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* More menu */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={styles.scrim}
          onPress={() => setMenuOpen(false)}
          accessibilityLabel="Close menu"
        >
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
            <MenuRow
              icon="settings-outline"
              label="Settings"
              color={text}
              sub={sub}
              onPress={() => {
                setMenuOpen(false);
                setSettingsOpen(true);
              }}
            />
          </View>
        </Pressable>
      </Modal>

      {/* Settings */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSettingsOpen(false)}
      >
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
              <Pressable
                onPress={() => setSettingsOpen(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Done"
              >
                <Text style={[styles.sheetDone, { color: text }]}>Done</Text>
              </Pressable>
            </View>
            <SettingRow
              label="Highlight Mistakes"
              note="Shows wrong numbers. Each one adds 30 seconds."
              value={settings.highlightMistakes}
              onChange={(v) => changeSetting("highlightMistakes", v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Auto-remove Notes"
              note="Placing a number clears it from notes nearby."
              value={settings.autoRemoveNotes}
              onChange={(v) => changeSetting("autoRemoveNotes", v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Highlight Same Numbers"
              value={settings.highlightSameNumbers}
              onChange={(v) => changeSetting("highlightSameNumbers", v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Show Timer"
              value={settings.showTimer}
              onChange={(v) => changeSetting("showTimer", v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Letter Mode"
              note="Play with the day's letters instead of numbers."
              value={settings.letterMode}
              onChange={(v) => changeSetting("letterMode", v)}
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
          word={puzzle.word}
          spotted={spotted}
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

function Tool(p: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  activeBg?: string;
  a11y?: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      style={({ pressed }) => [
        styles.tool,
        p.active && { backgroundColor: p.activeBg },
        { opacity: p.disabled ? 0.35 : pressed ? 0.6 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={p.a11y ?? p.label}
      accessibilityState={{ disabled: p.disabled, selected: p.active }}
    >
      <Ionicons name={p.icon} size={22} color={p.color} />
      <Text style={[styles.toolLabel, { color: p.color }]} numberOfLines={1}>
        {p.label}
      </Text>
    </Pressable>
  );
}

function MenuRow(p: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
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
        {p.note ? (
          <Text style={[styles.menuNote, { color: p.sub }]}>{p.note}</Text>
        ) : null}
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
        {p.note ? (
          <Text style={[styles.menuNote, { color: p.sub }]}>{p.note}</Text>
        ) : null}
      </View>
      <Switch
        value={p.value}
        onValueChange={p.onChange}
        accessibilityLabel={p.label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center" },
  header: {
    height: 44,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  headerSide: { width: 90, flexDirection: "row", alignItems: "center" },
  headerMid: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  levelChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  levelText: { fontSize: 13, fontWeight: "700" },
  assists: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  timerWrap: { justifyContent: "flex-end" },
  timer: { fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  boardArea: { flex: 1, justifyContent: "center", paddingTop: 6 },
  boardWrap: { alignItems: "center", justifyContent: "center" },
  pausePanel: {
    position: "absolute",
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  pauseTitle: { fontSize: 24, fontWeight: "800" },
  pauseTime: {
    fontSize: 16,
    marginTop: 4,
    marginBottom: 20,
    fontVariant: ["tabular-nums"],
  },
  messageLine: { height: 36, justifyContent: "center", paddingHorizontal: 16 },
  message: { fontSize: 14, fontWeight: "600", textAlign: "center" },
  tools: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  tool: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  toolLabel: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  guessRow: { marginBottom: 8 },
  guessButton: {
    height: 34,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  guessButtonText: { fontSize: 14, fontWeight: "600" },
  guessScrim: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    paddingHorizontal: 20,
  },
  guessSheet: { borderRadius: 18, padding: 20 },
  guessInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 4,
  },
  guessActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 28,
    marginTop: 14,
  },
  endRow: { flexDirection: "row", gap: 12, marginTop: 8, marginBottom: 24 },
  bigButton: {
    height: 48,
    paddingHorizontal: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostButton: { backgroundColor: "transparent", borderWidth: 1.5 },
  bigButtonText: { fontSize: 16, fontWeight: "800" },
  scrim: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 12,
    paddingHorizontal: 20,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  sheetTitle: { fontSize: 18, fontWeight: "800" },
  sheetDone: { fontSize: 16, fontWeight: "700" },
  menuRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  menuLabel: { fontSize: 16, fontWeight: "600" },
  menuNote: { fontSize: 12, marginTop: 2 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
});
