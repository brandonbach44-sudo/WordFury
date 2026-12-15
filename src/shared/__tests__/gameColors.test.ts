import { ALL_GAME_IDS } from '../dailyReminders';
import { TILE_TABLES, tileColorsForGame } from '../gameColors';

// WCAG relative luminance and contrast ratio, for #RRGGBB colours.
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

describe('home tile colours', () => {
  it('has all four tables filled in for every game', () => {
    for (const [name, table] of Object.entries(TILE_TABLES)) {
      for (const id of ALL_GAME_IDS) {
        const tile = (table as Record<string, any>)[id];
        expect({ name, id, ok: !!tile }).toEqual({ name, id, ok: true });
        for (const key of ['accent', 'bg', 'border', 'text', 'desc']) {
          expect([name, id, key, HEX.test(tile[key])]).toEqual([name, id, key, true]);
        }
      }
    }
  });

  it('picks the table from dark and colour blind', () => {
    expect(tileColorsForGame('furdle', { dark: false, colorBlind: false })).toBe(TILE_TABLES.light.furdle);
    expect(tileColorsForGame('furdle', { dark: false, colorBlind: true })).toBe(TILE_TABLES.lightColorBlind.furdle);
    expect(tileColorsForGame('furdle', { dark: true, colorBlind: false })).toBe(TILE_TABLES.dark.furdle);
    expect(tileColorsForGame('furdle', { dark: true, colorBlind: true })).toBe(TILE_TABLES.darkColorBlind.furdle);
  });

  it('keeps dark tiles readable (names 7:1, descriptions 4.5:1, accents 3:1)', () => {
    for (const table of [TILE_TABLES.dark, TILE_TABLES.darkColorBlind]) {
      for (const id of ALL_GAME_IDS) {
        const t = table[id];
        expect([id, contrast(t.text, t.bg) >= 7]).toEqual([id, true]);
        expect([id, contrast(t.desc, t.bg) >= 4.5]).toEqual([id, true]);
        expect([id, contrast(t.accent, t.bg) >= 3]).toEqual([id, true]);
      }
    }
  });
});
