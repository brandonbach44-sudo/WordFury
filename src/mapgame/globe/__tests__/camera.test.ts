import * as THREE from 'three';
import { EARTH_RADIUS_KM, haversineKm, latLngToVec3 } from '../../utils/geo';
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
  unrollScreenDelta,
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

describe('roll (two-finger twist)', () => {
  const rolled = (roll: number): CameraView => ({ lat: 35, lng: -100, dist: 2.2, width: W, height: H, roll });

  it('raycast and project stay inverses when rolled', () => {
    const v = rolled(0.6);
    for (const [px, py] of [
      [80, 120],
      [300, 420],
    ]) {
      const hit = raycast(v, px, py)!;
      const p = project(v, hit.lat, hit.lng);
      expect(p.x).toBeCloseTo(px, 6);
      expect(p.y).toBeCloseTo(py, 6);
    }
  });

  it('a positive roll turns the picture clockwise', () => {
    // North of center starts straight up; turned clockwise it moves right.
    const north = project(rolled(0.5), 45, -100);
    expect(north.y).toBeLessThan(H / 2);
    expect(north.x).toBeGreaterThan(W / 2);
  });

  it('matches a three.js camera after lookAt and rotateZ(roll)', () => {
    const v = rolled(-0.8);
    const cam = new THREE.PerspectiveCamera(40, W / H, 0.05, 10);
    const c = latLngToVec3(v.lat, v.lng);
    cam.position.set(c[0] * v.dist, c[1] * v.dist, c[2] * v.dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.rotateZ(v.roll!);
    cam.updateMatrixWorld();
    for (const [lat, lng] of [
      [35, -100],
      [42, -88],
      [28, -112],
    ]) {
      const p3 = new THREE.Vector3(...latLngToVec3(lat, lng)).project(cam);
      const mine = project(v, lat, lng);
      expect(mine.x).toBeCloseTo(((p3.x + 1) / 2) * W, 4);
      expect(mine.y).toBeCloseTo(((1 - p3.y) / 2) * H, 4);
    }
  });

  it('unrollScreenDelta undoes the twist', () => {
    expect(unrollScreenDelta(10, 0, 0)).toEqual({ dx: 10, dy: 0 });
    // Picture turned 90 degrees clockwise: a finger moving down the screen
    // is moving "right" in the north-up frame... and vice versa.
    const d = unrollScreenDelta(0, 10, Math.PI / 2);
    expect(d.dx).toBeCloseTo(10, 9);
    expect(d.dy).toBeCloseTo(0, 9);
  });
});
