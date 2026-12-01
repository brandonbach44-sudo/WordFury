import { EARTH_RADIUS_KM, haversineKm } from '../../utils/geo';
import {
  CameraView,
  distForGlobeFit,
  distForKmAcross,
  distToFrame,
  edgesOnGlobe,
  kmAcross,
  project,
  raycast,
  tanHalfFovX,
} from '../camera';

const W = 393;
const H = 600;

function view(lat: number, lng: number, dist: number): CameraView {
  return { lat, lng, dist, width: W, height: H };
}

describe('camera raycast and project', () => {
  it('the screen center hits the camera center point', () => {
    const v = view(35.7, 139.7, 2.5);
    const hit = raycast(v, W / 2, H / 2)!;
    expect(hit.lat).toBeCloseTo(35.7, 6);
    expect(hit.lng).toBeCloseTo(139.7, 6);
  });

  it('project and raycast are inverses', () => {
    const v = view(20, -40, 1.6);
    for (const [px, py] of [
      [50, 100],
      [300, 450],
      [W / 2 + 37, H / 2 - 120],
    ]) {
      const hit = raycast(v, px, py)!;
      expect(hit).not.toBeNull();
      const p = project(v, hit.lat, hit.lng);
      expect(p.x).toBeCloseTo(px, 6);
      expect(p.y).toBeCloseTo(py, 6);
      expect(p.facing).toBeGreaterThan(0);
    }
  });

  it('north is up and east is right', () => {
    const v = view(0, 0, 2);
    const north = project(v, 5, 0);
    const east = project(v, 0, 5);
    expect(north.y).toBeLessThan(H / 2);
    expect(Math.abs(north.x - W / 2)).toBeLessThan(1e-6);
    expect(east.x).toBeGreaterThan(W / 2);
  });

  it('misses space and hides the far side', () => {
    const v = view(0, 0, distForGlobeFit(0.88, W, H));
    expect(raycast(v, 2, 2)).toBeNull();
    expect(project(v, 0, 180).facing).toBeLessThan(0);
  });
});

describe('zoom', () => {
  it('distForKmAcross and kmAcross agree', () => {
    for (const km of [1500, 2500, 6000]) {
      const d = distForKmAcross(km, W, H);
      expect(kmAcross(view(10, 10, d))).toBeCloseTo(km, 6);
    }
  });

  it('kmAcross matches the ground distance between the screen edges', () => {
    const d = distForKmAcross(1500, W, H);
    const v = view(0, 0, d);
    const left = raycast(v, 0, H / 2)!;
    const right = raycast(v, W, H / 2)!;
    expect(haversineKm(left, right)).toBeCloseTo(1500, 3);
  });

  it('zoomed out, the globe spans 88% of the width', () => {
    const d = distForGlobeFit(0.88, W, H);
    const half = Math.asin(1 / d); // angular radius of the globe
    expect(Math.tan(half) / tanHalfFovX(W, H)).toBeCloseTo(0.88, 9);
  });

  it('distToFrame puts both ends at the requested fraction', () => {
    const halfAngle = 2000 / EARTH_RADIUS_KM;
    const d = distToFrame(halfAngle, 0.7, W, H);
    const v = view(0, 0, d);
    const p = project(v, 0, (halfAngle * 180) / Math.PI);
    expect((p.x - W / 2) / (W / 2)).toBeCloseTo(0.7, 6);
  });
});

describe('edgesOnGlobe', () => {
  it('is false zoomed out and true at full zoom-in', () => {
    expect(edgesOnGlobe(view(0, 0, distForGlobeFit(0.88, W, H)))).toBe(false);
    expect(edgesOnGlobe(view(0, 0, distForKmAcross(1500, W, H)))).toBe(true);
  });
});
