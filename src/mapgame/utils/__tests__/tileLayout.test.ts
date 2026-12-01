import { CITIES } from '../generator';
import { TILE_FLOOR, TILE_MAX, cellKind, layoutTiles, lineUnits } from '../tileLayout';

const W = 360;

describe('layoutTiles', () => {
  it('keeps short names on one line at the max size', () => {
    const l = layoutTiles('Paris', W);
    expect(l.lines).toHaveLength(1);
    expect(l.size).toBe(TILE_MAX);
    expect(l.lines[0].map((c) => c.char).join('')).toBe('PARIS');
  });

  it('breaks a long multi-word name onto two lines', () => {
    const l = layoutTiles('Santa Cruz de la Sierra', W);
    expect(l.lines).toHaveLength(2);
    expect(l.size).toBeGreaterThanOrEqual(24);
  });

  it('every city fits the width in at most two lines', () => {
    for (const c of CITIES) {
      const l = layoutTiles(c.name, W);
      expect(l.lines.length).toBeLessThanOrEqual(2);
      expect(l.size).toBeGreaterThanOrEqual(TILE_FLOOR);
      for (const line of l.lines) {
        // Fits unless the floor size forced it (no-space names only).
        if (l.size > TILE_FLOOR) expect(lineUnits(line) * l.size).toBeLessThanOrEqual(W + 0.5);
      }
    }
  });

  it('marks small tiles and gaps', () => {
    expect(cellKind('-')).toBe('small');
    expect(cellKind("'")).toBe('small');
    expect(cellKind('.')).toBe('small');
    expect(cellKind('6')).toBe('small');
    expect(cellKind(' ')).toBe('space');
    expect(cellKind('Ã')).toBe('letter');
  });

  it('keeps accents when uppercasing', () => {
    expect(layoutTiles('São Paulo', W).lines[0].map((c) => c.char).join('')).toBe('SÃO PAULO');
  });
});
