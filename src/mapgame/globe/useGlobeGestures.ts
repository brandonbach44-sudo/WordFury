// Globe gestures (MAP_GAME_PLAN.md 4.5): one finger pan with grab feel and
// momentum, pinch zoom, and a quick tap to pin. A drag can never pin: the tap
// fails as soon as the finger moves 10 pt or the pan activates at 8 pt.
//
// Callbacks run on the JS thread (.runOnJS(true)) and write straight into the
// controller; the render loop reads it.
import { useEffect, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { LatLng } from '../utils/geo';
import { GlobeController } from './GlobeController';

interface Handlers {
  onPin: (p: LatLng) => void;
  onMissGlobe: () => void;
}

export function useGlobeGestures(controller: GlobeController, handlers: Handlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  return useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minDistance(8)
      .maxPointers(1)
      .onStart((e) => controller.panBegin(e.x, e.y))
      .onUpdate((e) => controller.panUpdate(e.x, e.y))
      .onEnd(() => controller.panEnd());

    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => controller.pinchBegin())
      .onUpdate((e) => controller.pinchUpdate(e.scale, e.focalX, e.focalY))
      .onFinalize(() => controller.pinchEnd());

    const tap = Gesture.Tap()
      .runOnJS(true)
      .numberOfTaps(1)
      .maxDuration(250)
      .maxDistance(10)
      // Fires on touch down: stops a coasting globe, and marks the touch so
      // it can never drop a pin.
      .onBegin(() => controller.touchDown())
      .onEnd((e, success) => {
        if (!success || e.numberOfPointers > 1) return;
        const hit = controller.tap(e.x, e.y);
        if (hit === 'ignored') return;
        if (hit) handlersRef.current.onPin(hit);
        else handlersRef.current.onMissGlobe();
      });

    return Gesture.Race(Gesture.Simultaneous(pan, pinch), tap);
  }, [controller]);
}
