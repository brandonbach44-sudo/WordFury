import { LABEL_MIN_LINE_PX, rectsOverlap, shouldHideLabel } from '../labelRules';

// The distance pill: 110 x 26, centered on the line's midpoint, 6 pt above it.
const labelAt = (x: number, y: number) => ({ x: x - 55, y: y - 32, w: 110, h: 26 });

describe('shouldHideLabel', () => {
  it('hides on a short line (the Lincoln case)', () => {
    const a = { x: 100, y: 300 };
    const b = { x: 160, y: 330 }; // about 67 px apart
    expect(shouldHideLabel(labelAt(130, 315), a, b, [])).toBe(true);
  });

  it('shows on a long, clear line', () => {
    const a = { x: 40, y: 400 };
    const b = { x: 340, y: 380 };
    expect(Math.hypot(300, 20)).toBeGreaterThan(LABEL_MIN_LINE_PX);
    expect(shouldHideLabel(labelAt(190, 390), a, b, [])).toBe(false);
  });

  it('hides when the label would sit on a pin', () => {
    // A steep line: the midpoint label reaches up over the upper pin.
    const a = { x: 200, y: 200 };
    const b = { x: 200, y: 360 };
    expect(shouldHideLabel(labelAt(200, 225), a, b, [])).toBe(true);
  });

  it('hides when the label would overlap the reveal card', () => {
    const a = { x: 40, y: 400 };
    const b = { x: 340, y: 380 };
    const card = { x: 120, y: 340, w: 236, h: 130 };
    expect(shouldHideLabel(labelAt(190, 390), a, b, [card])).toBe(true);
  });
});

describe('rectsOverlap', () => {
  it('treats touching edges as clear', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 10, h: 10 })).toBe(true);
  });
});
