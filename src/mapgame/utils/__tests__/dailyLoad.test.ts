// Once today's Map Fury daily is finished, the daily screen (View Results)
// shows the saved result and never a playable daily.
import { resolveDailyLoad } from '../dailyLoad';
import type { City } from '../generator';
import type { DailyProgress, RoundResult } from '../storage';

const TODAY = '2026-12-03';
const city = (id: number) => ({ id, name: `City ${id}`, lat: id, lng: id }) as unknown as City;
const lookup = (id: number) => (id < 1000 ? city(id) : undefined);
const today = [1, 2, 3, 4, 5].map(city);
const round = (cityId: number): RoundResult => ({ cityId, pin: { lat: 0, lng: 0 }, km: 100, points: 90, score: 90 });
const progress = (cityIds: number[], n: number): DailyProgress => ({
  dateISO: TODAY,
  cityIds,
  rounds: cityIds.slice(0, n).map(round),
});
const base = { dateISO: TODAY, todaysCities: today, statsLastPlayedDate: '', historyToday: null, cityById: lookup };

describe("Map Fury: what today's daily opens to", () => {
  it('nothing played: a fresh daily on today\'s cities', () => {
    expect(resolveDailyLoad({ ...base, progress: null })).toEqual({ kind: 'game', cities: today, rounds: [] });
  });

  it("resumes or shows today's game on today's cities", () => {
    const p = progress([1, 2, 3, 4, 5], 5);
    expect(resolveDailyLoad({ ...base, progress: p })).toEqual({ kind: 'game', cities: today, rounds: p.rounds });
  });

  it('a finished game on a changed city list opens on its own cities, not a playable daily', () => {
    const p = progress([7, 8, 9, 10, 11], 5);
    const load = resolveDailyLoad({ ...base, progress: p, statsLastPlayedDate: TODAY });
    expect(load).toEqual({ kind: 'game', cities: [7, 8, 9, 10, 11].map(city), rounds: p.rounds });
  });

  it('finished, but a city no longer exists: the done card with the history score', () => {
    const p = progress([7, 8, 9, 10, 5000], 5);
    const historyToday = { dateISO: TODAY, score: 812, rounds: [] };
    expect(resolveDailyLoad({ ...base, progress: p, statsLastPlayedDate: TODAY, historyToday })).toEqual({
      kind: 'done',
      score: 812,
    });
  });

  it('saved rounds lost but the stats record today: the done card, never a playable daily', () => {
    expect(resolveDailyLoad({ ...base, progress: null, statsLastPlayedDate: TODAY })).toEqual({ kind: 'done', score: null });
  });

  it('only the history records today: the done card with its score', () => {
    const historyToday = { dateISO: TODAY, score: 640, rounds: [] };
    expect(resolveDailyLoad({ ...base, progress: null, historyToday })).toEqual({ kind: 'done', score: 640 });
  });

  it('an unfinished game on a changed city list is dropped for a fresh daily, as before', () => {
    const p = progress([7, 8, 9, 10, 11], 2);
    expect(resolveDailyLoad({ ...base, progress: p })).toEqual({ kind: 'game', cities: today, rounds: [] });
  });
});
