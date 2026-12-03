// One map game: 5 rounds of "pin the city" on the globe (MAP_GAME_PLAN.md 6.4).
//
// Round flow: the round strip updates, the city name flips in as tiles, the
// player spins / zooms and taps to place a pin (a tap elsewhere moves it),
// then presses Pin It (input locks). The reveal flies the camera, draws
// the arc, counts the distance and score up and highlights the country, the
// card appears at the city, and 6 s after Pin It the next round starts
// (plan 6.4, 6.5 item 1). After round 5 a summary shows (the full results screen
// comes in Phase 2).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { ChevronLeft, Share as ShareIcon } from 'lucide-react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { HapticManager } from '../../shared/HapticManager';
import { GlobeController } from '../globe/GlobeController';
import { GlobeCanvasMemo, createReveal } from '../globe/GlobeScene';
import { GlobeAnchor, GlobeOverlay } from '../globe/GlobeOverlay';
import { useGlobeGestures } from '../globe/useGlobeGestures';
import { distToFrame, framePoints } from '../globe/camera';
import { releaseGlobeTextures } from '../globe/textures';
import { TilePrompt, promptRevealMs } from '../components/TilePrompt';
import { RoundStrip, pointsColor } from '../components/RoundStrip';
import { RevealCard, formatNumber } from '../components/RevealCard';
import { quipFor } from '../data/quips';
import { City, promptSubtitle } from '../utils/generator';
import { EARTH_RADIUS_KM, LatLng, greatCircleMidpoint } from '../utils/geo';
import {
  MAX_GAME_SCORE,
  ROUNDS_PER_GAME,
  ROUND_MULTIPLIERS,
  distanceKm,
  roundPoints,
} from '../utils/scoring';
import { RoundResult } from '../utils/storage';
import { buildShareText } from '../utils/share';
import type { FinishOutcome } from '../utils/finish';
import type { Achievement } from '../utils/achievements';
import { MapGameResults } from '../components/MapGameResults';
import { AchievementPopup } from '../../shared/AchievementPopup';
import { SpaceBackground } from '../components/SpaceBackground';
import { GlobeCompass } from '../components/GlobeCompass';
import { FuryConstellation } from '../components/FuryConstellation';


/** Plan 6.4 and 4.8 timings. */
/** Next round this long after Pin It (6 s, Brandon after build 60). */
const AUTO_ADVANCE_MS = 6000;
const FLY_MS = 900;
const REVEAL_DELAY_MS = 300;
const REVEAL_DRAW_MS = 1200;
const NEXT_ROUND_EASE_MS = 700;
/** Pins further off than this zoom out close to the maximum (4.8). */
const BIG_MISS_KM = 10000;
/** Both points inside this fraction of the screen (4.8). */
const FRAME_FRACTION = 0.7;
const HIGHLIGHT_STRENGTH = 0.35;

type Phase = 'prompt' | 'guess' | 'reveal' | 'done';

interface Props {
  mode: 'daily' | 'practice';
  cities: City[];
  /** Daily resume: rounds already played today. */
  initialRounds?: RoundResult[];
  /** Called the moment a pin drops, before the reveal (the daily saves here). */
  onRoundResult?: (rounds: RoundResult[]) => void;
  /** Called once when the fifth round is done; records the game and resolves to the outcome for the results. */
  onGameFinished?: (rounds: RoundResult[]) => Promise<FinishOutcome>;
  /** The daily's date, for the results and share text. */
  dateISO?: string;
  onExit: () => void;
  /** Main Menu on the Word Fury results: leaves with no transition (useLeaveToMenu). */
  onResultsMainMenu: () => void;
  onPlayAgain?: () => void;
}

/** Camera center and distance that frame a pin and its city (4.8). */
function framePair(pin: LatLng, city: LatLng, controller: GlobeController): { mid: LatLng; dist: number } {
  const km = distanceKm(pin, city);
  const mid = greatCircleMidpoint(pin, city);
  const dist =
    km > BIG_MISS_KM
      ? controller.maxDist * 0.97
      : distToFrame(km / EARTH_RADIUS_KM / 2, FRAME_FRACTION, controller.width, controller.height);
  return { mid, dist };
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function MapGamePlayScreen({
  mode,
  cities,
  initialRounds = [],
  onRoundResult,
  onGameFinished,
  dateISO,
  onExit,
  onResultsMainMenu,
  onPlayAgain,
}: Props) {
  const insets = useSafeAreaInsets();
  const controller = useMemo(() => new GlobeController(), []);
  const reveal = useMemo(createReveal, []);

  const startDone = initialRounds.length >= ROUNDS_PER_GAME;
  const [results, setResults] = useState<RoundResult[]>(initialRounds);
  const [roundIndex, setRoundIndex] = useState(Math.min(initialRounds.length, ROUNDS_PER_GAME - 1));
  const [phase, setPhase] = useState<Phase>(startDone ? 'done' : 'prompt');
  const [displayScore, setDisplayScore] = useState(initialRounds.reduce((s, r) => s + r.score, 0));
  const [revealKm, setRevealKm] = useState<number | null>(null);
  const [revealMid, setRevealMid] = useState<LatLng | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [quip, setQuip] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  /** Bumped on a perfect pin: the FURY constellation lines play once. */
  const [furyKey, setFuryKey] = useState(0);
  /** Placed but not locked in. Never saved: a reopened daily shows the round with no pin. */
  const [pendingPin, setPendingPin] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  const missHintShown = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const city = cities[roundIndex];
  const current = results.length > roundIndex ? results[roundIndex] : null;

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  useEffect(() => {
    controller.onZoomLimit = () => HapticManager.mapGame.zoomLimit();
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      controller.clearTweens();
      releaseGlobeTextures();
    };
  }, [controller]);

  // Prompt -> guess once the name has flipped in.
  useEffect(() => {
    if (phase !== 'prompt' || !city) return;
    const t = setTimeout(() => setPhase('guess'), promptRevealMs(city.name));
    return () => clearTimeout(t);
  }, [phase, city, roundIndex]);

  // ---- Prompt shake (tap in space) ----
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const doShake = useCallback(() => {
    shake.set(
      withSequence(
        withTiming(-6, { duration: 50 }),
        withTiming(6, { duration: 70 }),
        withTiming(-4, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }, [shake]);

  // ---- Next round ----
  const startNextRound = useCallback(() => {
    // Cancel anything left of the reveal so it cannot bleed into the next round.
    controller.clearTweens();
    reveal.arcFrom = null;
    reveal.arcTo = null;
    reveal.arcVersion++;
    reveal.arcProgress = 0;
    reveal.highlightId = 0;
    reveal.highlightStrength = 0;
    setShowCard(false);
    setRevealKm(null);
    setRevealMid(null);
    setPendingPin(null);
    if (roundIndex >= ROUNDS_PER_GAME - 1) {
      setPhase('done');
      HapticManager.mapGame.gameFinished();
      // The game-over globe can be spun, twisted and zoomed to look at every
      // guess (taps never place a pin once the game is over).
      controller.inputLocked = false;
      // The camera backs out to the whole globe in onLayout, once the
      // summary panel has taken its space below the globe.
      return;
    }
    // Ease out to a comfortable middle zoom, same center: no hint of the next city.
    const midAlt = Math.sqrt((controller.minDist - 1) * (controller.maxDist - 1));
    // flyTo also eases any twist back to north up; without one, straighten.
    if (controller.dist < 1 + midAlt) {
      controller.flyTo({ lat: controller.lat, lng: controller.lng }, 1 + midAlt, NEXT_ROUND_EASE_MS);
    } else {
      controller.straighten();
    }
    controller.inputLocked = false;
    controller.requestRender(); // clear the arc and highlight now
    setRoundIndex((i) => i + 1);
    setPhase('prompt');
  }, [controller, reveal, roundIndex]);

  // ---- Tap on the globe: place the pin, or move it ----
  const onTapGlobe = useCallback(
    (pin: LatLng) => {
      if (phase !== 'guess' || controller.inputLocked) return;
      setPendingPin(pin);
      setHint(null);
      HapticManager.mapGame.pinPlace();
    },
    [phase, controller],
  );

  // ---- Pin It (the confirm button): score, save, reveal ----
  const lockIn = useCallback(
    (pin: LatLng) => {
      if (phase !== 'guess' || !city || controller.inputLocked) return;
      controller.inputLocked = true;
      controller.stopMotion();
      HapticManager.mapGame.lockIn();

      const km = distanceKm(pin, city);
      const points = roundPoints(km);
      const multiplier = ROUND_MULTIPLIERS[roundIndex] ?? 1;
      const result: RoundResult = { cityId: city.id, pin, km, points, score: points * multiplier };
      const nextResults = [...results.slice(0, roundIndex), result];
      const fromScore = results.slice(0, roundIndex).reduce((s, r) => s + r.score, 0);
      setResults(nextResults);
      onRoundResult?.(nextResults);
      setPhase('reveal');
      setQuip(quipFor(km, points));
      setHint(null);

      // Camera: center on the midpoint, framing both points (4.8).
      const { mid, dist } = framePair(pin, city, controller);
      controller.clearTweens();
      controller.flyTo(mid, dist, FLY_MS);

      reveal.arcFrom = pin;
      reveal.arcTo = city;
      reveal.arcVersion++;
      reveal.arcProgress = 0;
      reveal.highlightId = city.mapId ?? 0;
      reveal.highlightStrength = 0;
      setRevealMid(mid);
      setRevealKm(0);

      let lastTick = 0;
      controller.addTween(
        REVEAL_DELAY_MS,
        () => {},
        () => {
          controller.addTween(
            REVEAL_DRAW_MS,
            (t) => {
              const e = easeOutCubic(t);
              reveal.arcProgress = e;
              reveal.highlightStrength = HIGHLIGHT_STRENGTH * e;
              setRevealKm(km * e);
              setDisplayScore(Math.round(fromScore + result.score * e));
              // Rising ticks as the distance counts up: one per tenth.
              const step = Math.floor(e * 10);
              if (step > lastTick) {
                lastTick = step;
                HapticManager.mapGame.distanceTick();
              }
            },
            () => {
              setShowCard(true);
              if (points >= 100) {
                HapticManager.mapGame.perfectPin();
                setFuryKey((k) => k + 1);
              }
              else if (points >= 90) HapticManager.mapGame.greatRound();
            },
          );
        },
      );

      later(AUTO_ADVANCE_MS, startNextRound);
    },
    [phase, city, controller, roundIndex, results, onRoundResult, reveal, later, startNextRound],
  );

  const onMissGlobe = useCallback(() => {
    if (phase !== 'guess') return;
    doShake();
    if (!missHintShown.current) {
      missHintShown.current = true;
      setHint('Tap the globe');
    }
  }, [phase, doShake]);

  const gestureHandlers = useMemo(() => ({ onPin: onTapGlobe, onMissGlobe }), [onTapGlobe, onMissGlobe]);
  const gesture = useGlobeGestures(controller, gestureHandlers);

  // Game over: report the finished game once (stats, history). Recording a
  // daily date twice is a no-op, so a reopened finished daily is safe.
  const reportedFinish = useRef(false);
  const [outcome, setOutcome] = useState<FinishOutcome | null>(null);
  const [resultsVisible, setResultsVisible] = useState(false);
  const [achievementQueue, setAchievementQueue] = useState<Achievement[]>([]);
  useEffect(() => {
    if (phase !== 'done' || reportedFinish.current || results.length < ROUNDS_PER_GAME) return;
    reportedFinish.current = true;
    // The game-over globe page is the results page (Brandon, after build
    // 60); the Word Fury results only open from its Results button. New
    // achievements toast over the globe.
    onGameFinished?.(results)
      .then((o) => {
        setOutcome(o);
        if (o.newAchievements.length > 0) setAchievementQueue(o.newAchievements);
      })
      .catch((e) => console.warn('mapgame: recording the game failed', e));
  }, [phase, results, onGameFinished]);

  // Game over: faint lines join each guess to its city (6.5 item 5).
  useEffect(() => {
    if (phase !== 'done') return;
    reveal.pairs = results.map((r, i) => ({ from: r.pin, to: cities[i] })).filter((p) => !!p.to);
    reveal.pairsVersion++;
    controller.requestRender();
  }, [phase, results, cities, reveal, controller]);

  const doneFramed = useRef(false);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      controller.setViewport(e.nativeEvent.layout.width, e.nativeEvent.layout.height);
      // Game over: the globe area has shrunk to the space above the panel.
      // Frame every guess and its city there (plan 12 item 3): center on
      // their middle and back out just far enough to fit them, up to the
      // whole globe. It used to back out around wherever the camera was (the
      // last round, or the default view for a reopened daily), which could
      // leave the pairs on the far side.
      if (phase === 'done' && !doneFramed.current) {
        doneFramed.current = true;
        const points: LatLng[] = [];
        results.forEach((r, i) => {
          points.push(r.pin);
          if (cities[i]) points.push(cities[i]);
        });
        const { center, dist } = framePoints(points, FRAME_FRACTION, controller.width, controller.height);
        controller.flyTo(center, Math.min(dist, controller.maxDist), NEXT_ROUND_EASE_MS);
      }
    },
    [controller, phase, results, cities],
  );

  /** Game over: tapping a round spins the globe to its guess and city. */
  const focusRound = useCallback(
    (i: number) => {
      const r = results[i];
      const c = cities[i];
      if (!r || !c) return;
      const { mid, dist } = framePair(r.pin, c, controller);
      controller.clearTweens();
      controller.flyTo(mid, dist, FLY_MS);
    },
    [results, cities, controller],
  );
  const onReady = useCallback(() => {}, []);
  const onSceneError = useCallback((e: unknown) => setError(String(e)), []);

  // ---- Markers on the globe ----
  const anchors = useMemo<GlobeAnchor[]>(() => {
    const list: GlobeAnchor[] = [];
    results.forEach((r, i) => {
      const c = cities[i];
      const isCurrent = i === roundIndex && phase === 'reveal';
      if (!isCurrent) {
        // Earlier rounds stay on the globe, smaller and dimmer.
        list.push({ key: `old-city-${i}`, lat: c.lat, lng: c.lng, children: <View style={styles.oldCity} /> });
        list.push({ key: `old-pin-${i}`, lat: r.pin.lat, lng: r.pin.lng, children: <View style={styles.oldPin} /> });
      }
    });
    if (phase === 'guess' && pendingPin) {
      list.push({ key: 'pending-pin', lat: pendingPin.lat, lng: pendingPin.lng, children: <View style={styles.pin} /> });
    }
    if (phase === 'reveal' && current && city) {
      if (revealMid && revealKm !== null) {
        list.push({
          key: 'distance',
          lat: revealMid.lat,
          lng: revealMid.lng,
          radius: 1.003,
          // Matches styles.distanceBubble: 110 wide, its pill 26 tall, 32 above the line.
          label: { box: { x: -55, y: -32, w: 110, h: 26 }, between: [current.pin, city] },
          children: (
            <View style={styles.distanceBubble}>
              <Text style={styles.distanceText}>{formatNumber(revealKm)} km</Text>
            </View>
          ),
        });
      }
      list.push({ key: 'pin', lat: current.pin.lat, lng: current.pin.lng, children: <View style={styles.pin} /> });
      if (showCard) {
        list.push({ key: 'city', lat: city.lat, lng: city.lng, children: <View style={styles.cityDot} /> });
        list.push({
          key: `card-${roundIndex}`,
          lat: city.lat,
          lng: city.lng,
          card: true,
          awayFrom: current.pin,
          children: (
            <RevealCard
              city={city}
              km={current.km}
              points={current.points}
              multiplier={ROUND_MULTIPLIERS[roundIndex] ?? 1}
              quip={quip}
            />
          ),
        });
      }
    }
    return list;
  }, [results, cities, roundIndex, phase, current, city, revealMid, revealKm, showCard, quip, pendingPin]);

  const total = results.reduce((s, r) => s + r.score, 0);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <SpaceBackground />
      <FuryConstellation playKey={furyKey} />
      <StatusBar style="light" />

      <View style={styles.header}>
        <Pressable hitSlop={12} onPress={onExit} style={styles.backButton} accessibilityLabel="Back">
          <ChevronLeft color="#ffffff" size={26} />
        </Pressable>
        <Text style={styles.title}>{mode === 'daily' ? 'Daily Map Fury' : 'Quick Play'}</Text>
        <View style={styles.backButton} />
      </View>

      <RoundStrip
        roundIndex={roundIndex}
        finished={results.map((r) => r.points)}
        score={displayScore}
        final={phase === 'done'}
      />

      {phase !== 'done' && city && (
        <Animated.View style={[styles.prompt, shakeStyle]}>
          <TilePrompt name={city.name} subtitle={promptSubtitle(city)} roundKey={roundIndex} />
          <Text style={styles.hint}>{hint ?? ' '}</Text>
        </Animated.View>
      )}

      <View style={styles.globeArea}>
        <GestureDetector gesture={gesture}>
          <View style={styles.globeArea} onLayout={onLayout} collapsable={false}>
            <GlobeCanvasMemo
              style={StyleSheet.absoluteFill}
              controller={controller}
              reveal={reveal}
              onReady={onReady}
              onError={onSceneError}
            />
            <GlobeOverlay controller={controller} anchors={anchors} />
            {error && (
              <View pointerEvents="none" style={styles.errorWrap}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}
          </View>
        </GestureDetector>
        {/* Outside the GestureDetector, so pressing it never places a pin. */}
        {phase !== 'reveal' && <GlobeCompass controller={controller} />}
      </View>

      {(phase === 'prompt' || phase === 'guess') && (
        <View pointerEvents="box-none" style={[styles.lockWrap, { bottom: insets.bottom + 12 }]}>
          <Pressable
            disabled={!pendingPin || phase !== 'guess'}
            onPress={() => pendingPin && lockIn(pendingPin)}
            style={({ pressed }) => [
              styles.lockButton,
              (!pendingPin || phase !== 'guess') && styles.lockButtonIdle,
              pressed && styles.lockButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={pendingPin ? 'Pin It' : 'Tap the globe to drop a pin'}
          >
            <Text style={[styles.lockText, !pendingPin && styles.lockTextIdle]}>
              {pendingPin ? 'Pin It' : 'Tap the globe to drop a pin'}
            </Text>
          </Pressable>
        </View>
      )}

      {phase === 'done' && (
        <Summary
          mode={mode}
          dateISO={dateISO}
          cities={cities}
          results={results}
          total={total}
          bottomInset={insets.bottom}
          onExit={onExit}
          onPlayAgain={onPlayAgain}
          onRoundPress={focusRound}
          onShowResults={() => setResultsVisible(true)}
          moreAchievements={outcome?.quietAchievements.length ?? 0}
        />
      )}

      <AchievementPopup
        achievements={achievementQueue}
        onDismiss={() => setAchievementQueue([])}
      />

      {phase === 'done' && results.length >= ROUNDS_PER_GAME && (
        <MapGameResults
          visible={resultsVisible}
          mode={mode}
          dateISO={dateISO}
          cities={cities}
          results={results}
          stats={outcome?.after ?? null}
          onClose={() => setResultsVisible(false)}
          // The results stay up until the screen is gone: hiding them first
          // would show the globe page for a moment on the way out.
          onMainMenu={onResultsMainMenu}
          onPlayAgain={onPlayAgain}
          onRoundPress={(i) => {
            setResultsVisible(false);
            focusRound(i);
          }}
        />
      )}
    </View>
  );
}

/**
 * Game over: the map game's own results page. The globe, which can still be
 * spun, twisted and zoomed, is framed above this panel with every guess
 * joined to its city (6.5 item 5); the rounds (tap one to spin the globe to
 * it); and a row of equal-width buttons (Results, Play again in Quick Play,
 * Done) with a square share button on the right (plan 12 item 1).
 */
function Summary({
  mode,
  dateISO,
  cities,
  results,
  total,
  bottomInset,
  onExit,
  onPlayAgain,
  onRoundPress,
  onShowResults,
  moreAchievements,
}: {
  mode: 'daily' | 'practice';
  /** The daily's date, for the share text. */
  dateISO?: string;
  cities: City[];
  results: RoundResult[];
  total: number;
  bottomInset: number;
  onExit: () => void;
  onPlayAgain?: () => void;
  onRoundPress: (i: number) => void;
  onShowResults: () => void;
  /** Unlocked by this game beyond the popups (plan 11.2): one line, opening the achievements. */
  moreAchievements: number;
}) {
  // Every button in the row gets the same light tap.
  const tap = (action?: () => void) => () => {
    HapticManager.mapGame.button();
    action?.();
  };
  // The same text the Word Fury results screen shares (MapGameResults).
  const share = async () => {
    try {
      await Share.share({
        message: buildShareText(results.map((r) => r.points), total, mode === 'daily' ? dateISO : undefined),
      });
    } catch {
      // The share sheet was dismissed or unavailable.
    }
  };

  return (
    <Animated.View entering={FadeIn.duration(300)} style={[styles.summary, { paddingBottom: bottomInset + 16 }]}>
      <Text style={styles.summaryTitle}>{mode === 'daily' ? "Today's map" : 'Game over'}</Text>
      <Text style={styles.summaryScore}>
        {total} <Text style={styles.summaryMax}>/ {formatNumber(MAX_GAME_SCORE)}</Text>
      </Text>
      {results.map((r, i) => (
        <Pressable
          key={i}
          onPress={() => onRoundPress(i)}
          style={({ pressed }) => [styles.summaryRow, pressed && styles.summaryRowPressed]}
          accessibilityRole="button"
          accessibilityLabel={`Show round ${i + 1}, ${cities[i]?.name}, on the globe`}
        >
          <View style={[styles.summaryDot, { backgroundColor: pointsColor(r.points) }]} />
          <Text style={styles.summaryCity} numberOfLines={1}>
            {cities[i]?.name}
          </Text>
          <Text style={styles.summaryKm}>{formatNumber(r.km)} km</Text>
          <Text style={styles.summaryPts}>{r.score}</Text>
        </Pressable>
      ))}
      {moreAchievements > 0 && (
        <Pressable
          onPress={() => router.push({ pathname: '/mapgame', params: { tab: 'stats' } })}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.moreAchievements}>
            +{moreAchievements} more {moreAchievements === 1 ? 'achievement' : 'achievements'} ›
          </Text>
        </Pressable>
      )}
      {mode === 'daily' && <Text style={styles.summaryNote}>New cities at midnight.</Text>}
      <View style={styles.summaryButtons}>
        <Pressable style={[styles.button, styles.buttonFlex]} onPress={tap(onShowResults)} accessibilityRole="button">
          <Text style={styles.buttonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Results</Text>
        </Pressable>
        {mode === 'practice' && onPlayAgain && (
          <Pressable
            style={[styles.button, styles.buttonFlex, styles.buttonStrong]}
            onPress={tap(onPlayAgain)}
            accessibilityRole="button"
          >
            <Text style={[styles.buttonText, styles.buttonTextStrong]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Play again</Text>
          </Pressable>
        )}
        <Pressable style={[styles.button, styles.buttonFlex]} onPress={tap(onExit)} accessibilityRole="button">
          <Text style={styles.buttonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Done</Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.buttonSquare]}
          onPress={tap(share)}
          accessibilityRole="button"
          accessibilityLabel="Share result"
        >
          <ShareIcon size={20} color="#ffffff" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const BUTTON_HEIGHT = 44;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#04060c' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 44 },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', color: '#ffffff', fontSize: 18, fontWeight: '700' },
  prompt: { paddingHorizontal: 16, paddingTop: 12 },
  hint: { color: '#ffd23f', fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  globeArea: { flex: 1, overflow: 'hidden' },
  errorWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  errorText: { color: '#ff8a8a', fontSize: 13, paddingHorizontal: 24, textAlign: 'center' },
  pin: {
    position: 'absolute',
    left: -7,
    top: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#ff4d5e',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  cityDot: {
    position: 'absolute',
    left: -8,
    top: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#4ecca3',
    borderWidth: 2.5,
    borderColor: '#ffffff',
  },
  oldPin: {
    position: 'absolute',
    left: -4,
    top: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,77,94,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  oldCity: {
    position: 'absolute',
    left: -4,
    top: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(78,204,163,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  distanceBubble: { position: 'absolute', left: -55, top: -32, width: 110, alignItems: 'center' },
  distanceText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  // Outside the globe's gesture area (a sibling drawn on top), so pressing it
  // can never also place a pin under it.
  lockWrap: { position: 'absolute', left: 20, right: 20 },
  lockButton: {
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffd23f',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  lockButtonIdle: {
    backgroundColor: 'rgba(10,14,26,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
    shadowOpacity: 0,
  },
  lockButtonPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  lockText: { color: '#1a1a1a', fontSize: 19, fontWeight: '900', letterSpacing: 0.3 },
  lockTextIdle: { color: '#b8c4d9', fontSize: 15, fontWeight: '700', letterSpacing: 0 },
  // Opaque and laid out below the globe area (not over it), so the globe is
  // framed in the space above and no pin hides behind the panel.
  summary: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: '#0a0e1a',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  summaryTitle: { color: '#b8c4d9', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  summaryScore: {
    color: '#ffffff',
    fontSize: 44,
    fontWeight: '900',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginBottom: 10,
  },
  summaryMax: { color: '#b8c4d9', fontSize: 20, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 6, borderRadius: 10 },
  summaryRowPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  summaryDot: { width: 12, height: 12, borderRadius: 6, marginRight: 10 },
  summaryCity: { flex: 1, color: '#ffffff', fontSize: 15, fontWeight: '700' },
  summaryKm: { color: '#b8c4d9', fontSize: 14, marginRight: 14, fontVariant: ['tabular-nums'] },
  summaryPts: { color: '#ffffff', fontSize: 15, fontWeight: '800', width: 40, textAlign: 'right', fontVariant: ['tabular-nums'] },
  summaryNote: { color: '#b8c4d9', fontSize: 13, textAlign: 'center', marginTop: 10 },
  moreAchievements: { color: '#ffd23f', fontSize: 14, fontWeight: '800', textAlign: 'center', marginTop: 10 },
  summaryButtons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  // One fixed height so the text buttons and the square share button match.
  button: {
    height: BUTTON_HEIGHT,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  // The text buttons split the row equally; the share button stays square.
  buttonFlex: { flex: 1 },
  buttonSquare: { width: BUTTON_HEIGHT, paddingHorizontal: 0 },
  buttonStrong: { backgroundColor: '#ffd23f', borderColor: '#ffd23f' },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  buttonTextStrong: { color: '#1a1a1a' },
});
