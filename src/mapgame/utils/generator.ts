// Map game city picks (MAP_GAME_PLAN.md 6.2).
//
// Daily: seeded by the player's local date, so everyone gets the same 5 cities
// on the same date and the reset is the player's own midnight. The picks
// depend on the order of cities.json, so after launch the list only changes in
// an app update (days after that update use the new list).

import citiesJson from '../data/cities.json';
import { ROUND_TIERS, Tier } from './scoring';

export interface City {
  id: number;
  name: string;
  region: string;
  country: string;
  cc: string;
  label: string;
  lat: number;
  lng: number;
  pop: number;
  capital: boolean;
  tier: Tier;
  continent: string;
  /** Country shape to highlight; null only for Gibraltar. */
  mapId: number | null;
}

export const CITIES = citiesJson as City[];

const BY_TIER: Record<Tier, City[]> = { easy: [], medium: [], hard: [] };
for (const c of CITIES) BY_TIER[c.tier].push(c);
const BY_ID = new Map<number, City>(CITIES.map((c) => [c.id, c]));

export function cityById(id: number): City | undefined {
  return BY_ID.get(id);
}

/** Same seed the other Word Fury dailies use: YYYYMMDD from the local date. */
export function dateToSeed(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Local date as YYYY-MM-DD (not UTC), the key the other games use too. */
export function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayDateString(): string {
  return toLocalDateString(new Date());
}

/** mulberry32, the seeded generator shared by the Word Fury daily modes. */
export function mulberry32(seed: number): () => number {
  return function (): number {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 5 distinct cities as Easy, Easy, Medium, Hard, Hard. */
function pickCities(random: () => number): City[] {
  const used = new Set<number>();
  return ROUND_TIERS.map((tier) => {
    const pool = BY_TIER[tier];
    let city = pool[Math.floor(random() * pool.length)];
    // Each tier has hundreds of cities, so a repeat is rare; step on until unused.
    let guard = 0;
    while (used.has(city.id) && guard++ < pool.length) {
      city = pool[Math.floor(random() * pool.length)];
    }
    used.add(city.id);
    return city;
  });
}

export function getDailyCities(date: Date = new Date()): City[] {
  return pickCities(mulberry32(dateToSeed(date)));
}

export function getQuickPlayCities(random: () => number = Math.random): City[] {
  return pickCities(random);
}

/** Flag emoji from a two-letter country code. */
export function flagEmoji(cc: string): string {
  if (!/^[A-Za-z]{2}$/.test(cc)) return '';
  const base = 0x1f1e6;
  const up = cc.toUpperCase();
  return String.fromCodePoint(base + up.charCodeAt(0) - 65, base + up.charCodeAt(1) - 65);
}

/** The prompt's plain-text line under the tiles: label without the city name ("Victoria, Australia"). */
export function promptSubtitle(city: City): string {
  const prefix = city.name + ', ';
  return city.label.startsWith(prefix) ? city.label.slice(prefix.length) : city.country;
}
