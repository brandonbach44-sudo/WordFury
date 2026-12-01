import {
  greatCircleMidpoint,
  greatCirclePoints,
  haversineKm,
  latLngToVec3,
  lngDelta,
  vec3ToLatLng,
  wrapLng,
} from '../geo';

describe('latLngToVec3 / vec3ToLatLng', () => {
  it('round-trips across the globe', () => {
    for (let lat = -89; lat <= 89; lat += 7.3) {
      for (let lng = -179.5; lng < 180; lng += 11.1) {
        const v = latLngToVec3(lat, lng);
        const back = vec3ToLatLng(v[0], v[1], v[2]);
        expect(back.lat).toBeCloseTo(lat, 9);
        expect(lngDelta(lng, back.lng)).toBeCloseTo(0, 9);
      }
    }
  });

  it('matches three.js SphereGeometry UVs (lng -180 at the texture left edge)', () => {
    // three.js SphereGeometry: u = phi / 2pi, x = -cos(phi) sin(theta),
    // y = cos(theta), z = sin(phi) sin(theta); theta = 0 at the north pole.
    const uvToLatLng = (u: number, v: number) => ({ lat: v * 180 - 90, lng: u * 360 - 180 });
    for (const [u, v] of [
      [0.1, 0.2],
      [0.5, 0.5],
      [0.73, 0.81],
      [0.99, 0.05],
    ]) {
      const phi = u * 2 * Math.PI;
      const theta = (1 - v) * Math.PI;
      const p = [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
      const expected = uvToLatLng(u, v);
      const got = latLngToVec3(expected.lat, expected.lng);
      expect(got[0]).toBeCloseTo(p[0], 9);
      expect(got[1]).toBeCloseTo(p[1], 9);
      expect(got[2]).toBeCloseTo(p[2], 9);
    }
  });

  it('puts London near +x, slightly toward +z', () => {
    const v = latLngToVec3(51.507, -0.128);
    expect(v[0]).toBeGreaterThan(0.6);
    expect(v[1]).toBeCloseTo(Math.sin((51.507 * Math.PI) / 180), 9);
    expect(v[2]).toBeGreaterThan(0);
  });
});

describe('longitude helpers', () => {
  it('wraps', () => {
    expect(wrapLng(190)).toBeCloseTo(-170);
    expect(wrapLng(-190)).toBeCloseTo(170);
    expect(wrapLng(45)).toBeCloseTo(45);
  });
  it('takes the short way round', () => {
    expect(lngDelta(170, -170)).toBeCloseTo(20);
    expect(lngDelta(-170, 170)).toBeCloseTo(-20);
  });
});

describe('haversineKm', () => {
  it('London to New York is about 5,570 km', () => {
    const km = haversineKm({ lat: 51.507, lng: -0.128 }, { lat: 40.71427, lng: -74.00597 });
    expect(km).toBeGreaterThan(5540);
    expect(km).toBeLessThan(5600);
  });
  it('is zero for the same point', () => {
    expect(haversineKm({ lat: 10, lng: 20 }, { lat: 10, lng: 20 })).toBe(0);
  });
});

describe('great circle', () => {
  it('samples start and end exactly, lifted to the radius', () => {
    const a = { lat: 51.5, lng: -0.1 };
    const b = { lat: 35.7, lng: 139.7 };
    const pts = greatCirclePoints(a, b, 96, 1.003);
    expect(pts).toHaveLength(96);
    const s = latLngToVec3(a.lat, a.lng);
    expect(pts[0][0]).toBeCloseTo(s[0] * 1.003, 9);
    for (const p of pts) expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(1.003, 9);
  });
  it('midpoint is equidistant', () => {
    const a = { lat: 51.5, lng: -0.1 };
    const b = { lat: -33.9, lng: 151.2 };
    const m = greatCircleMidpoint(a, b);
    expect(haversineKm(a, m)).toBeCloseTo(haversineKm(m, b), 3);
  });
});
