// src/shared/leaderboards/playerCounts.ts
//
// Players never see how many people are on a leaderboard. The live totals
// come back only behind a hidden switch for the developer: tap the Version
// line in Settings 7 times within about 3 seconds to turn them on for this
// phone, 7 more to turn them off. Off by default, including on a new install.
// Saved on the phone only.
//
// totalPlayerCount itself still feeds the Fury point tiers (ledger.ts); this
// only decides whether the number is shown.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'wf.dev.showPlayerCounts';

export const TOGGLE_TAPS = 7;
export const TOGGLE_WINDOW_MS = 3000;

/**
 * Counts taps; tap() returns true on the tap that completes TOGGLE_TAPS taps
 * inside TOGGLE_WINDOW_MS, then starts counting again from zero.
 */
export function createTapCounter(now: () => number = Date.now): { tap: () => boolean } {
  let times: number[] = [];
  return {
    tap() {
      const t = now();
      times = times.filter((x) => t - x < TOGGLE_WINDOW_MS);
      times.push(t);
      if (times.length >= TOGGLE_TAPS) {
        times = [];
        return true;
      }
      return false;
    },
  };
}

let current = false;
let loaded: Promise<boolean> | null = null;
const listeners = new Set<(on: boolean) => void>();

export function loadShowPlayerCounts(): Promise<boolean> {
  if (!loaded) {
    loaded = AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        current = v === '1';
        return current;
      })
      .catch(() => false);
  }
  return loaded;
}

/** Flips the switch, saves it, and returns the new value. */
export async function toggleShowPlayerCounts(): Promise<boolean> {
  const next = !(await loadShowPlayerCounts());
  current = next;
  loaded = Promise.resolve(next);
  listeners.forEach((fn) => fn(next));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // Kept in memory for this session even if the save fails.
  }
  return next;
}

/** Whether to show player counts on the leaderboards. False until loaded. */
export function useShowPlayerCounts(): boolean {
  const [on, setOn] = useState(current);
  useEffect(() => {
    let alive = true;
    loadShowPlayerCounts().then((v) => {
      if (alive) setOn(v);
    });
    listeners.add(setOn);
    return () => {
      alive = false;
      listeners.delete(setOn);
    };
  }, []);
  return on;
}

/** Test-only: forget the cached value. */
export function resetPlayerCountsForTests(): void {
  current = false;
  loaded = null;
  listeners.clear();
}
