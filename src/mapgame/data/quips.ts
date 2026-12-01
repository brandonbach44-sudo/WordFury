// Reveal-card quips, picked at random by how far off the pin was
// (MAP_GAME_PLAN.md 6.4). Reviewed by Brandon on Nov 30, 2026.
// House rule: no em dashes.

export interface QuipBand {
  /** Upper bound in km (exclusive); the last band has Infinity. */
  maxKm: number;
  lines: readonly string[];
}

/** A 100-point round gets one of these instead of its distance band. */
export const PERFECT_PIN_LINES: readonly string[] = [
  'PERFECT PIN! The globe bows to you.',
  'One hundred points. Frame this one.',
  'Flawless. Somewhere a map is blushing.',
  'Dead center. Are you a homing pigeon?',
  'Perfect! Put that on your passport.',
  'Nailed it so hard the city felt it.',
];

export const QUIP_BANDS: readonly QuipBand[] = [
  {
    maxKm: 50,
    lines: [
      'Right on the doorstep.',
      'You could walk from there.',
      'Bullseye. Are you secretly a satellite?',
      'That pin is basically a local.',
      'Cartographers everywhere are nervous.',
      'Close enough to smell the street food.',
      'Did you live there? Be honest.',
      'Pinpoint. Literally.',
    ],
  },
  {
    maxKm: 250,
    lines: [
      'A short drive. Bring snacks.',
      'Same neighborhood, give or take a few towns.',
      'Very close. The locals would forgive you.',
      'One train ride away. Respect.',
      'Close enough to wave.',
      'Nearly nailed it.',
      'A little off, a lot impressive.',
      'You were in the right zip code of the world.',
    ],
  },
  {
    maxKm: 1000,
    lines: [
      'Right region, wrong postcard.',
      'Warm. Not hot, but warm.',
      'A short flight away. Not bad.',
      'You found the neighborhood, just not the house.',
      'Close-ish. The kind of close that still counts.',
      'Your sense of direction is mostly working.',
      'Decent. Your geography teacher nods politely.',
      'In the area. Ish.',
    ],
  },
  {
    maxKm: 3000,
    lines: [
      'Right side of the world, at least.',
      'The general vibe was correct.',
      'A long flight. Pack a pillow.',
      'You were in the same chapter of the atlas.',
      'Points for confidence.',
    ],
  },
  {
    maxKm: Infinity,
    lines: [
      'Bold. Very bold.',
      'That pin needs a passport.',
      'You and that city have never met.',
      'Fearless. Lost, but fearless.',
      'The globe is round, so technically you were close.',
      'A scenic detour.',
      'Next time, spin the other way.',
      'Ambitious. Not accurate, but ambitious.',
      'Somewhere a globe is shaking its head.',
      'Getting colder.',
    ],
  },
];

/** Joins the over-3,000 km band only for misses over FAR_MIN_KM. */
export const FAR_MIN_KM = 6000;
export const FAR_ONLY_LINES: readonly string[] = ['Wrong continent, right planet.'];

/**
 * A random quip for a round. `points` is the round's 0-100 score: 100 gets
 * a perfect-pin line. `random` is injectable for tests.
 */
export function quipLines(km: number, points: number): readonly string[] {
  if (points >= 100) return PERFECT_PIN_LINES;
  const band = QUIP_BANDS.find((b) => km < b.maxKm) ?? QUIP_BANDS[QUIP_BANDS.length - 1];
  return km > FAR_MIN_KM ? [...band.lines, ...FAR_ONLY_LINES] : band.lines;
}

export function quipFor(km: number, points: number, random: () => number = Math.random): string {
  const lines = quipLines(km, points);
  return lines[Math.floor(random() * lines.length) % lines.length];
}
