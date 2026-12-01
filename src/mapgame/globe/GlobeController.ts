// The globe's camera and motion state, as a plain JS object (MAP_GAME_PLAN.md
// 4.1: keep the scene imperative, not React state).
//
// Gestures write into it, the render loop reads it. Anything that changes the
// picture calls requestRender(), which the scene wires to R3F's invalidate(),
// so a still globe renders nothing (4.6).

import { LatLng, Vec3, latLngToVec3, lngDelta, slerp, vec3ToLatLng, wrapLng } from '../utils/geo';
import {
  CameraView,
  MAX_CAM_LAT,
  distForGlobeFit,
  distForKmAcross,
  raycast,
  unrollScreenDelta,
  visibleSpanDegY,
} from './camera';

/** Every feel number in one place, to tune on device. */
export const GLOBE_FEEL = {
  /** Zoomed out: globe diameter as a fraction of the smaller screen side. */
  zoomOutFit: 0.88,
  /** Zoomed in: km across the screen width (4.4). */
  zoomInKm: 1500,
  /** Momentum: velocity window at release, in ms. */
  velocityWindowMs: 70,
  /** Momentum decay time constant in seconds: v *= exp(-dt / tau). */
  momentumTau: 0.35,
  /**
   * Launch threshold, stop threshold and launch cap, in degrees of surface
   * per second at full zoom-out. Scaled down with the visible span as you
   * zoom in, so a flick feels the same in screens per second at any zoom.
   */
  momentumMinLaunch: 20,
  momentumStop: 2,
  momentumMaxLaunch: 360,
  /**
   * The grab feel (point stays under the finger) only applies while both the
   * grabbed point and the point under the finger are within this latitude.
   * Nearer the poles a tiny finger move can swing longitude by 180 degrees, so
   * the drag switches to steady degrees per pixel instead.
   */
  grabMaxLat: 60,
  /** Degrees-per-pixel drag: smallest cos(lat) used to scale longitude (cos 60 = 0.5). */
  minCosLat: 0.5,
  /** Ignore taps this soon after a pinch or twist ends (two fingers lifting). */
  tapAfterTwoFingerMs: 250,
  /** A twist must pass this many degrees before it turns the globe, so a pinch never twists by accident. */
  twistDeadZoneDeg: 4,
  /** The compass eases back to north up over this long. */
  straightenMs: 300,
  /** Below this twist (degrees) the globe counts as north up (no compass). */
  rollShownDeg: 0.5,
};

/** Angle wrapped into (-PI, PI]. */
function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

export type Tween = {
  start: number;
  duration: number;
  update: (t: number) => void;
  done?: () => void;
};

type FlyAnim = {
  from: Vec3;
  to: Vec3;
  fromAlt: number;
  toAlt: number;
  fromRoll: number;
};

function cubicInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class GlobeController {
  lat = 20;
  lng = 0;
  dist = 3;
  width = 0;
  height = 0;
  minDist = 1.2;
  maxDist = 3;
  /** Two-finger twist in radians: the picture is turned this far clockwise. 0 = north up. */
  roll = 0;

  /** Set by the scene to R3F's invalidate(). */
  requestRender: () => void = () => {};
  /** Called once each time a pinch runs into a zoom limit. */
  onZoomLimit: () => void = () => {};

  inputLocked = false;

  // Momentum
  private vLat = 0;
  private vLng = 0;
  private coasting = false;

  // Pan
  private grabbed: LatLng | null = null;
  private lastX = 0;
  private lastY = 0;
  private samples: { t: number; lat: number; lng: number }[] = [];

  // Pinch
  private pinchActive = false;
  private pinchStartAlt = 1;
  private atLimit = false;
  private lastTwoFingerEnd = -1e9;

  // Twist
  private twistActive = false;
  private twistStartRoll = 0;
  /** The gesture's rotation when it passed the dead zone; null until then. */
  private twistEngagedAt: number | null = null;

  // Touch that stopped motion; it must never drop a pin.
  private touchStoppedMotion = false;

  private tweens: Tween[] = [];
  private hasViewport = false;

  // Stats for the debug readout
  framesRendered = 0;
  private frameTimes: number[] = [];

  view(): CameraView {
    return { lat: this.lat, lng: this.lng, dist: this.dist, width: this.width, height: this.height, roll: this.roll };
  }

  get altitude(): number {
    return this.dist - 1;
  }

  setViewport(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.updateLimits();
    if (!this.hasViewport) {
      this.dist = this.maxDist;
      this.hasViewport = true;
    }
    this.dist = Math.max(this.minDist, Math.min(this.maxDist, this.dist));
    this.requestRender();
  }

  setZoomInKm(km: number): void {
    GLOBE_FEEL.zoomInKm = km;
    this.updateLimits();
    this.dist = Math.max(this.minDist, Math.min(this.maxDist, this.dist));
    this.requestRender();
  }

  private updateLimits(): void {
    this.maxDist = distForGlobeFit(GLOBE_FEEL.zoomOutFit, this.width, this.height);
    this.minDist = Math.min(this.maxDist, distForKmAcross(GLOBE_FEEL.zoomInKm, this.width, this.height));
  }

  private clampLat(): void {
    if (this.lat > MAX_CAM_LAT) this.lat = MAX_CAM_LAT;
    if (this.lat < -MAX_CAM_LAT) this.lat = -MAX_CAM_LAT;
    this.lng = wrapLng(this.lng);
  }

  /** 0 at full zoom-in, 1 at full zoom-out: visible span relative to zoomed out. */
  private zoomScale(): number {
    return visibleSpanDegY(this.dist) / visibleSpanDegY(this.maxDist);
  }

  isMoving(): boolean {
    return this.coasting || this.tweens.length > 0;
  }

  stopMotion(): void {
    this.coasting = false;
    this.vLat = 0;
    this.vLng = 0;
  }

  // ---- Touch down (any gesture) --------------------------------------------

  /** Call on every touch down. A touch that stops a coasting globe cannot pin. */
  touchDown(): void {
    this.touchStoppedMotion = this.coasting;
    if (this.coasting) {
      this.stopMotion();
      this.requestRender();
    }
  }

  // ---- Pan ------------------------------------------------------------------

  panBegin(x: number, y: number): void {
    if (this.inputLocked || this.pinchActive) return;
    this.stopMotion();
    this.grabbed = raycast(this.view(), x, y);
    this.lastX = x;
    this.lastY = y;
    this.samples = [{ t: now(), lat: this.lat, lng: this.lng }];
  }

  panUpdate(x: number, y: number): void {
    if (this.inputLocked || this.pinchActive) return;
    const near = (p: LatLng | null): p is LatLng => !!p && Math.abs(p.lat) < GLOBE_FEEL.grabMaxLat;
    const under = raycast(this.view(), x, y);
    if (near(under) && near(this.grabbed)) {
      // Keep the grabbed point under the finger. A few correction steps per
      // event converge to well under a pixel.
      for (let i = 0; i < 3; i++) {
        const cur = i === 0 ? under : raycast(this.view(), x, y);
        if (!near(cur)) break;
        const dLat = this.grabbed.lat - cur.lat;
        const dLng = lngDelta(cur.lng, this.grabbed.lng);
        this.lat += dLat;
        this.lng += dLng;
        this.clampLat();
        if (Math.abs(dLat) + Math.abs(dLng) < 1e-5) break;
      }
    } else {
      // Finger in space or near a pole: degrees per pixel, measured in the
      // north-up frame so a twisted globe still follows the finger.
      const degPerPx = visibleSpanDegY(this.dist) / this.height;
      const cosLat = Math.max(GLOBE_FEEL.minCosLat, Math.cos((this.lat * Math.PI) / 180));
      const d = unrollScreenDelta(x - this.lastX, y - this.lastY, this.roll);
      this.lat += d.dy * degPerPx;
      this.lng -= (d.dx * degPerPx) / cosLat;
      this.clampLat();
      // Start grabbing from here once the finger is back on the globe and
      // away from the poles.
      const now = raycast(this.view(), x, y);
      this.grabbed = near(now) ? now : null;
    }
    this.lastX = x;
    this.lastY = y;
    const t = now();
    this.samples.push({ t, lat: this.lat, lng: this.lng });
    if (this.samples.length > 32) this.samples.splice(0, this.samples.length - 32);
    this.requestRender();
  }

  panEnd(): void {
    this.grabbed = null;
    if (this.inputLocked || this.pinchActive || this.samples.length === 0) return;
    const t = now();
    // Oldest sample inside the window (the newest one before it if none).
    let start = this.samples[0];
    for (const s of this.samples) {
      if (s.t <= t - GLOBE_FEEL.velocityWindowMs) start = s;
    }
    const dt = Math.max(0.016, (t - start.t) / 1000);
    let vLat = (this.lat - start.lat) / dt;
    let vLng = lngDelta(start.lng, this.lng) / dt;
    const cosLat = Math.max(GLOBE_FEEL.minCosLat, Math.cos((this.lat * Math.PI) / 180));
    const speed = Math.hypot(vLat, vLng * cosLat);
    const scale = this.zoomScale();
    if (speed < GLOBE_FEEL.momentumMinLaunch * scale) return;
    const cap = GLOBE_FEEL.momentumMaxLaunch * scale;
    if (speed > cap) {
      vLat *= cap / speed;
      vLng *= cap / speed;
    }
    this.vLat = vLat;
    this.vLng = vLng;
    this.coasting = true;
    this.requestRender();
  }

  // ---- Pinch ------------------------------------------------------------------

  pinchBegin(): void {
    if (this.inputLocked) return;
    this.stopMotion();
    this.grabbed = null;
    this.pinchActive = true;
    this.pinchStartAlt = this.altitude;
    this.atLimit = false;
  }

  pinchUpdate(scale: number, focalX: number, focalY: number): void {
    if (this.inputLocked || !this.pinchActive || !(scale > 0)) return;
    const curAlt = this.altitude;
    const wanted = this.pinchStartAlt / scale;
    const minAlt = this.minDist - 1;
    const maxAlt = this.maxDist - 1;
    const newAlt = Math.max(minAlt, Math.min(maxAlt, wanted));
    const clamped = wanted < minAlt - 1e-9 || wanted > maxAlt + 1e-9;
    if (clamped && !this.atLimit) this.onZoomLimit();
    this.atLimit = clamped;
    if (Math.abs(newAlt - curAlt) < 1e-9) return;

    // Anchor on the point between the fingers: move the center toward it by
    // the same fraction the altitude changed.
    const target = raycast(this.view(), focalX, focalY);
    const frac = 1 - newAlt / curAlt;
    this.dist = 1 + newAlt;
    if (target) {
      this.lat += (target.lat - this.lat) * frac;
      this.lng += lngDelta(this.lng, target.lng) * frac;
      this.clampLat();
    }
    this.requestRender();
  }

  pinchEnd(): void {
    if (!this.pinchActive) return;
    this.pinchActive = false;
    this.lastTwoFingerEnd = now();
  }

  // ---- Twist (two-finger rotation, plan 7.0 item 3) ----------------------------

  twistBegin(): void {
    if (this.inputLocked) return;
    this.stopMotion();
    this.twistActive = true;
    this.twistStartRoll = this.roll;
    this.twistEngagedAt = null;
  }

  /** `rotation`: radians turned since the gesture began, clockwise positive. */
  twistUpdate(rotation: number): void {
    if (this.inputLocked || !this.twistActive) return;
    if (this.twistEngagedAt === null) {
      // Dead zone: a pinch wobbles a few degrees; don't turn until it is clearly a twist.
      if (Math.abs(rotation) < (GLOBE_FEEL.twistDeadZoneDeg * Math.PI) / 180) return;
      this.twistEngagedAt = rotation; // start turning from here, with no jump
    }
    this.roll = wrapAngle(this.twistStartRoll + rotation - this.twistEngagedAt);
    this.requestRender();
  }

  twistEnd(): void {
    if (!this.twistActive) return;
    this.twistActive = false;
    this.lastTwoFingerEnd = now();
  }

  /** True when the globe is turned off north up (shows the compass). */
  isRolled(): boolean {
    return Math.abs(this.roll) > (GLOBE_FEEL.rollShownDeg * Math.PI) / 180;
  }

  /** Ease back to north up (the compass button). */
  straighten(duration: number = GLOBE_FEEL.straightenMs): void {
    if (this.roll === 0) return;
    const from = this.roll;
    this.addTween(duration, (t) => {
      this.roll = from * (1 - cubicInOut(t));
    });
  }

  // ---- Tap ------------------------------------------------------------------

  /** The lat/lng a tap lands on; null for space; 'ignored' when it must not count. */
  tap(x: number, y: number): LatLng | null | 'ignored' {
    if (this.inputLocked || this.touchStoppedMotion) return 'ignored';
    if (now() - this.lastTwoFingerEnd < GLOBE_FEEL.tapAfterTwoFingerMs) return 'ignored';
    return raycast(this.view(), x, y);
  }

  // ---- Animation --------------------------------------------------------------

  addTween(duration: number, update: (t: number) => void, done?: () => void): void {
    this.tweens.push({ start: now(), duration, update, done });
    update(0);
    this.requestRender();
  }

  clearTweens(): void {
    this.tweens = [];
  }

  /**
   * Ease the camera to a center and distance (cubic in-out). Any twist eases
   * back to north up on the way, so reveals and new rounds are always north up.
   */
  flyTo(center: LatLng, dist: number, duration: number, done?: () => void): void {
    this.stopMotion();
    const anim: FlyAnim = {
      from: latLngToVec3(this.lat, this.lng),
      to: latLngToVec3(center.lat, center.lng),
      fromAlt: this.altitude,
      toAlt: Math.max(this.minDist, Math.min(this.maxDist, dist)) - 1,
      fromRoll: this.roll,
    };
    this.addTween(
      duration,
      (t) => {
        const e = cubicInOut(t);
        const d = slerp(anim.from, anim.to, e);
        const ll = vec3ToLatLng(d[0], d[1], d[2]);
        this.lat = ll.lat;
        this.lng = ll.lng;
        this.clampLat();
        this.dist = 1 + Math.exp(Math.log(anim.fromAlt) + (Math.log(anim.toAlt) - Math.log(anim.fromAlt)) * e);
        this.roll = anim.fromRoll * (1 - e);
      },
      done,
    );
  }

  /** Advance momentum and tweens. Returns true while anything is still moving. */
  step(dtSeconds: number): boolean {
    const t = now();
    if (this.coasting) {
      const dt = Math.min(0.05, Math.max(0, dtSeconds));
      this.lat += this.vLat * dt;
      this.lng += this.vLng * dt;
      if (this.lat >= MAX_CAM_LAT || this.lat <= -MAX_CAM_LAT) this.vLat = 0;
      this.clampLat();
      const k = Math.exp(-dt / GLOBE_FEEL.momentumTau);
      this.vLat *= k;
      this.vLng *= k;
      const cosLat = Math.max(GLOBE_FEEL.minCosLat, Math.cos((this.lat * Math.PI) / 180));
      if (Math.hypot(this.vLat, this.vLng * cosLat) < GLOBE_FEEL.momentumStop * this.zoomScale()) {
        this.stopMotion();
      }
    }
    if (this.tweens.length > 0) {
      const finished: Tween[] = [];
      for (const tw of this.tweens) {
        const p = Math.min(1, (t - tw.start) / tw.duration);
        tw.update(p);
        if (p >= 1) finished.push(tw);
      }
      if (finished.length > 0) {
        this.tweens = this.tweens.filter((tw) => !finished.includes(tw));
        for (const tw of finished) tw.done?.();
      }
    }
    return this.isMoving();
  }

  // ---- Frame listeners (RN overlays) ------------------------------------------

  private frameListeners = new Set<(view: CameraView) => void>();

  addFrameListener(fn: (view: CameraView) => void): () => void {
    this.frameListeners.add(fn);
    this.requestRender();
    return () => {
      this.frameListeners.delete(fn);
    };
  }

  /** Called by the scene after each rendered frame. */
  emitFrame(): void {
    const v = this.view();
    this.frameListeners.forEach((fn) => fn(v));
  }

  // ---- Stats ------------------------------------------------------------------

  noteFrameRendered(): void {
    this.framesRendered++;
    const t = now();
    this.frameTimes.push(t);
    while (this.frameTimes.length > 0 && this.frameTimes[0] < t - 1000) this.frameTimes.shift();
  }

  /** Frames rendered in the last second (0 when idle). */
  fps(): number {
    const t = now();
    while (this.frameTimes.length > 0 && this.frameTimes[0] < t - 1000) this.frameTimes.shift();
    return this.frameTimes.length;
  }
}
