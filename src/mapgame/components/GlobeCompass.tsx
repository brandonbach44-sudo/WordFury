// Compass button for a twisted globe (plan 7.0 item 3): shows in the top
// right of the globe area only while the globe is turned off north up, its
// needle pointing to north. Tapping it eases back to north up with a light
// tap. Render it as a sibling of the globe's GestureDetector (not inside it),
// so pressing it can never also place a pin.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { HapticManager } from '../../shared/HapticManager';
import { GlobeController } from '../globe/GlobeController';

export function GlobeCompass({ controller, top = 10 }: { controller: GlobeController; top?: number }) {
  const [shown, setShown] = useState(false);
  const roll = useSharedValue(0);

  useEffect(() => {
    return controller.addFrameListener(() => {
      roll.set(controller.roll);
      const rolled = controller.isRolled();
      setShown((was) => (was === rolled ? was : rolled));
    });
  }, [controller, roll]);

  // The picture is turned clockwise by roll, so north on screen is too.
  const needle = useAnimatedStyle(() => ({ transform: [{ rotate: `${roll.get()}rad` }] }));

  if (!shown) return null;
  return (
    <Pressable
      onPress={() => {
        HapticManager.mapGame.straighten();
        controller.straighten();
      }}
      hitSlop={8}
      style={[styles.button, { top }]}
      accessibilityRole="button"
      accessibilityLabel="Turn the globe back to north up"
    >
      <Animated.View style={[styles.needle, needle]}>
        <Text style={styles.n} allowFontScaling={false}>
          N
        </Text>
        <Animated.View style={styles.north} />
        <Animated.View style={styles.south} />
      </Animated.View>
    </Pressable>
  );
}

const SIZE = 40;
const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: 12,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: 'rgba(10,14,26,0.8)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  needle: { width: SIZE, height: SIZE, alignItems: 'center' },
  n: { position: 'absolute', top: 1, color: '#ffffff', fontSize: 9, fontWeight: '900' },
  north: {
    position: 'absolute',
    top: 12,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#ff5e6c',
  },
  south: {
    position: 'absolute',
    top: 20,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#d6deec',
  },
});
