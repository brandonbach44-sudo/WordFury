import { lngDelta } from '../../utils/geo';
import { project, raycast } from '../camera';
import { GlobeController } from '../GlobeController';

function make(zoomedIn = false) {
  const c = new GlobeController();
  c.setViewport(393, 600);
  c.lat = 30;
  c.lng = 10;
  if (zoomedIn) c.dist = c.minDist;
  return c;
}

describe('GlobeController pan', () => {
  it.each([false, true])('keeps the grabbed point under the finger (zoomed in: %s)', (zoomedIn) => {
    const c = make(zoomedIn);
    const start = { x: 200, y: 320 };
    const grabbed = raycast(c.view(), start.x, start.y)!;
    c.panBegin(start.x, start.y);
    let x = start.x;
    let y = start.y;
    for (let i = 0; i < 20; i++) {
      x += 4;
      y -= 3;
      c.panUpdate(x, y);
    }
    const p = project(c.view(), grabbed.lat, grabbed.lng);
    expect(Math.abs(p.x - x)).toBeLessThan(0.5);
    expect(Math.abs(p.y - y)).toBeLessThan(0.5);
  });

  it('stays steady near a pole: no big longitude jump from a small finger move', () => {
    const c = make(true);
    c.lat = 78;
    c.lng = 0;
    // Drag sideways just below the north pole's spot on screen, a few points at a time.
    const pole = project(c.view(), 89.9, 0);
    let x = pole.x - 80;
    const y = pole.y + 6;
    c.panBegin(x, y);
    let maxStep = 0;
    for (let i = 0; i < 40; i++) {
      const before = c.lng;
      x += 4;
      c.panUpdate(x, y);
      maxStep = Math.max(maxStep, Math.abs(lngDelta(before, c.lng)));
    }
    // 4 pt at full zoom-in is well under a degree of surface; even scaled by
    // 1 / cos(60) it must stay small.
    expect(maxStep).toBeLessThan(2);
  });

  it('never flips over a pole', () => {
    const c = make();
    c.panBegin(200, 100);
    for (let i = 0; i < 100; i++) c.panUpdate(200, 100 + i * 8);
    expect(c.lat).toBeLessThanOrEqual(80);
  });
});

describe('GlobeController pinch', () => {
  it('stops at the limits and fires the limit callback once per hit', () => {
    const c = make();
    let hits = 0;
    c.onZoomLimit = () => hits++;
    c.pinchBegin();
    c.pinchUpdate(1000, 196, 300);
    c.pinchUpdate(2000, 196, 300);
    expect(c.dist).toBeCloseTo(c.minDist, 9);
    expect(hits).toBe(1);
    c.pinchUpdate(1, 196, 300);
    c.pinchUpdate(5000, 196, 300);
    expect(hits).toBe(2);
    c.pinchEnd();
  });

  it('keeps the point between the fingers roughly in place', () => {
    const c = make();
    c.dist = (c.minDist + c.maxDist) / 2;
    const focal = { x: 260, y: 220 };
    const before = raycast(c.view(), focal.x, focal.y)!;
    c.pinchBegin();
    for (let s = 1; s <= 1.5; s += 0.05) c.pinchUpdate(s, focal.x, focal.y);
    const after = raycast(c.view(), focal.x, focal.y)!;
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(1);
    expect(Math.abs(lngDelta(after.lng, before.lng))).toBeLessThan(1);
  });
});

describe('GlobeController taps', () => {
  it('a tap on the globe returns its lat/lng; space returns null', () => {
    const c = make();
    const hit = c.tap(196, 300);
    expect(hit).not.toBeNull();
    expect(hit).not.toBe('ignored');
    expect(c.tap(2, 2)).toBeNull();
  });

  it('ignores a tap right after a pinch', () => {
    const c = make();
    c.pinchBegin();
    c.pinchEnd();
    expect(c.tap(196, 300)).toBe('ignored');
  });

  it('a touch that stops a coasting globe cannot pin', () => {
    const c = make();
    (c as any).coasting = true;
    c.touchDown();
    expect(c.isMoving()).toBe(false);
    expect(c.tap(196, 300)).toBe('ignored');
    c.touchDown();
    expect(c.tap(196, 300)).not.toBe('ignored');
  });

  it('momentum decays and stops', () => {
    const c = make();
    (c as any).vLng = 200;
    (c as any).coasting = true;
    let frames = 0;
    while (c.step(1 / 60) && frames < 1000) frames++;
    expect(frames).toBeGreaterThan(30);
    expect(frames).toBeLessThan(300);
  });
});

describe('GlobeController twist', () => {
  const deg = (d: number) => (d * Math.PI) / 180;

  it('ignores the first 4 degrees, then turns without a jump', () => {
    const c = make();
    c.twistBegin();
    c.twistUpdate(deg(3));
    expect(c.roll).toBe(0);
    c.twistUpdate(deg(5)); // engages here
    expect(c.roll).toBeCloseTo(0, 9);
    c.twistUpdate(deg(25));
    expect(c.roll).toBeCloseTo(deg(20), 9);
    c.twistEnd();
    expect(c.isRolled()).toBe(true);
  });

  it('ignores a tap right after a twist', () => {
    const c = make();
    c.twistBegin();
    c.twistEnd();
    expect(c.tap(196, 300)).toBe('ignored');
  });

  it('keeps the grabbed point under the finger when twisted', () => {
    const c = make();
    c.roll = deg(35);
    const grabbed = raycast(c.view(), 200, 320)!;
    c.panBegin(200, 320);
    let x = 200;
    let y = 320;
    for (let i = 0; i < 15; i++) {
      x += 5;
      y += 2;
      c.panUpdate(x, y);
    }
    const p = project(c.view(), grabbed.lat, grabbed.lng);
    expect(Math.abs(p.x - x)).toBeLessThan(0.5);
    expect(Math.abs(p.y - y)).toBeLessThan(0.5);
  });

  it('moves the right way off the globe when twisted 90 degrees', () => {
    const c = make();
    c.roll = deg(90);
    c.panBegin(2, 2); // in space
    const lat0 = c.lat;
    const lng0 = c.lng;
    // Picture turned 90 degrees clockwise: north points right, so dragging
    // right moves the surface toward the north and brings the south into
    // view, as an upward drag does when north is up (the grab feel agrees).
    c.panUpdate(42, 2);
    expect(c.lat).toBeLessThan(lat0);
    expect(Math.abs(lngDelta(lng0, c.lng))).toBeLessThan(1e-6);
  });

  it('straighten and flyTo ease back to north up', () => {
    // Tweens run on real time: let a 1 ms tween finish.
    const settle = (c: ReturnType<typeof make>) => {
      const until = Date.now() + 5;
      while (Date.now() < until);
      c.step(1 / 60);
    };
    const c = make();
    c.roll = deg(40);
    c.straighten(1);
    settle(c);
    expect(c.roll).toBeCloseTo(0, 6);
    expect(c.isRolled()).toBe(false);
    c.roll = deg(-30);
    c.flyTo({ lat: 0, lng: 0 }, c.maxDist, 1);
    settle(c);
    expect(c.roll).toBeCloseTo(0, 6);
  });
});
