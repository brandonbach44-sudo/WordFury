// The map game's full-screen space background (with the faint FURY
// constellation), used by every map game screen.
//
// Build 59 showed the image laid out at its intrinsic size, 1440 x 3120
// points, so the phone showed only its top-left corner and FURY sat off
// screen (plan 7.0 item 1). An absolute-fill style did not take effect, so
// the image now gets an explicit width and height from the window, pinned
// top-left, and resizeMode "cover" crops it to the screen like any phone
// wallpaper. It cannot fall back to the intrinsic size.
import React from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';

export const SPACE_BG = require('../../../assets/mapgame/space-bg.png');

export function SpaceBackground() {
  const { width, height } = useWindowDimensions();
  return (
    <Image
      source={SPACE_BG}
      resizeMode="cover"
      style={[styles.bg, { width, height }]}
      accessibilityIgnoresInvertColors
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  bg: { position: 'absolute', top: 0, left: 0 },
});
