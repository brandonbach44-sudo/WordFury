// Camera math for the globe, without three.js, so the gesture code and the
// unit tests can raycast and project cheaply (MAP_GAME_PLAN.md 4.2 and 4.4).
//
// The camera always looks at the globe center from latLngToVec3(lat, lng) *
// dist, with north up (0, 1, 0), then rolls by `roll` around its view axis
// (the two-finger twist, plan 7.0 item 3). This builds exactly the same
// basis as three.js Object3D.lookAt followed by camera.rotateZ(roll), so the
// RN overlays line up with the GL picture.

import { EARTH_RADIUS_KM, LatLng, Vec3, latLngToVec3, toRad, vec3ToLatLng } from '../utils/geo';

export const FOV_Y_DEG = 40;
export const MAX_CAM_LAT = 80;

export interface CameraView {
  /** Point at the center of the screen. */
  lat: number;
  lng: number;
  /** Camera distance from the globe center, in earth radii. */
  dist: number;
  /** Viewport size in points. */
  width: number;
  height: number;
  /**
   * Twist in radians: the picture is turned this far clockwise on screen.
   * 0 (or missing) is north up.
   */
  roll?: number;
}

export interface CameraBasis {
  pos: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  tanX: number;
  tanY: number;
}

export function tanHalfFovY(): number {
  return Math.tan(toRad(FOV_Y_DEG) / 2);
}

export function tanHalfFovX(width: number, height: number): number {
  return tanHalfFovY() * (width / Math.max(1, height));
}

export function cameraBasis(v: CameraView): CameraBasis {
  const c = latLngToVec3(v.lat, v.lng);
  const pos: Vec3 = [c[0] * v.dist, c[1] * v.dist, c[2] * v.dist];
  const forward: Vec3 = [-c[0], -c[1], -c[2]];
  // right = normalize(forward x worldUp), worldUp = (0, 1, 0)
  let rx = -forward[2];
  let rz = forward[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const right: Vec3 = [rx, 0, rz];
  // up = right x forward
  let up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const tanY = tanHalfFovY();
  const tanX = tanY * (v.width / Math.max(1, v.height));
  const roll = v.roll ?? 0;
  if (roll === 0) return { pos, forward, right, up, tanX, tanY };
  // Roll around the view axis, as camera.rotateZ(roll) does in three.js:
  // right turns toward up, which turns the picture clockwise on screen.
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const r2: Vec3 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
  up = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
  return { pos, forward, right: r2, up, tanX, tanY };
}

/** The lat/lng under a screen point, or null if the ray misses the globe. */
export function raycast(v: CameraView, px: number, py: number, b: CameraBasis = cameraBasis(v)): LatLng | null {
  const nx = (2 * px) / v.width - 1;
  const ny = 1 - (2 * py) / v.height;
  const a = nx * b.tanX;
  const c = ny * b.tanY;
  let dx = b.right[0] * a + b.up[0] * c + b.forward[0];
  let dy = b.right[1] * a + b.up[1] * c + b.forward[1];
  let dz = b.right[2] * a + b.up[2] * c + b.forward[2];
  const dl = Math.hypot(dx, dy, dz);
  dx /= dl;
  dy /= dl;
  dz /= dl;
  const o = b.pos;
  const bb = o[0] * dx + o[1] * dy + o[2] * dz;
  const cc = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1;
  const disc = bb * bb - cc;
  if (disc < 0) return null;
  const t = -bb - Math.sqrt(disc);
  if (t < 0) return null;
  return vec3ToLatLng(o[0] + t * dx, o[1] + t * dy, o[2] + t * dz);
}

export interface Projected {
  x: number;
  y: number;
  /** dot(surface normal, direction to camera). Below about 0.05 = behind the globe. */
  facing: number;
}

/** Screen position of a point on the globe (radius 1 by default). */
export function project(v: CameraView, lat: number, lng: number, b: CameraBasis = cameraBasis(v), radius = 1): Projected {
  const n = latLngToVec3(lat, lng);
  const p: Vec3 = [n[0] * radius, n[1] * radius, n[2] * radius];
  const d: Vec3 = [p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2]];
  const dl = Math.hypot(d[0], d[1], d[2]) || 1;
  const facing = -(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / dl;
  const cz = d[0] * b.forward[0] + d[1] * b.forward[1] + d[2] * b.forward[2];
  const cx = d[0] * b.right[0] + d[1] * b.right[1] + d[2] * b.right[2];
  const cy = d[0] * b.up[0] + d[1] * b.up[1] + d[2] * b.up[2];
  if (cz <= 1e-6) return { x: -9999, y: -9999, facing: -1 };
  const ndcX = cx / cz / b.tanX;
  const ndcY = cy / cz / b.tanY;
  return { x: ((ndcX + 1) / 2) * v.width, y: ((1 - ndcY) / 2) * v.height, facing };
}

/**
 * Central angle (radians) from the screen center to where a ray at `alpha`
 * off-axis hits the globe, from distance `dist`. Null when the ray misses.
 * Law of sines in the triangle (center, camera, hit point).
 */
export function centralAngleAt(dist: number, alpha: number): number | null {
  const s = dist * Math.sin(alpha);
  if (s > 1) return null;
  return Math.asin(s) - alpha;
}

/** Inverse of centralAngleAt: the distance at which a ray at `alpha` hits at angle `theta`. */
export function distForCentralAngle(theta: number, alpha: number): number {
  return Math.sin(theta + alpha) / Math.sin(alpha);
}

/**
 * Km of ground across the screen width at the center. When the screen edge
 * is off the globe, returns the globe's visible width (horizon to horizon).
 */
export function kmAcross(v: CameraView): number {
  const alpha = Math.atan(tanHalfFovX(v.width, v.height));
  const theta = centralAngleAt(v.dist, alpha);
  if (theta === null) return 2 * Math.acos(1 / v.dist) * EARTH_RADIUS_KM;
  return 2 * theta * EARTH_RADIUS_KM;
}

/** True when the screen's left and right edges are on the globe (zoomed in past the whole-globe view). */
export function edgesOnGlobe(v: CameraView): boolean {
  return centralAngleAt(v.dist, Math.atan(tanHalfFovX(v.width, v.height))) !== null;
}

/** Camera distance that shows `km` across the screen width. */
export function distForKmAcross(km: number, width: number, height: number): number {
  const alpha = Math.atan(tanHalfFovX(width, height));
  return distForCentralAngle(km / EARTH_RADIUS_KM / 2, alpha);
}

/** The smaller half-field-of-view tangent (width on a phone in portrait). */
function tanHalfMin(width: number, height: number): number {
  return Math.min(tanHalfFovX(width, height), tanHalfFovY());
}

/** Camera distance at which the globe's diameter fills `fraction` of the smaller screen side. */
export function distForGlobeFit(fraction: number, width: number, height: number): number {
  return 1 / Math.sin(Math.atan(fraction * tanHalfMin(width, height)));
}

/**
 * Camera distance that keeps points `halfAngle` radians from the center
 * inside `fraction` of the smaller screen side.
 */
export function distToFrame(halfAngle: number, fraction: number, width: number, height: number): number {
  const t = fraction * tanHalfMin(width, height);
  return Math.cos(halfAngle) + Math.sin(halfAngle) / t;
}

/**
 * Camera center and distance that frame a set of points (the game-over globe:
 * every guess and its city). The center is the normalized mean of the points
 * on the sphere; the distance keeps the point farthest from it inside
 * `fraction` of the smaller screen side, or is Infinity when that point is
 * near or past the horizon (callers clamp to the whole-globe distance).
 */
export function framePoints(
  points: LatLng[],
  fraction: number,
  width: number,
  height: number,
): { center: LatLng; dist: number } {
  if (points.length === 0) return { center: { lat: 0, lng: 0 }, dist: Infinity };
  const vs = points.map((p) => latLngToVec3(p.lat, p.lng));
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const v of vs) {
    sx += v[0];
    sy += v[1];
    sz += v[2];
  }
  const len = Math.hypot(sx, sy, sz);
  // Points spread evenly around the globe have no meaningful middle: use the
  // first one.
  const c: Vec3 = len < 1e-6 ? vs[0] : [sx / len, sy / len, sz / len];
  let halfAngle = 0;
  for (const v of vs) {
    const d = Math.max(-1, Math.min(1, v[0] * c[0] + v[1] * c[1] + v[2] * c[2]));
    halfAngle = Math.max(halfAngle, Math.acos(d));
  }
  const center = vec3ToLatLng(c[0], c[1], c[2]);
  // Past about 80 degrees the farthest point is at the globe's edge anyway.
  const dist = halfAngle >= toRad(80) ? Infinity : distToFrame(halfAngle, fraction, width, height);
  return { center, dist };
}

/** Degrees of surface spanned by the screen height (for the off-globe drag fallback). */
export function visibleSpanDegY(dist: number): number {
  const alpha = Math.atan(tanHalfFovY());
  const theta = centralAngleAt(dist, alpha);
  const half = theta === null ? Math.acos(1 / dist) : theta;
  return (2 * half * 180) / Math.PI;
}

/**
 * A screen drag (dx right, dy down, in points) turned into the north-up
 * frame: undo the twist so the degrees-per-pixel drag still moves the globe
 * the way the finger moves.
 */
export function unrollScreenDelta(dx: number, dy: number, roll: number): { dx: number; dy: number } {
  if (!roll) return { dx, dy };
  // The picture is turned clockwise by roll, so turn the finger's motion
  // counter-clockwise by the same angle (with y pointing up for the math).
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const x = dx;
  const y = -dy;
  return { dx: x * c - y * s, dy: -(x * s + y * c) };
}
