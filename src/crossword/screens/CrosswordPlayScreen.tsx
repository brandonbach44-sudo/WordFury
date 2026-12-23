// The crossword play screen (CROSSWORD_PLAN.md 7). Header: back on the left;
// How to Play, Settings and the three-dot menu on the right, as on Sudoku.
// Under it, centred: the title (the theme on Sundays, otherwise
// "Crossword") and the clock (tap to pause). Then the board, a message line,
// the clue bar and the built-in keyboard. Fits a 375x667 iPhone SE with no
// scrolling at both grid sizes: the board takes the height that is left, up
// to the screen width (480 pt on iPad), and on taller phones the whole block
// is centred.
//
// Every action is a pure function from engine/game.ts; this screen keeps the
// state, saves it (debounced, and at once when the app goes to the background
// or the screen closes) and turns events into haptics and messages. Pausing
// hides the board and the clue. The menu, Settings and How to Play pause the
// clock; the clue list does not, since it shows clues.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  ScrollView,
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
import { crosswordAccent } from '../../shared/gameColors';
import { getSemanticColors } from '../../shared/semanticColors';
import { acceptsPlayInput, createFinishLatch, showPausePanel } from '../../shared/playSession';
import { slotLabel } from '../engine/grid';
import {
  ActionEvents,
  ActionResult,
  GameState,
  cellDescription,
  checkPuzzle,
  checkWord,
  correctWordCount,
  currentSlot,
  deleteLetter,
  goToSlot,
  isUsableState,
  newGame,
  revealLetter,
  revealPuzzle,
  revealWord,
  revealWordCost,
  slotIsFull,
  stepClue,
  tapCell,
  toggleDirection,
  totalAssists,
  typeLetter,
} from '../engine/game';
import { Puzzle, puzzleById, sizeKey } from '../engine/puzzles';
import { ASSIST_PENALTY_SECONDS, finalSeconds as computeFinal } from '../engine/scoring';
import { CrosswordBoard, CrosswordBoardHandle, boardColors } from '../components/CrosswordBoard';
import { CrosswordKeyboard, keyboardHeight } from '../components/CrosswordKeyboard';
import { CLUE_BAR_H, ClueBar } from '../components/ClueBar';
import { CrosswordResults } from '../components/CrosswordResults';
import { CrosswordHowToPlay } from '../components/CrosswordHowToPlay';
import {
  CrosswordSettings,
  CrosswordStats,
  DEFAULT_SETTINGS,
  FinishedGame,
  GameResult,
  SavedGame,
  loadSettings,
  loadStats,
  saveGame,
  saveSettings,
  sizeStats,
} from '../utils/storage';
import { finishDaily } from '../utils/finish';

interface Props {
  dateISO: string;
  puzzleId: string;
  rerun: boolean;
  /** A saved game to resume (or a finished daily to view). */
  initial: SavedGame | null;
  onExit: () => void;
  onResultsMainMenu: () => void;
  /** The daily rank mark for the results, when the result is posted. */
  renderRankMark?: (visible: boolean) => React.ReactNode;
  /** Called once when the game ends (solved or revealed) in this session. */
  onFinished?: () => void;
}

export function CrosswordPlayScreen(props: Props) {
  const { dateISO, rerun } = props;
  const { background, colorBlindMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const puzzle: Puzzle = useMemo(() => puzzleById(props.puzzleId), [props.puzzleId]);
  const grid = puzzle.grid;
  const size = sizeKey(puzzle);

  const [game, setGame] = useState<GameState>(() =>
    props.initial && isUsableState(props.initial.state, grid) ? props.initial.state : newGame(grid),
  );
  const [finished, setFinished] = useState<FinishedGame | null>(props.initial?.finished ?? null);
  const [settings, setSettings] = useState<CrosswordSettings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(props.initial?.elapsed ?? 0);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [resultsVisible, setResultsVisible] = useState(!!props.initial?.finished);
  const [stats, setStats] = useState<CrosswordStats | null>(null);
  const [previousBest, setPreviousBest] = useState<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState(MotionPreference.isReduceMotionActive());

  const boardRef = useRef<CrosswordBoardHandle>(null);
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

  // The menu, Settings and How to Play pause like tapping the timer, and
  // closing them resumes, unless the player had already paused.
  const pausedByMenu = useRef(false);
  const pauseForOverlay = useCallback(() => {
    if (!paused && !finishedRef.current) {
      pause();
      pausedByMenu.current = true;
    }
  }, [paused, pause]);
  const resumeFromMenu = useCallback(() => {
    if (pausedByMenu.current && !finishedRef.current) resume();
    pausedByMenu.current = false;
  }, [resume]);
  const openMenu = useCallback(() => {
    pauseForOverlay();
    setMenuOpen(true);
  }, [pauseForOverlay]);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    resumeFromMenu();
  }, [resumeFromMenu]);

  // ── Saving ───────────────────────────────────────────────────────────────
  const snapshot = useCallback(
    (): SavedGame => ({
      v: 1,
      dateISO,
      puzzleId: puzzle.id,
      rerun,
      state: gameRef.current,
      elapsed: finishedRef.current ? finishedRef.current.clockSeconds : stopwatch.read(),
      startedAt: startedAt.current,
      finished: finishedRef.current ?? undefined,
    }),
    [dateISO, puzzle.id, rerun, stopwatch],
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
    (state: GameState, solved: boolean, wordsFilled: number): boolean => {
      if (!finishLatch.claim()) return false;
      const clock = stopwatch.stop();
      setElapsed(clock);
      const assists = totalAssists(state.assists);
      const final = solved ? computeFinal(clock, assists) : null;
      const done: FinishedGame = { solved, clockSeconds: clock, finalSeconds: final, assists, finishedAt: Date.now() };
      setFinished(done);
      finishedRef.current = done;
      // A finished game is never paused: a reveal from the menu, or a solve
      // from a help action, must not leave the Paused panel over the board.
      setPaused(false);
      pausedByMenu.current = false;
      setMessage(null);
      saveNow();
      props.onFinished?.();
      const result: GameResult = {
        dateISO,
        puzzleId: puzzle.id,
        size,
        rerun,
        solved,
        clockSeconds: clock,
        finalSeconds: final,
        assists,
        assistsByType: state.assists,
        wordsFilled,
      };
      finishDaily(result)
        .then((out) => {
          setPreviousBest(sizeStats(out.before, size).bestTime);
          setStats(out.after);
        })
        .catch((e) => console.warn('crossword: could not record the finished game', e));
      return true;
    },
    // props.onFinished is read when the game ends; it does not need to recreate finish.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finishLatch, stopwatch, saveNow, dateISO, puzzle.id, size, rerun],
  );

  const playSolve = useCallback(() => {
    HapticManager.crossword.solve();
    if (reduceMotion) {
      setResultsVisible(true);
      return;
    }
    boardRef.current?.wave();
    // The wave, a short hold, then the results.
    setTimeout(() => setResultsVisible(true), 1100);
  }, [reduceMotion]);

  // ── Applying actions ─────────────────────────────────────────────────────
  const apply = useCallback(
    (r: ActionResult) => {
      if (!r.events.changed) return r.events;
      setGame(r.state);
      gameRef.current = r.state;
      saveSoon();
      if (r.events.solved && finish(r.state, true, grid.slots.length)) playSolve();
      return r.events;
    },
    [saveSoon, finish, playSolve, grid.slots.length],
  );

  const engineSettings = useMemo(
    () => ({ skipFilled: settings.skipFilled, jumpToNextClue: settings.jumpToNextClue }),
    [settings.skipFilled, settings.jumpToNextClue],
  );

  const locked = !acceptsPlayInput({ paused, finishedState: !!finished, finishedNow: finishLatch.done });
  /** The Paused panel, and the hidden board and clue, only while playing. */
  const pausedView = showPausePanel(paused, !!finished || finishLatch.done);

  function react(e: ActionEvents) {
    if (e.solved) return;
    if (e.almost) {
      HapticManager.crossword.almost();
      setMessage("Almost. Something's not right.");
    } else if (e.wordFilled) HapticManager.crossword.wordFilled();
    else if (e.typed) HapticManager.crossword.key();
  }

  const onLetter = (letter: string) => {
    if (locked) return;
    setMessage(null);
    react(apply(typeLetter(gameRef.current, grid, engineSettings, letter)));
  };

  const onDelete = () => {
    if (locked) return;
    setMessage(null);
    const e = apply(deleteLetter(gameRef.current, grid));
    if (e.changed) HapticManager.crossword.erase();
  };

  const onCell = (cell: number) => {
    if (pausedView) return;
    apply(tapCell(gameRef.current, grid, cell));
  };

  // Help runs from the menu, which paused the game: it closes the menu
  // (resuming the clock) and acts, so it checks only for a finished game.
  const help = (fn: (s: GameState) => ActionResult, after?: (r: ActionResult) => void) => {
    closeMenu();
    if (finishedRef.current || finishLatch.done) return;
    const r = fn(gameRef.current);
    if (!r.events.changed) return;
    HapticManager.crossword.help();
    apply(r);
    if (!r.events.solved) {
      if (r.events.almost) setMessage("Almost. Something's not right.");
      after?.(r);
    }
  };

  const reportCheck = (r: ActionResult) => {
    const n = r.events.wrongMarked ?? 0;
    if (n) HapticManager.crossword.wrongShown();
    setMessage(n === 0 ? 'Everything so far is right.' : n === 1 ? '1 letter is wrong.' : `${n} letters are wrong.`);
  };

  const onRevealPuzzle = () => {
    setMenuOpen(false);
    if (finishedRef.current || finishLatch.done) return;
    Alert.alert(
      'Reveal the puzzle?',
      'This ends today’s crossword. It still counts for your streak, but there is no time and it is not ranked.',
      [
        { text: 'Keep playing', style: 'cancel', onPress: resumeFromMenu },
        {
          text: 'Reveal',
          style: 'destructive',
          onPress: () => {
            pausedByMenu.current = false;
            // Checked first, so the board is only revealed for a game still in play.
            if (finishLatch.done) return;
            const words = correctWordCount(grid, gameRef.current);
            const s = revealPuzzle(gameRef.current, grid);
            setGame(s);
            gameRef.current = s;
            finish(s, false, words);
            setTimeout(() => setResultsVisible(true), 700);
          },
        },
      ],
    );
  };

  const changeSetting = (key: keyof CrosswordSettings, value: boolean) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  };

  // ── Layout ───────────────────────────────────────────────────────────────
  const { accent, onAccent } = crosswordAccent(background.isDark, colorBlindMode);
  const wrongColor = getSemanticColors(colorBlindMode).wrong;
  const colors = useMemo(() => boardColors(background, accent, wrongColor), [background, accent, wrongColor]);
  const keyColor = background.isDark ? 'rgba(255, 255, 255, 0.08)' : background.cardColor;
  const keyBorder = withOpacity(background.textColor, 0.15);

  // Everything but the board has a fixed height; the board gets the rest, up
  // to the screen width. Short screens (an iPhone SE is 667) get 46 pt keys.
  const keyHeight = height < 700 ? KEY_H_SHORT : KEY_H;
  const bottomBlock = finished ? END_H : keyboardHeight(keyHeight);
  const chrome =
    insets.top +
    Math.max(insets.bottom, 8) +
    HEADER_H +
    INFO_H +
    BOARD_GAP +
    MESSAGE_H +
    CLUE_BAR_H +
    CLUE_GAP +
    bottomBlock +
    BOTTOM_GAP;
  const boardSize = Math.floor(Math.min(width - 16, MAX_BOARD, height - chrome));
  const blockWidth = Math.min(width - 8, Math.max(boardSize, 360), 560);

  const assists = totalAssists(game.assists);
  const text = background.textColor;
  const sub = background.secondaryText;
  const si = currentSlot(grid, game);
  const slot = grid.slots[si];
  const clue = puzzle.clues[si] ?? '';
  const showCursor = !pausedView;

  const describe = useCallback(
    (cell: number) => {
      const label = cellDescription(grid, game, cell);
      let csi = game.dir === 'across' ? grid.acrossOf[cell] : grid.downOf[cell];
      if (csi < 0) csi = game.dir === 'across' ? grid.downOf[cell] : grid.acrossOf[cell];
      return { label, hint: csi >= 0 ? puzzle.clues[csi] : undefined };
    },
    [grid, game, puzzle.clues],
  );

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
  // The clue list shows clues, so it does not pause the clock.
  const openList = () => {
    closeMenu();
    setListOpen(true);
  };

  const clock = formatClock(finished ? finished.clockSeconds : elapsed);
  const title = puzzle.title ?? 'Crossword';
  const wordCost = revealWordCost(game, grid);

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: background.backgroundColor, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) },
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
          label="More: Clue list, Check, Reveal"
          color={text}
          onPress={openMenu}
          disabled={!!finished}
        />
      </View>

      <View style={styles.middle}>
        {/* Title and clock, centred above the board */}
        <View style={[styles.info, { maxWidth: blockWidth }]}>
          <Text style={[styles.title, { color: text }]} numberOfLines={1}>
            {title}
          </Text>
          {rerun && (
            <View style={[styles.tag, { borderColor: sub }]}>
              <Text style={[styles.tagText, { color: sub }]}>Rerun</Text>
            </View>
          )}
          <Pressable
            onPress={paused ? resume : pause}
            disabled={!!finished}
            hitSlop={10}
            style={styles.timerWrap}
            accessibilityRole="button"
            accessibilityLabel={`Time ${clock}${finished ? '' : paused ? ', paused, tap to resume' : ', tap to pause'}`}
          >
            {settings.showTimer || finished ? <Text style={[styles.timer, { color: text }]}>{clock}</Text> : null}
            {!finished && <Ionicons name={paused ? 'play' : 'pause'} size={15} color={sub} />}
          </Pressable>
          {assists > 0 && !finished && (
            <Text
              style={[styles.assists, { color: sub }]}
              accessibilityLabel={`${assists} assists used, ${ASSIST_PENALTY_SECONDS} seconds each`}
            >
              +{assists * ASSIST_PENALTY_SECONDS}s
            </Text>
          )}
        </View>

        {/* Board */}
        <View style={styles.boardWrap}>
          <CrosswordBoard
            ref={boardRef}
            grid={grid}
            size={boardSize}
            letters={game.letters}
            revealed={game.revealed}
            wrong={finished ? [] : game.wrong}
            cursor={showCursor ? game.cursor : null}
            word={showCursor && slot ? slot.cells : []}
            colors={colors}
            describe={describe}
            reduceMotion={reduceMotion}
            onCellPress={pausedView ? undefined : onCell}
          />
          {pausedView && (
            <View
              style={[styles.pausePanel, { width: boardSize, height: boardSize, backgroundColor: background.cardColor }]}
            >
              <Text style={[styles.pauseTitle, { color: text }]}>Paused</Text>
              <Text style={[styles.pauseTime, { color: sub }]}>{formatClock(elapsed)}</Text>
              <Pressable onPress={resume} style={[styles.bigButton, { backgroundColor: accent }]} accessibilityRole="button">
                <Text style={[styles.bigButtonText, { color: onAccent }]}>Resume</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Message line */}
        <View style={styles.messageLine}>
          {!finished && message ? (
            <Text style={[styles.message, { color: text }]} numberOfLines={1} accessibilityLiveRegion="polite">
              {message}
            </Text>
          ) : null}
        </View>

        {slot && (
          <ClueBar
            width={blockWidth}
            label={`${slot.num}${slot.dir === 'across' ? 'A' : 'D'}`}
            spoken={slotLabel(slot)}
            clue={clue}
            accent={accent}
            textColor={text}
            hidden={pausedView}
            onPrev={() => apply(stepClue(gameRef.current, grid, -1))}
            onNext={() => apply(stepClue(gameRef.current, grid, 1))}
            onToggle={() => apply(toggleDirection(gameRef.current, grid))}
          />
        )}
        <View style={{ height: CLUE_GAP }} />

        {finished ? (
          <View style={styles.endRow}>
            <Pressable
              onPress={() => setResultsVisible(true)}
              style={[styles.bigButton, { backgroundColor: accent }]}
              accessibilityRole="button"
            >
              <Text style={[styles.bigButtonText, { color: onAccent }]}>View Results</Text>
            </Pressable>
          </View>
        ) : (
          <CrosswordKeyboard
            width={blockWidth}
            keyHeight={keyHeight}
            disabled={locked}
            textColor={text}
            keyColor={keyColor}
            borderColor={keyBorder}
            onLetter={onLetter}
            onDelete={onDelete}
          />
        )}
      </View>

      {/* Three-dot menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={closeMenu}>
        <Pressable style={styles.scrim} onPress={closeMenu} accessibilityLabel="Close menu">
          <View style={[styles.sheet, { backgroundColor: background.cardColor, paddingBottom: insets.bottom + 12 }]}>
            <MenuRow icon="list-outline" label="Clue list" note="Every clue, Across and Down" color={text} sub={sub} onPress={openList} />
            <MenuRow
              icon="checkmark-outline"
              label="Check word"
              note={`Marks wrong letters in ${slot ? slotLabel(slot) : 'this word'}, adds ${ASSIST_PENALTY_SECONDS} seconds`}
              color={text}
              sub={sub}
              onPress={() => help((s) => checkWord(s, grid), reportCheck)}
            />
            <MenuRow
              icon="checkmark-done-outline"
              label="Check puzzle"
              note={`Marks every wrong letter, adds ${ASSIST_PENALTY_SECONDS} seconds`}
              color={text}
              sub={sub}
              onPress={() => help((s) => checkPuzzle(s, grid), reportCheck)}
            />
            <MenuRow
              icon="eye-outline"
              label="Reveal letter"
              note={`Fills in the selected square, adds ${ASSIST_PENALTY_SECONDS} seconds`}
              color={text}
              sub={sub}
              disabled={game.revealed[game.cursor]}
              onPress={() => help((s) => revealLetter(s, grid))}
            />
            <MenuRow
              icon="text-outline"
              label="Reveal word"
              note={
                wordCost === 0
                  ? 'This word is already right'
                  : `Fills in ${wordCost} ${wordCost === 1 ? 'letter' : 'letters'}, adds ${wordCost * ASSIST_PENALTY_SECONDS} seconds`
              }
              color={text}
              sub={sub}
              disabled={wordCost === 0}
              onPress={() => help((s) => revealWord(s, grid))}
            />
            <MenuRow icon="flag-outline" label="Reveal puzzle" note="Ends the game with no time" color={text} sub={sub} onPress={onRevealPuzzle} />
          </View>
        </Pressable>
      </Modal>

      {/* Clue list */}
      <Modal visible={listOpen} transparent animationType="slide" onRequestClose={() => setListOpen(false)}>
        <View style={styles.scrim}>
          <View
            style={[
              styles.sheet,
              styles.listSheet,
              { backgroundColor: background.cardColor, paddingBottom: insets.bottom + 12, maxHeight: height * 0.8 },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: text }]}>Clues</Text>
              <Pressable onPress={() => setListOpen(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={[styles.sheetDone, { color: text }]}>Done</Text>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {(['across', 'down'] as const).map((dir) => (
                <View key={dir} style={{ marginBottom: 10 }}>
                  <Text style={[styles.listHead, { color: text }]}>{dir === 'across' ? 'Across' : 'Down'}</Text>
                  {grid.slots.map((s, k) => {
                    if (s.dir !== dir) return null;
                    const full = slotIsFull(s, game);
                    const current = k === si;
                    return (
                      <Pressable
                        key={k}
                        onPress={() => {
                          apply(goToSlot(gameRef.current, grid, k));
                          setListOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.listRow,
                          current && { backgroundColor: withOpacity(accent, 0.15) },
                          { opacity: pressed ? 0.6 : full && !current ? 0.45 : 1 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${slotLabel(s)}: ${puzzle.clues[k]}${full ? ', filled' : ''}`}
                      >
                        <Text style={[styles.listNum, { color: text }]}>{s.num}</Text>
                        <Text style={[styles.listClue, { color: text }]}>{puzzle.clues[k]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CrosswordHowToPlay visible={helpOpen} onClose={closeHelp} />

      {/* Settings */}
      <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={closeSettings}>
        <View style={styles.scrim}>
          <View style={[styles.sheet, { backgroundColor: background.cardColor, paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: text }]}>Settings</Text>
              <Pressable onPress={closeSettings} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={[styles.sheetDone, { color: text }]}>Done</Text>
              </Pressable>
            </View>
            <SettingRow
              label="Skip Filled Squares"
              note="Typing jumps over letters already in the word."
              value={settings.skipFilled}
              onChange={(v) => changeSetting('skipFilled', v)}
              color={text}
              sub={sub}
            />
            <SettingRow
              label="Jump to Next Clue"
              note="A finished word moves you to the next unfinished clue."
              value={settings.jumpToNextClue}
              onChange={(v) => changeSetting('jumpToNextClue', v)}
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
        <CrosswordResults
          visible={resultsVisible}
          dateISO={dateISO}
          puzzle={puzzle}
          size={size}
          rerun={rerun}
          solved={finished.solved}
          clockSeconds={finished.clockSeconds}
          finalSeconds={finished.finalSeconds}
          assists={finished.assists}
          letters={game.letters}
          revealed={game.revealed}
          colors={colors}
          stats={stats}
          previousBest={previousBest}
          heroCorner={finished.solved && !rerun ? props.renderRankMark?.(resultsVisible) : undefined}
          onClose={() => setResultsVisible(false)}
          onMainMenu={props.onResultsMainMenu}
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
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      style={({ pressed }) => [styles.menuRow, { opacity: p.disabled ? 0.4 : pressed ? 0.6 : 1 }]}
      accessibilityRole="button"
      accessibilityState={{ disabled: p.disabled }}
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
const MESSAGE_H = 26;
const CLUE_GAP = 8;
const KEY_H = 52;
const KEY_H_SHORT = 46;
const END_H = 72;
const BOTTOM_GAP = 6;
const MAX_BOARD = 480;

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  header: { height: HEADER_H, width: '100%', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', paddingBottom: BOTTOM_GAP },
  info: {
    height: INFO_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: BOARD_GAP,
    paddingHorizontal: 8,
  },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  tag: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  tagText: { fontSize: 11, fontWeight: '800' },
  timerWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timer: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  assists: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boardWrap: { alignItems: 'center', justifyContent: 'center' },
  pausePanel: { position: 'absolute', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  pauseTitle: { fontSize: 24, fontWeight: '800' },
  pauseTime: { fontSize: 16, marginTop: 4, marginBottom: 20, fontVariant: ['tabular-nums'] },
  messageLine: { height: MESSAGE_H, justifyContent: 'center', paddingHorizontal: 16 },
  message: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  endRow: { height: END_H, flexDirection: 'row', alignItems: 'center', gap: 12 },
  bigButton: { height: 48, paddingHorizontal: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bigButtonText: { fontSize: 16, fontWeight: '800' },
  scrim: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.4)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 12, paddingHorizontal: 20 },
  listSheet: { paddingHorizontal: 16 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  sheetDone: { fontSize: 16, fontWeight: '700' },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  menuLabel: { fontSize: 16, fontWeight: '600' },
  menuNote: { fontSize: 12, marginTop: 2 },
  settingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  listHead: { fontSize: 15, fontWeight: '800', marginTop: 6, marginBottom: 4 },
  listRow: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8 },
  listNum: { width: 28, fontSize: 15, fontWeight: '800' },
  listClue: { flex: 1, fontSize: 15, lineHeight: 20 },
});
