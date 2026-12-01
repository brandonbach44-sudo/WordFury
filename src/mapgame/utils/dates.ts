// Local-date helpers for the map game, in their own file so the shared
// daily-ritual and reminder code can read map game storage at app launch
// without loading the 4,293-city list (generator.ts imports cities.json).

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

/** The local date `days` after (or before, if negative) a YYYY-MM-DD date. */
export function addDays(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  return toLocalDateString(new Date(y, m - 1, d + days));
}
