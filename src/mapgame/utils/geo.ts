// Geometry for the map game globe.
//
// The globe is a unit sphere: 1 unit = 1 earth radius = 6,371 km. These
// conversions match three.js SphereGeometry UVs with an equirectangular
// texture whose left edge is longitude -180 (MAP_GAME_PLAN.md 4.2).

export const EARTH_RADIUS_KM = 6371;

const DEG = Math.PI / 180;

export type Vec3 = [number, number, number];

export interface LatLng {
  lat: number;
  lng: number;
}

export function toRad(deg: number): number {
  return deg * DEG;
}

export function toDeg(rad: number): number {
  return rad / DEG;
}

/** Point on the unit sphere for a latitude and longitude in degrees. */
export function latLngToVec3(lat: number, lng: number): Vec3 {
  const la = lat * DEG;
  const lo = lng * DEG;
  return [Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)];
}

/** Latitude and longitude in degrees for any non-zero vector (normalized here). */
export function vec3ToLatLng(x: number, y: number, z: number): LatLng {
  const len = Math.hypot(x, y, z) || 1;
  const yy = Math.max(-1, Math.min(1, y / len));
  return { lat: Math.asin(yy) / DEG, lng: Math.atan2(-z, x) / DEG };
}

/** Longitude wrapped into [-180, 180). */
export function wrapLng(lng: number): number {
  return (((lng + 180) % 360) + 360) % 360 - 180;
}

/** Shortest signed longitude difference b - a, in (-180, 180]. */
export function lngDelta(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Great-circle distance in km (haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Spherical interpolation between two unit vectors. */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  const omega = Math.acos(d);
  if (omega < 1e-6) {
    return normalize([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  const s = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / s;
  const wb = Math.sin(t * omega) / s;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

/**
 * Points along the great circle from a to b, on a sphere of the given radius.
 * `count` points including both ends.
 */
export function greatCirclePoints(a: LatLng, b: LatLng, count: number, radius = 1): Vec3[] {
  const va = latLngToVec3(a.lat, a.lng);
  const vb = latLngToVec3(b.lat, b.lng);
  const out: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const p = slerp(va, vb, count === 1 ? 0 : i / (count - 1));
    out.push([p[0] * radius, p[1] * radius, p[2] * radius]);
  }
  return out;
}

/** Midpoint of the great circle between a and b. */
export function greatCircleMidpoint(a: LatLng, b: LatLng): LatLng {
  const m = slerp(latLngToVec3(a.lat, a.lng), latLngToVec3(b.lat, b.lng), 0.5);
  return vec3ToLatLng(m[0], m[1], m[2]);
}
