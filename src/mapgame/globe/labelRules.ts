// When to hide the reveal's distance label (MAP_GAME_PLAN.md 6.5 item 3).
// The reveal card already shows the distance, so the label hides rather than
// sitting on a pin or the card: on a short line (seen on Lincoln, 146 km, the
// pill sat on the green city pin) or whenever its box would overlap either
// pin or a card.

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Below this on-screen length between the two pins, the label hides. */
export const LABEL_MIN_LINE_PX = 140;
/** Pins are drawn up to 8 pt across their center; keep this much clear. */
export const PIN_CLEAR_PX = 10;

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** True when the label (its box on screen) should hide. */
export function shouldHideLabel(label: Rect, pinA: Point, pinB: Point, cards: Rect[]): boolean {
  if (Math.hypot(pinA.x - pinB.x, pinA.y - pinB.y) < LABEL_MIN_LINE_PX) return true;
  for (const p of [pinA, pinB]) {
    const pinBox = { x: p.x - PIN_CLEAR_PX, y: p.y - PIN_CLEAR_PX, w: PIN_CLEAR_PX * 2, h: PIN_CLEAR_PX * 2 };
    if (rectsOverlap(label, pinBox)) return true;
  }
  return cards.some((c) => rectsOverlap(label, c));
}
