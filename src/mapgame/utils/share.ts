// Share text and small display helpers for the map game (plan 7.3).
import { useEffect, useState } from 'react';
import { MAX_GAME_SCORE, RoundBand, roundBand } from './scoring';

const BAND_SQUARES: Record<RoundBand, string> = { green: '🟩', yellow: '🟨', orange: '🟧', red: '🟥' };

/** One square per round, from the shared bands in scoring.ts (plan 11.1). */
export function roundSquare(points: number): string {
  return BAND_SQUARES[roundBand(points)];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 1" from YYYY-MM-DD, with no time zone shift. */
export function shortDate(dateISO: string): string {
  const [, m, d] = dateISO.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/**
 * "Word Fury Map Game, Dec 1" / squares / "812 / 1000" for the daily;
 * Quick Play has no date.
 */
export function buildShareText(roundPoints: number[], total: number, dateISO?: string): string {
  const title = dateISO ? `Word Fury Map Game, ${shortDate(dateISO)}` : 'Word Fury Map Game, Quick Play';
  return `${title}\n${roundPoints.map(roundSquare).join('')}\n${total} / ${MAX_GAME_SCORE}`;
}

/** "Tuesday, December 1", as the other games' daily cards show it. */
export function formatDisplayDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** Seconds until local midnight (the daily reset). */
export function secondsToMidnight(now: Date = new Date()): number {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
}

/** "5h 3m 9s" until midnight, updated every second, like the other games. */
export function useCountdownToMidnight(): string {
  const [text, setText] = useState('');
  useEffect(() => {
    const update = () => {
      const s = secondsToMidnight();
      setText(`${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);
  return text;
}

/** The Earth's circumference at the equator, km. */
export const EARTH_CIRCUMFERENCE_KM = 40075;
/** The fun line shows once this many games are played (plan 11.3). */
export const MISSES_LINE_MIN_GAMES = 5;

/**
 * "Your misses add up to 48,200 km, 1.2 times around the Earth." (plan
 * 11.3), or null before MISSES_LINE_MIN_GAMES games.
 */
export function missesAroundEarthLine(totalKm: number, gamesPlayed: number): string | null {
  if (gamesPlayed < MISSES_LINE_MIN_GAMES || !(totalKm > 0)) return null;
  const km = Math.round(totalKm / 100) * 100;
  const times = totalKm / EARTH_CIRCUMFERENCE_KM;
  const kmText = km.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const timesText = times < 1 ? `${Math.round(times * 100)}% of the way around the Earth` : `${times.toFixed(1)} times around the Earth`;
  return `Your misses add up to ${kmText} km, ${timesText}.`;
}
