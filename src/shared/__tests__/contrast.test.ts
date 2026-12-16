// WCAG contrast for shared colours: 3:1 for outlines and icons, 4.5:1 for
// text. Dark Mode lines, and medal text in every theme.
import { getDarkModeBackground } from '../theme';
import { DARK_OUTLINE_MIN_OPACITY } from '../ResultsScreen';
import { MEDAL_COLORS, MEDAL_TEXT_COLOR } from '../leaderboards/ui';

function rgb(hex: string): number[] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function lum(c: number[]): number {
  const [r, g, b] = c.map((x) => {
    const v = x / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (fg: number[], bg: number[], t: number) => fg.map((v, i) => v * t + bg[i] * (1 - t));

describe('Dark Mode contrast', () => {
  const dark = getDarkModeBackground();

  it('keeps translucent outlines at 3:1 on the page and cards', () => {
    for (const surface of [dark.backgroundColor ?? '#1a1a2e', dark.cardColor]) {
      const line = mix(rgb(dark.borderColor), rgb(surface), DARK_OUTLINE_MIN_OPACITY);
      expect(contrast(line, rgb(surface))).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Medal text', () => {
  it('is 4.5:1 or more on every medal, in every theme', () => {
    for (const medal of Object.values(MEDAL_COLORS)) {
      expect(contrast(rgb(MEDAL_TEXT_COLOR), rgb(medal))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
