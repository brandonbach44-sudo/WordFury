// On a perfect pin, faint lines briefly join the FURY stars in the space
// background, then fade (Brandon, December 1, 2026; plan 11.4). Drawn over
// the background with the same "cover" fit as SpaceBackground, so the lines
// meet the stars in the image. Each new playKey plays it once.
import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { FURY_IMAGE_SIZE, FURY_STARS, FURY_STROKES } from '../data/furyConstellation';

/** Fade in, hold, fade out: about 2 seconds in all. */
const FADE_IN_MS = 450;
const HOLD_MS = 900;
const FADE_OUT_MS = 700;
const PEAK_OPACITY = 0.5;

export function FuryConstellation({ playKey }: { playKey: number }) {
  const { width, height } = useWindowDimensions();
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (playKey <= 0) return;
    opacity.set(
      withSequence(
        withTiming(PEAK_OPACITY, { duration: FADE_IN_MS }),
        withDelay(HOLD_MS, withTiming(0, { duration: FADE_OUT_MS })),
      ),
    );
  }, [playKey, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  // Same mapping as resizeMode "cover" on the window: scale up to cover,
  // centred, cropping the overflow.
  const scale = Math.max(width / FURY_IMAGE_SIZE.width, height / FURY_IMAGE_SIZE.height);
  const ox = (width - FURY_IMAGE_SIZE.width * scale) / 2;
  const oy = (height - FURY_IMAGE_SIZE.height * scale) / 2;
  const point = (i: number) => `${ox + FURY_STARS[i][0] * scale},${oy + FURY_STARS[i][1] * scale}`;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width={width} height={height}>
        {FURY_STROKES.map((stroke, i) => (
          <Polyline
            key={i}
            points={stroke.map(point).join(' ')}
            fill="none"
            stroke="#cfe0ff"
            strokeWidth={1.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </Svg>
    </Animated.View>
  );
}
