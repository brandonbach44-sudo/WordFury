// The game-over globe opens framed on every guess and its city (plan 12 item 3).
import { distForGlobeFit, framePoints, project } from '../camera';
import type { LatLng } from '../../utils/geo';

// The globe area above the game-over panel on a phone, in points.
const W = 390;
const H = 380;
const FRACTION = 0.7;
const MAX_DIST = distForGlobeFit(0.82, W, H);

function visibleOnScreen(points: LatLng[]): boolean {
  const { center, dist } = framePoints(points, FRACTION, W, H);
  const view = { lat: center.lat, lng: center.lng, dist: Math.min(dist, MAX_DIST), width: W, height: H };
  return points.every((p) => {
    const s = project(view, p.lat, p.lng);
    return s.facing > 0 && s.x >= 0 && s.x <= W && s.y >= 0 && s.y <= H;
  });
}

describe('framing the game-over globe', () => {
  it('centers between points on one continent and zooms in to fit them', () => {
    const europe = [
      { lat: 48.86, lng: 2.35 }, { lat: 48.0, lng: 3.0 },
      { lat: 52.52, lng: 13.4 }, { lat: 51.0, lng: 12.0 },
      { lat: 41.9, lng: 12.5 }, { lat: 43.0, lng: 11.0 },
    ];
    const { center, dist } = framePoints(europe, FRACTION, W, H);
    expect(center.lat).toBeGreaterThan(42);
    expect(center.lat).toBeLessThan(52);
    expect(center.lng).toBeGreaterThan(2);
    expect(center.lng).toBeLessThan(13.5);
    expect(dist).toBeLessThan(MAX_DIST);
    expect(visibleOnScreen(europe)).toBe(true);
  });

  it('frames a game across the Americas and the Pacific, not the last round', () => {
    const game = [
      { lat: 40.7, lng: -74.0 }, { lat: 41.9, lng: -87.6 },
      { lat: -23.5, lng: -46.6 }, { lat: -34.6, lng: -58.4 },
      { lat: 19.4, lng: -99.1 }, { lat: 21.3, lng: -157.8 },
      { lat: 49.3, lng: -123.1 }, { lat: 37.8, lng: -122.4 },
      { lat: -12.0, lng: -77.0 }, { lat: 4.7, lng: -74.1 },
    ];
    expect(visibleOnScreen(game)).toBe(true);
    // Nowhere near Antarctica.
    expect(framePoints(game, FRACTION, W, H).center.lat).toBeGreaterThan(-30);
  });

  it('points around the whole globe back out to the whole-globe distance', () => {
    const spread = [
      { lat: 0, lng: 0 }, { lat: 0, lng: 120 }, { lat: 0, lng: -120 },
      { lat: 60, lng: 0 }, { lat: -60, lng: 180 },
    ];
    expect(framePoints(spread, FRACTION, W, H).dist).toBe(Infinity);
  });

  it('a single point (or a pin right on its city) is centered', () => {
    const { center } = framePoints([{ lat: 35.68, lng: 139.69 }], FRACTION, W, H);
    expect(center.lat).toBeCloseTo(35.68, 5);
    expect(center.lng).toBeCloseTo(139.69, 5);
  });
});
