// React Native views laid over the GL globe, positioned each rendered frame
// by projecting their lat/lng to the screen (MAP_GAME_PLAN.md 4.7). Text stays
// crisp and styling stays plain RN. Positions go through a Reanimated shared
// value so moving them never re-renders React.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { cameraBasis, project } from './camera';
import { GlobeController } from './GlobeController';

export interface GlobeAnchor {
  key: string;
  lat: number;
  lng: number;
  /** Rendered with the anchor point at its top-left corner (0, 0). */
  children: React.ReactNode;
  /** Lift above the surface, in earth radii (default 1). */
  radius?: number;
}

const STRIDE = 3; // x, y, opacity

/** Facing below 0.05 is hidden; fades in over the next 0.1. */
function facingOpacity(facing: number): number {
  return Math.max(0, Math.min(1, (facing - 0.05) / 0.1));
}

function AnchorView({
  index,
  positions,
  children,
}: {
  index: number;
  positions: SharedValue<number[]>;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const a = positions.get();
    const i = index * STRIDE;
    const o = a[i + 2] ?? 0;
    return {
      opacity: o,
      transform: [{ translateX: a[i] ?? -9999 }, { translateY: a[i + 1] ?? -9999 }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.anchor, style]}>
      {children}
    </Animated.View>
  );
}

export function GlobeOverlay({ controller, anchors }: { controller: GlobeController; anchors: GlobeAnchor[] }) {
  const positions = useSharedValue<number[]>([]);
  const anchorsRef = useRef(anchors);

  useEffect(() => {
    anchorsRef.current = anchors;
    // New or moved anchors need a frame to get their positions.
    controller.requestRender();
  }, [anchors, controller]);

  useEffect(() => {
    return controller.addFrameListener((view) => {
      if (view.width <= 0) return;
      const list = anchorsRef.current;
      const b = cameraBasis(view);
      const out = new Array<number>(list.length * STRIDE);
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const p = project(view, a.lat, a.lng, b, a.radius ?? 1);
        out[i * STRIDE] = p.x;
        out[i * STRIDE + 1] = p.y;
        out[i * STRIDE + 2] = facingOpacity(p.facing);
      }
      positions.set(out);
    });
  }, [controller, positions]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {anchors.map((a, i) => (
        <AnchorView key={a.key} index={i} positions={positions}>
          {a.children}
        </AnchorView>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'visible' },
});
