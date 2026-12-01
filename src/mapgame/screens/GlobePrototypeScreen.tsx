// Phase 0 globe test screen (MAP_GAME_PLAN.md section 5). For Brandon to try
// the globe on his iPhone before any game is built on it:
//   - the globe (texture, edge darkening, atmosphere, space background)
//   - pan with grab feel and momentum, pinch with limits, tap to pin
//   - a debug readout: tapped lat/lng, country, zoom in km across, fps
//   - markers at six test cities
//   - "Test reveal": fly to Tokyo, draw the arc from the last pin, count the
//     distance up, highlight Japan
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { HapticManager } from '../../shared/HapticManager';
import { GlobeController } from '../globe/GlobeController';
import { GlobeCanvasMemo, GlobeSettings, SPACE_FALLBACK, createReveal } from '../globe/GlobeScene';
import { GlobeAnchor, GlobeOverlay } from '../globe/GlobeOverlay';
import { useGlobeGestures } from '../globe/useGlobeGestures';
import { distToFrame, kmAcross } from '../globe/camera';
import { releaseGlobeTextures } from '../globe/textures';
import { countryName, loadCountryMap } from '../globe/countryMap';
import { CountryMap, countryAt, isNearCountry } from '../utils/countryLookup';
import { EARTH_RADIUS_KM, LatLng, greatCircleMidpoint, haversineKm } from '../utils/geo';

const TEST_CITIES = [
  { name: 'London', lat: 51.507, lng: -0.128 },
  { name: 'New York', lat: 40.71427, lng: -74.00597 },
  { name: 'Tokyo', lat: 35.6895, lng: 139.69171 },
  { name: 'Sydney', lat: -33.86785, lng: 151.20732 },
  { name: 'Cape Town', lat: -33.92584, lng: 18.42322 },
  { name: 'Rio', lat: -22.90642, lng: -43.18223 },
];

/** The fixed city for "Test reveal". mapId 64 = Japan. */
const REVEAL_CITY = { name: 'Tokyo', lat: 35.6895, lng: 139.69171, mapId: 64 };

const SPACE_BG = require('../../../assets/mapgame/space-bg.png');

function formatKm(km: number): string {
  return Math.round(km)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

interface TapInfo {
  lat: number;
  lng: number;
  countryId: number | null;
}

export function MapGlobePrototypeScreen() {
  const insets = useSafeAreaInsets();

  const controller = useMemo(() => new GlobeController(), []);
  const reveal = useMemo(createReveal, []);
  const settings = useMemo<GlobeSettings>(
    () => ({ screenWidth: 0, screenHeight: 0, viewX: 0, viewY: 0, dprCap: 3 }),
    [],
  );

  // Native (3x on most iPhones) by default: drawn straight to the screen with
  // expo-gl's own anti-aliasing. 2 is the plan's cap, kept as a comparison.
  const [dprCap, setDprCap] = useState(3);
  const [zoomKm, setZoomKm] = useState(1500);
  const [showMarkers, setShowMarkers] = useState(true);
  const [pins, setPins] = useState<LatLng[]>([]);
  const [lastTap, setLastTap] = useState<TapInfo | null>(null);
  const [message, setMessage] = useState('Tap the globe to drop a pin');
  const [revealCity, setRevealCity] = useState(false);
  const [revealKm, setRevealKm] = useState<number | null>(null);
  const [revealMid, setRevealMid] = useState<LatLng | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countryMap = useRef<CountryMap | null>(null);
  const missHintShown = useRef(false);

  // ---- Settings into the scene ----
  useEffect(() => {
    settings.dprCap = dprCap;
    controller.requestRender();
  }, [dprCap, settings, controller]);

  useEffect(() => {
    controller.setZoomInKm(zoomKm);
  }, [zoomKm, controller]);

  useEffect(() => {
    controller.onZoomLimit = () => HapticManager.light();
  }, [controller]);

  // ---- Country map for the readout ----
  useEffect(() => {
    loadCountryMap()
      .then((m) => {
        countryMap.current = m;
      })
      .catch((e) => setError(`Country map: ${String(e)}`));
  }, []);

  // Free the big textures when leaving.
  useEffect(() => {
    return () => {
      controller.clearTweens();
      releaseGlobeTextures();
    };
  }, [controller]);

  // ---- Prompt shake ----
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

  // ---- Gestures ----
  const onPin = useCallback(
    (p: LatLng) => {
      HapticManager.medium();
      const m = countryMap.current;
      setLastTap({ lat: p.lat, lng: p.lng, countryId: m ? countryAt(m, p.lat, p.lng) : null });
      setPins((prev) => [...prev, p]);
      setMessage('Pin dropped');
    },
    [],
  );

  const onMissGlobe = useCallback(() => {
    doShake();
    if (!missHintShown.current) {
      missHintShown.current = true;
      setMessage('Tap the globe');
    }
  }, [doShake]);

  const gestureHandlers = useMemo(() => ({ onPin, onMissGlobe }), [onPin, onMissGlobe]);
  const gesture = useGlobeGestures(controller, gestureHandlers);

  // The screen root fills the window; the globe area is its direct child, so
  // its layout x/y is its position on screen.
  const onScreenLayout = useCallback(
    (e: LayoutChangeEvent) => {
      settings.screenWidth = e.nativeEvent.layout.width;
      settings.screenHeight = e.nativeEvent.layout.height;
      controller.requestRender();
    },
    [settings, controller],
  );

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { x, y, width, height } = e.nativeEvent.layout;
      settings.viewX = x;
      settings.viewY = y;
      controller.setViewport(width, height);
    },
    [settings, controller],
  );

  const onReady = useCallback(() => setReady(true), []);
  const onSceneError = useCallback((e: unknown) => setError(`Globe: ${String(e)}`), []);

  // ---- Test reveal ----
  const runReveal = useCallback(() => {
    const pin = pins[pins.length - 1];
    if (!pin) {
      setMessage('Drop a pin first, then Test reveal');
      doShake();
      return;
    }
    if (controller.inputLocked) return;
    controller.inputLocked = true;
    controller.stopMotion();
    controller.clearTweens();

    const city = REVEAL_CITY;
    const km = haversineKm(pin, city);
    const mid = greatCircleMidpoint(pin, city);
    const halfAngle = km / EARTH_RADIUS_KM / 2;
    const dist =
      km > 10000
        ? controller.maxDist * 0.97
        : distToFrame(halfAngle, 0.7, controller.width, controller.height);

    setRevealCity(false);
    setRevealKm(0);
    setRevealMid(mid);
    const m = countryMap.current;
    const inCountry = m ? isNearCountry(m, pin.lat, pin.lng, city.mapId) : false;
    setMessage(`Where is ${city.name}?${inCountry ? ' (pin is in Japan)' : ''}`);

    reveal.arcFrom = pin;
    reveal.arcTo = city;
    reveal.arcVersion++;
    reveal.arcProgress = 0;
    reveal.highlightId = city.mapId;
    reveal.highlightStrength = 0;

    controller.flyTo(mid, dist, 900);
    // Short beat, then the arc draws while the distance counts up and the
    // country fades in.
    controller.addTween(
      300,
      () => {},
      () => {
        controller.addTween(
          1200,
          (t) => {
            const e = easeOutCubic(t);
            reveal.arcProgress = e;
            reveal.highlightStrength = 0.35 * e;
            setRevealKm(km * e);
          },
          () => {
            setRevealCity(true);
            setMessage(`${formatKm(km)} km from ${city.name}`);
            HapticManager.success();
            controller.inputLocked = false;
          },
        );
      },
    );
  }, [pins, controller, reveal, doShake]);

  const clearAll = useCallback(() => {
    controller.clearTweens();
    controller.inputLocked = false;
    reveal.arcFrom = null;
    reveal.arcTo = null;
    reveal.arcVersion++;
    reveal.arcProgress = 0;
    reveal.highlightId = 0;
    reveal.highlightStrength = 0;
    setPins([]);
    setLastTap(null);
    setRevealCity(false);
    setRevealKm(null);
    setRevealMid(null);
    setMessage('Tap the globe to drop a pin');
    controller.requestRender();
  }, [controller, reveal]);

  // "Next round" camera move (4.8): ease out to a middle zoom, same center.
  const easeOut = useCallback(() => {
    if (controller.inputLocked) return;
    const midAlt = Math.sqrt((controller.minDist - 1) * (controller.maxDist - 1));
    controller.flyTo({ lat: controller.lat, lng: controller.lng }, 1 + midAlt, 700);
  }, [controller]);

  // ---- Overlay anchors ----
  const anchors = useMemo<GlobeAnchor[]>(() => {
    const list: GlobeAnchor[] = [];
    if (showMarkers) {
      for (const c of TEST_CITIES) {
        list.push({
          key: `city-${c.name}`,
          lat: c.lat,
          lng: c.lng,
          children: (
            <>
              <View style={styles.cityDot} />
              <Text style={styles.cityLabel} numberOfLines={1}>
                {c.name}
              </Text>
            </>
          ),
        });
      }
    }
    if (revealMid && revealKm !== null) {
      list.push({
        key: 'distance',
        lat: revealMid.lat,
        lng: revealMid.lng,
        radius: 1.003,
        children: (
          <View style={styles.distanceBubble}>
            <Text style={styles.distanceText}>{formatKm(revealKm)} km</Text>
          </View>
        ),
      });
    }
    if (revealCity) {
      list.push({
        key: 'reveal-city',
        lat: REVEAL_CITY.lat,
        lng: REVEAL_CITY.lng,
        children: (
          <>
            <View style={styles.revealDot} />
            <Text style={styles.revealLabel}>{REVEAL_CITY.name}</Text>
          </>
        ),
      });
    }
    pins.forEach((p, i) => {
      const latest = i === pins.length - 1;
      list.push({
        key: `pin-${i}`,
        lat: p.lat,
        lng: p.lng,
        children: <View style={latest ? styles.pin : styles.pinOld} />,
      });
    });
    return list;
  }, [showMarkers, pins, revealMid, revealKm, revealCity]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} onLayout={onScreenLayout}>
      {/* Same image and crop as the GL background, so header and globe read as one backdrop. */}
      <Image source={SPACE_BG} resizeMode="cover" style={StyleSheet.absoluteFill} />
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.backButton}
        >
          <ChevronLeft color="#ffffff" size={26} />
        </Pressable>
        <Text style={styles.title}>Globe test</Text>
        <Text style={styles.pinCount}>Pins: {pins.length}</Text>
      </View>

      <Animated.View style={[styles.promptRow, shakeStyle]}>
        <Text style={styles.prompt}>{message}</Text>
      </Animated.View>

      <View style={styles.controls}>
        <Chip label={`Pixel ratio ${dprCap}`} onPress={() => setDprCap((d) => (d === 2 ? 3 : 2))} />
        <Chip label={`Zoom-in ${formatKm(zoomKm)} km`} onPress={() => setZoomKm((k) => (k === 1500 ? 2500 : 1500))} />
        <Chip label={showMarkers ? 'Markers on' : 'Markers off'} onPress={() => setShowMarkers((s) => !s)} />
        <Chip label="Ease out" onPress={easeOut} />
        <Chip label="Clear pins" onPress={clearAll} />
        <Chip label="Test reveal" onPress={runReveal} strong />
      </View>

      <GestureDetector gesture={gesture}>
        <View style={[styles.globeArea, { marginBottom: insets.bottom }]} onLayout={onLayout} collapsable={false}>
          <GlobeErrorBoundary onError={onSceneError}>
            <GlobeCanvasMemo
              style={StyleSheet.absoluteFill}
              controller={controller}
              settings={settings}
              reveal={reveal}
              onReady={onReady}
              onError={onSceneError}
            />
          </GlobeErrorBoundary>
          <GlobeOverlay controller={controller} anchors={anchors} />
          <DebugReadout controller={controller} lastTap={lastTap} dprCap={dprCap} />
          {!ready && !error && (
            <View pointerEvents="none" style={styles.loading}>
              <Text style={styles.loadingText}>Loading Earth...</Text>
            </View>
          )}
          {error && (
            <View pointerEvents="none" style={styles.loading}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </View>
      </GestureDetector>
    </View>
  );
}

/** Keeps a GL or R3F error on screen instead of crashing the app. */
class GlobeErrorBoundary extends React.Component<
  { onError: (e: unknown) => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    this.props.onError(e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Chip({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chip, strong && styles.chipStrong, pressed && styles.chipPressed]}>
      <Text style={[styles.chipText, strong && styles.chipTextStrong]}>{label}</Text>
    </Pressable>
  );
}

/** Polls the controller a few times a second; never causes a GL frame. */
function DebugReadout({
  controller,
  lastTap,
  dprCap,
}: {
  controller: GlobeController;
  lastTap: TapInfo | null;
  dprCap: number;
}) {
  const [stats, setStats] = useState({ fps: 0, frames: 0, km: 0 });
  useEffect(() => {
    const id = setInterval(() => {
      setStats({
        fps: controller.fps(),
        frames: controller.framesRendered,
        km: controller.width > 0 ? kmAcross(controller.view()) : 0,
      });
    }, 250);
    return () => clearInterval(id);
  }, [controller]);

  const country =
    lastTap === null ? '-' : lastTap.countryId === null ? '(map loading)' : `${countryName(lastTap.countryId)} (${lastTap.countryId})`;

  return (
    <View pointerEvents="none" style={styles.readout}>
      <Text style={styles.readoutText}>
        fps {stats.fps} | frames {stats.frames} | dpr {dprCap}
      </Text>
      <Text style={styles.readoutText}>zoom {formatKm(stats.km)} km across</Text>
      <Text style={styles.readoutText}>
        tap {lastTap ? `${lastTap.lat.toFixed(3)}, ${lastTap.lng.toFixed(3)}` : '-'}
      </Text>
      <Text style={styles.readoutText}>country {country}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SPACE_FALLBACK },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 44 },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#ffffff', fontSize: 18, fontWeight: '700', marginLeft: 4 },
  pinCount: { color: '#c9d4e8', fontSize: 14, fontVariant: ['tabular-nums'] },
  promptRow: { paddingHorizontal: 16, paddingBottom: 6 },
  prompt: { color: '#ffffff', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 10, paddingBottom: 8, justifyContent: 'center' },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  chipStrong: { backgroundColor: '#ffd23f', borderColor: '#ffd23f' },
  chipPressed: { opacity: 0.6 },
  chipText: { color: '#e6ecf7', fontSize: 13, fontWeight: '600' },
  chipTextStrong: { color: '#1a1a1a' },
  globeArea: { flex: 1, overflow: 'hidden' },
  readout: {
    position: 'absolute',
    left: 8,
    top: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  readoutText: { color: '#d8e3f5', fontSize: 11, fontVariant: ['tabular-nums'], lineHeight: 15 },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#c9d4e8', fontSize: 15 },
  errorText: { color: '#ff8a8a', fontSize: 13, paddingHorizontal: 24, textAlign: 'center' },
  cityDot: {
    position: 'absolute',
    left: -4,
    top: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#ffd23f',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  cityLabel: {
    position: 'absolute',
    left: 7,
    top: -8,
    width: 90,
    color: '#ffe58a',
    fontSize: 11,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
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
  pinOld: {
    position: 'absolute',
    left: -4,
    top: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,77,94,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
  },
  revealDot: {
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
  revealLabel: {
    position: 'absolute',
    left: 12,
    top: -10,
    width: 100,
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  distanceBubble: {
    position: 'absolute',
    left: -50,
    top: -32,
    width: 100,
    alignItems: 'center',
  },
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
});
