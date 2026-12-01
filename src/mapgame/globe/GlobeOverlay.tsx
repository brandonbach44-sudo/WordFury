// React Native views laid over the GL globe, positioned each rendered frame
// by projecting their lat/lng to the screen (MAP_GAME_PLAN.md 4.7). Text stays
// crisp and styling stays plain RN. Positions go through a Reanimated shared
// value so moving them never re-renders React.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { cameraBasis, project } from './camera';
import { Rect, shouldHideLabel } from './labelRules';
import { GlobeController } from './GlobeController';

export interface GlobeAnchor {
  key: string;
  lat: number;
  lng: number;
  /** Rendered with the anchor point at its top-left corner (0, 0). */
  children: React.ReactNode;
  /** Lift above the surface, in earth radii (default 1). */
  radius?: number;
  /**
   * A card: drawn as a box above the point (below it near the top edge),
   * clamped to stay inside the globe area. Children are laid out normally
   * inside the box, which is measured on layout.
   */
  card?: boolean;
  /** For a card: a point to keep clear (the pin). The card goes on the far side of the anchor from it. */
  awayFrom?: { lat: number; lng: number };
  /**
   * A label along a line between two points: hidden when the line is short on
   * screen or the label's box (relative to the anchor point) would overlap
   * either point or a card (plan 6.5 item 3).
   */
  label?: {
    box: Rect;
    between: [{ lat: number; lng: number }, { lat: number; lng: number }];
  };
}

const CARD_GAP = 16;
const CARD_MARGIN = 8;

const STRIDE = 3; // x, y, opacity

/** Facing below 0.05 is hidden; fades in over the next 0.1. */
function facingOpacity(facing: number): number {
  return Math.max(0, Math.min(1, (facing - 0.05) / 0.1));
}

function AnchorView({
  index,
  positions,
  children,
  card,
  onMeasure,
}: {
  index: number;
  positions: SharedValue<number[]>;
  children: React.ReactNode;
  card?: boolean;
  onMeasure?: (w: number, h: number) => void;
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
  if (card) {
    return (
      <Animated.View
        pointerEvents="none"
        style={[styles.card, style]}
        onLayout={(e) => onMeasure?.(e.nativeEvent.layout.width, e.nativeEvent.layout.height)}
      >
        {children}
      </Animated.View>
    );
  }
  return (
    <Animated.View pointerEvents="none" style={[styles.anchor, style]}>
      {children}
    </Animated.View>
  );
}

export function GlobeOverlay({ controller, anchors }: { controller: GlobeController; anchors: GlobeAnchor[] }) {
  const positions = useSharedValue<number[]>([]);
  const anchorsRef = useRef(anchors);
  const cardSizes = useRef(new Map<string, { w: number; h: number }>());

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
      const cardRects: Rect[] = [];
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const p = project(view, a.lat, a.lng, b, a.radius ?? 1);
        let x = p.x;
        let y = p.y;
        if (a.card) {
          const size = cardSizes.current.get(a.key);
          if (!size) {
            // Not measured yet: keep it hidden until its size is known.
            out[i * STRIDE] = -9999;
            out[i * STRIDE + 1] = -9999;
            out[i * STRIDE + 2] = 0;
            continue;
          }
          x = Math.max(CARD_MARGIN, Math.min(view.width - size.w - CARD_MARGIN, p.x - size.w / 2));
          const above = p.y - size.h - CARD_GAP;
          const below = p.y + CARD_GAP;
          const fitsAbove = above >= CARD_MARGIN;
          const fitsBelow = below + size.h <= view.height - CARD_MARGIN;
          // Prefer above, unless the point to keep clear is above the anchor.
          const avoid = a.awayFrom ? project(view, a.awayFrom.lat, a.awayFrom.lng, b) : null;
          const wantBelow = !!avoid && avoid.y < p.y;
          if (wantBelow ? fitsBelow || !fitsAbove : !fitsAbove && fitsBelow) {
            y = Math.min(view.height - size.h - CARD_MARGIN, below);
          } else {
            y = Math.max(CARD_MARGIN, above);
          }
          if (p.facing > 0.05) cardRects.push({ x, y, w: size.w, h: size.h });
        }
        out[i * STRIDE] = x;
        out[i * STRIDE + 1] = y;
        out[i * STRIDE + 2] = facingOpacity(p.facing);
      }
      // Labels last, once the cards are placed.
      for (let i = 0; i < list.length; i++) {
        const l = list[i].label;
        if (!l) continue;
        const x = out[i * STRIDE];
        const y = out[i * STRIDE + 1];
        const pa = project(view, l.between[0].lat, l.between[0].lng, b);
        const pb = project(view, l.between[1].lat, l.between[1].lng, b);
        const box = { x: x + l.box.x, y: y + l.box.y, w: l.box.w, h: l.box.h };
        if (shouldHideLabel(box, pa, pb, cardRects)) out[i * STRIDE + 2] = 0;
      }
      positions.set(out);
    });
  }, [controller, positions]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {anchors.map((a, i) => (
        <AnchorView
          key={a.key}
          index={i}
          positions={positions}
          card={a.card}
          onMeasure={(w, h) => {
            const prev = cardSizes.current.get(a.key);
            if (prev && prev.w === w && prev.h === h) return;
            cardSizes.current.set(a.key, { w, h });
            controller.requestRender();
          }}
        >
          {a.children}
        </AnchorView>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'visible' },
  card: { position: 'absolute', left: 0, top: 0 },
});
