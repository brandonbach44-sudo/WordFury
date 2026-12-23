// src/shared/gameColors.ts
//
// Every colour that identifies a GAME, keyed by GameId, in one place: the
// accent, and the four shades of each home tile.
//
// The accents used to live only as literals inside app/index.tsx's GAMES array.
// That was fine while the home screen was the only surface that drew a game in
// its own colour; it no longer is (the Today card segments, the Your Fury day
// detail), and two hand-maintained copies of a palette is exactly the kind of
// quiet drift this codebase has been paying for elsewhere.
//
// The tile shades (background, border, name, description) moved here too, for
// Dark Mode. They were light pastels hardcoded in app/index.tsx, with no dark
// version, so with Dark Mode on the tiles stayed pastel on a near-black page.
// Now there are four tables (light, light colour blind, dark, dark colour
// blind) and tileColorsForGame() picks one from the theme.

import type { GameId } from './dailyReminders';

/** Default palette, matching the tile accents on the home screen. */
export const GAME_ACCENTS: Record<GameId, string> = {
  wordsmith: '#7F77DD',
  furdle: '#1D9E75',
  hangman: '#D85A30',
  wordgrid: '#378ADD',
  wordsearch: '#BA7517',
  wordladder: '#7A8B4E',
  hexhive: '#D4A017',
  anagrams: '#C0392B',
  mapgame: '#1A9BA8', // teal, the ocean (Brandon, December 1, 2026)
  // Black and white, like ink on paper (Brandon, December 15, 2026). This is
  // the light-theme ink; on dark themes it flips to SUDOKU_INK.dark.
  sudoku: '#1C1C1E',
  crossword: '#C2477E', // berry (Brandon, December 23, 2026)
};

/** Sudoku's theme-adaptive ink: near-black on light themes, near-white on dark. */
export const SUDOKU_INK = { light: '#1C1C1E', dark: '#F2F2F2' } as const;

/**
 * Crossword is berry, the one pink game (Brandon, December 23, 2026). The
 * colour blind palette is full, so it uses indigo there, apart from Word
 * Grid's blue and Anagrams' near-black. Text and description are at least
 * 5.9:1 on their tile, accents at least 4:1 (CROSSWORD_PLAN.md 11.1).
 */
export const CROSSWORD_TILES = {
  light: { accent: '#C2477E', bg: '#F8E9F0', border: '#E0A3BE', text: '#4E1C32', desc: '#883258' },
  dark: { accent: '#DA91B2', bg: '#35284A', border: '#753661', text: '#F0D1DF', desc: '#E4ACC5', onAccent: '#2A1020' },
  lightColorBlind: { accent: '#332288', bg: '#E7E4F1', border: '#9990C4', text: '#140E36', desc: '#24185F' },
  darkColorBlind: { accent: '#857AB8', bg: '#1B214B', border: '#262267', text: '#CCC8E1', desc: '#A39CC9', onAccent: '#2A1020' },
} as const;

/**
 * The crossword's accent for a theme, and the text colour that goes on it:
 * white on the light accents, a deep berry on the lighter dark-theme ones
 * (at least 4.5:1 either way).
 */
export function crosswordAccent(dark: boolean, colorBlind: boolean): { accent: string; onAccent: string } {
  const t = dark
    ? colorBlind
      ? CROSSWORD_TILES.darkColorBlind
      : CROSSWORD_TILES.dark
    : colorBlind
      ? CROSSWORD_TILES.lightColorBlind
      : CROSSWORD_TILES.light;
  return { accent: t.accent, onAccent: 'onAccent' in t ? t.onAccent : '#FFFFFF' };
}

/**
 * Colourblind-safe palette (Okabe-Ito), used when colorBlindMode is on.
 * Distinguishable under all common forms of colour vision deficiency.
 */
export const COLORBLIND_GAME_ACCENTS: Record<GameId, string> = {
  wordsmith: '#D55E00', // vermillion
  furdle: '#009E73', // bluish green
  hangman: '#CC79A7', // reddish purple
  wordgrid: '#0072B2', // blue
  wordsearch: '#E69F00', // orange
  wordladder: '#56B4E9', // sky blue
  hexhive: '#E1C200', // yellow
  anagrams: '#3A3A3A', // near-black; greyscale is always safe
  // All eight Okabe-Ito colours are taken, so a neutral mid-grey, clearly
  // apart from Anagrams' near-black.
  mapgame: '#8C8C8C',
  // Greyscale is already safe for every colour vision type.
  sudoku: '#1C1C1E',
  // All eight Okabe-Ito colours are taken: indigo, apart from Word Grid's
  // blue and Anagrams' near-black.
  crossword: '#332288',
};

/**
 * A game's accent. `dark` changes Sudoku, whose ink flips to near-white on
 * dark themes, and Crossword, whose berry is lighter on dark themes; the
 * other accents are the same on every theme.
 */
export function accentForGame(id: GameId, colorBlindMode: boolean, dark: boolean = false): string {
  if (id === 'sudoku') return dark ? SUDOKU_INK.dark : SUDOKU_INK.light;
  if (id === 'crossword') return crosswordAccent(dark, colorBlindMode).accent;
  return colorBlindMode ? COLORBLIND_GAME_ACCENTS[id] : GAME_ACCENTS[id];
}

// ── Home tile shades ────────────────────────────────────────────────────────

export interface TileColors {
  /** Accent bar, icon, check badge, NEW badge. */
  accent: string;
  /** Tile background. */
  bg: string;
  /** Tile border. */
  border: string;
  /** Game name. */
  text: string;
  /** Description line. */
  desc: string;
  /** Text or icon drawn on the accent (check badge, NEW badge). White unless set. */
  onAccent?: string;
  /** Behind the tile's icon. The accent at 13% unless set. */
  iconBg?: string;
}

// Sudoku's home tile is soft grey, like pencil on paper, with the ink as
// the accent (Brandon, December 15, 2026). Greyscale, so colour blind mode
// uses the same values.
const SUDOKU_TILE_LIGHT: TileColors = {
  accent: SUDOKU_INK.light,
  bg: '#EDEDEE',
  border: '#B5B5BA',
  text: '#1C1C1E',
  desc: '#4A4A50',
  onAccent: '#FFFFFF',
  iconBg: 'rgba(28, 28, 30, 0.08)',
};
const SUDOKU_TILE_DARK: TileColors = {
  accent: SUDOKU_INK.dark,
  bg: '#2A2A2E',
  border: '#5A5A60',
  text: '#F2F2F2',
  desc: '#C2C2C7',
  onAccent: SUDOKU_INK.light,
  iconBg: 'rgba(242, 242, 242, 0.12)',
};

/** Light themes, default palette. The original home tile values, unchanged. */
const LIGHT_TILES: Record<GameId, TileColors> = {
  wordsmith: { accent: GAME_ACCENTS.wordsmith, bg: '#EEEDFE', border: '#AFA9EC', text: '#3C3489', desc: '#534AB7' },
  furdle: { accent: GAME_ACCENTS.furdle, bg: '#E1F5EE', border: '#5DCAA5', text: '#085041', desc: '#0F6E56' },
  hangman: { accent: GAME_ACCENTS.hangman, bg: '#FAECE7', border: '#F0997B', text: '#4A1B0C', desc: '#993C1D' },
  wordgrid: { accent: GAME_ACCENTS.wordgrid, bg: '#E6F1FB', border: '#85B7EB', text: '#0C447C', desc: '#185FA5' },
  wordsearch: { accent: GAME_ACCENTS.wordsearch, bg: '#FAEEDA', border: '#EF9F27', text: '#412402', desc: '#854F0B' },
  wordladder: { accent: GAME_ACCENTS.wordladder, bg: '#EEF2E3', border: '#A9BC7C', text: '#33401C', desc: '#556B2F' },
  hexhive: { accent: GAME_ACCENTS.hexhive, bg: '#FBF1DA', border: '#E8C468', text: '#4A3600', desc: '#8A6D0E' },
  anagrams: { accent: GAME_ACCENTS.anagrams, bg: '#FBE7E4', border: '#E8938A', text: '#5C1810', desc: '#96382B' },
  mapgame: { accent: GAME_ACCENTS.mapgame, bg: '#DFF3F5', border: '#7FC8D1', text: '#0B3B41', desc: '#17646E' },
  sudoku: SUDOKU_TILE_LIGHT,
  crossword: CROSSWORD_TILES.light,
};

/**
 * Light themes, colour blind palette. Built from the Okabe-Ito / Wong palette,
 * the standard qualitative palette for up to 8 categories that must stay
 * distinct under every common form of colour vision deficiency. The original
 * values, unchanged.
 */
const LIGHT_COLORBLIND_TILES: Record<GameId, TileColors> = {
  wordsmith: { accent: COLORBLIND_GAME_ACCENTS.wordsmith, bg: '#FBEAE0', border: '#E8A87C', text: '#4A2000', desc: '#7A3600' }, // vermillion
  furdle: { accent: COLORBLIND_GAME_ACCENTS.furdle, bg: '#DFF5EE', border: '#66C9AA', text: '#00382A', desc: '#00614A' }, // bluish green
  hangman: { accent: COLORBLIND_GAME_ACCENTS.hangman, bg: '#FAE9F1', border: '#E3AECB', text: '#4A1F35', desc: '#7A3A5C' }, // reddish purple
  wordgrid: { accent: COLORBLIND_GAME_ACCENTS.wordgrid, bg: '#DFF0FA', border: '#6FB3DD', text: '#002E4A', desc: '#004E7A' }, // blue
  wordsearch: { accent: COLORBLIND_GAME_ACCENTS.wordsearch, bg: '#FCF1DC', border: '#F0CA70', text: '#4A3200', desc: '#7A5300' }, // orange
  wordladder: { accent: COLORBLIND_GAME_ACCENTS.wordladder, bg: '#E7F5FC', border: '#A7D9F2', text: '#0B3A52', desc: '#135E82' }, // sky blue
  hexhive: { accent: COLORBLIND_GAME_ACCENTS.hexhive, bg: '#FBF7DC', border: '#E8D670', text: '#4A4000', desc: '#7A6900' }, // yellow
  anagrams: { accent: COLORBLIND_GAME_ACCENTS.anagrams, bg: '#EDEDED', border: '#A8A8A8', text: '#1A1A1A', desc: '#333333' }, // near-black
  // All eight Okabe-Ito colours are taken, so a lighter neutral grey, kept
  // apart from Anagrams' near-black.
  mapgame: { accent: COLORBLIND_GAME_ACCENTS.mapgame, bg: '#F4F4F4', border: '#C4C4C4', text: '#2A2A2A', desc: '#555555' }, // mid-grey
  sudoku: SUDOKU_TILE_LIGHT,
  crossword: CROSSWORD_TILES.lightColorBlind,
};

/*
 * Dark tiles: a deep tint of the game's own colour on the Dark Mode card
 * colour, so each tile still reads as its game at a glance, the way the
 * pastels do on light themes. To make one for a new game, with A its accent:
 *
 *   bg     = 18% A over #16213e (the Dark Mode card)
 *   border = 55% A over #16213e
 *   text   = 25% A over white
 *   desc   = 45% A over white
 *   accent = A, lightened only if it falls under 3:1 against bg
 *
 * Checked against WCAG: every name is at least 9:1 on its tile, every
 * description at least 6:1, every accent at least 3:1 (the bar for non-text).
 */
const DARK_TILES: Record<GameId, TileColors> = {
  wordsmith: { accent: '#7F77DD', bg: '#29305B', border: '#505095', text: '#DFDDF6', desc: '#C5C2F0' },
  furdle: { accent: '#1D9E75', bg: '#173848', border: '#1A665C', text: '#C6E7DC', desc: '#99D3C1' },
  hangman: { accent: '#D85A30', bg: '#392B3B', border: '#814036', text: '#F5D6CB', desc: '#EDB5A2' },
  wordgrid: { accent: '#378ADD', bg: '#1C345B', border: '#285B95', text: '#CDE2F6', desc: '#A5CAF0' },
  wordsearch: { accent: '#BA7517', bg: '#343037', border: '#704F29', text: '#EEDCC5', desc: '#E0C197' },
  wordladder: { accent: '#7A8B4E', bg: '#283441', border: '#4D5B47', text: '#DEE2D3', desc: '#C3CBAF' },
  hexhive: { accent: '#D4A017', bg: '#383837', border: '#7E6729', text: '#F4E7C5', desc: '#ECD497' },
  // The red accent is lightened: #C0392B falls under 3:1 on the dark tile.
  anagrams: { accent: '#D98880', bg: '#35253B', border: '#742E34', text: '#EFCECA', desc: '#E3A6A0' },
  mapgame: { accent: '#1A9BA8', bg: '#173751', border: '#186478', text: '#C6E6E9', desc: '#98D2D8' },
  sudoku: SUDOKU_TILE_DARK,
  crossword: CROSSWORD_TILES.dark,
};

/** Dark themes, colour blind palette. Same formula, Okabe-Ito accents. */
const DARK_COLORBLIND_TILES: Record<GameId, TileColors> = {
  wordsmith: { accent: '#D55E00', bg: '#382C33', border: '#7F431C', text: '#F4D7BF', desc: '#ECB78C' },
  furdle: { accent: '#009E73', bg: '#123848', border: '#0A665B', text: '#BFE7DC', desc: '#8CD3C0' },
  hangman: { accent: '#CC79A7', bg: '#373151', border: '#7A5178', text: '#F2DEE9', desc: '#E8C3D7' },
  // The blue accent is lightened: #0072B2 falls under 3:1 on the dark tile.
  wordgrid: { accent: '#66AAD1', bg: '#123053', border: '#0A4E7E', text: '#BFDCEC', desc: '#8CC0DC' },
  wordsearch: { accent: '#E69F00', bg: '#3B3833', border: '#88661C', text: '#F9E7BF', desc: '#F4D48C' },
  wordladder: { accent: '#56B4E9', bg: '#223B5D', border: '#39729C', text: '#D5ECFA', desc: '#B3DDF5' },
  hexhive: { accent: '#E1C200', bg: '#3B3E33', border: '#867A1C', text: '#F8F0BF', desc: '#F2E48C' },
  // Anagrams' light accent is near-black, which disappears on a dark tile, and
  // just lightening it lands on Map Fury's grey. So on dark it flips to
  // near-white: still pure greyscale, and clearly apart from Map Fury.
  anagrams: { accent: '#E6E6E6', bg: '#262A36', border: '#5A5E68', text: '#EDEDED', desc: '#C4C4C4' },
  mapgame: { accent: '#8C8C8C', bg: '#2B344C', border: '#575C69', text: '#E2E2E2', desc: '#CBCBCB' },
  sudoku: SUDOKU_TILE_DARK,
  crossword: CROSSWORD_TILES.darkColorBlind,
};

/** All four tables, exported for the test that every game has every table. */
export const TILE_TABLES = {
  light: LIGHT_TILES,
  lightColorBlind: LIGHT_COLORBLIND_TILES,
  dark: DARK_TILES,
  darkColorBlind: DARK_COLORBLIND_TILES,
} as const;

/**
 * The home tile colours for a game. Pass `background.isDark` from the theme,
 * not the Dark Mode switch, so any dark theme gets dark tiles.
 */
export function tileColorsForGame(
  id: GameId,
  opts: { dark: boolean; colorBlind: boolean },
): TileColors {
  if (opts.dark) return opts.colorBlind ? DARK_COLORBLIND_TILES[id] : DARK_TILES[id];
  return opts.colorBlind ? LIGHT_COLORBLIND_TILES[id] : LIGHT_TILES[id];
}

/** The colour for a game's segment on the Today card: its tile accent. */
export function todayAccentForGame(id: GameId, opts: { dark: boolean; colorBlind: boolean }): string {
  return tileColorsForGame(id, opts).accent;
}
