import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  RoundResult,
  SCORE_BUCKETS,
  averageMissKm,
  averageScore,
  rightCountryPercent,
  scoreBucket,
  withDailyBucketsFromHistory,
  emptyStats,
  historyEntry,
  lifetimeStats,
  liveStreak,
  mapGameRequiredForPerfectDay,
  mapGameRequiredFrom,
  recordFinishedGame,
  loadDailyHistory,
  loadMapGameStats,
  withDailyGame,
  withQuickPlayGame,
} from '../storage';

// Real city ids: Tokyo (Asia), Cape Town (Africa), London (Europe), Rio (South America), Sydney (Oceania).
const IDS = [1850147, 3369157, 2643743, 3451190, 2147714];

function game(kms: number[], points: number[], mult = [1, 1, 2, 3, 3]): RoundResult[] {
  return kms.map((km, i) => ({ cityId: IDS[i], pin: { lat: 0, lng: 0 }, km, points: points[i], score: points[i] * mult[i] }));
}

describe('map game stats', () => {
  it('adds a daily and builds the streak', () => {
    let s = emptyStats();
    s = withDailyGame(s, game([10, 50, 100, 300, 2000], [100, 98, 97, 90, 51]), '2026-12-01');
    expect(s.daily.gamesPlayed).toBe(1);
    expect(s.daily.currentStreak).toBe(1);
    expect(s.daily.perfectPins).toBe(1);
    expect(s.daily.closestKm).toBe(10);
    expect(s.daily.bestScore).toBe(100 + 98 + 194 + 270 + 153);
    s = withDailyGame(s, game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]), '2026-12-02');
    expect(s.daily.currentStreak).toBe(2);
    expect(s.daily.gamesOver900).toBe(1);
    expect(s.daily.bestStreak).toBe(2);
    // Skipping a day restarts the streak.
    s = withDailyGame(s, game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]), '2026-12-04');
    expect(s.daily.currentStreak).toBe(1);
    expect(s.daily.bestStreak).toBe(2);
  });

  it('never counts the same daily date twice', () => {
    const s = withDailyGame(emptyStats(), game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]), '2026-12-01');
    expect(withDailyGame(s, game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]), '2026-12-01')).toBe(s);
  });

  it('keeps Quick Play separate and tracks runs over 800', () => {
    let s = emptyStats();
    const great = game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]);
    const poor = game([5000, 5000, 5000, 5000, 5000], [19, 19, 19, 19, 19]);
    s = withQuickPlayGame(s, great);
    s = withQuickPlayGame(s, great);
    expect(s.quickplay.over800Run).toBe(2);
    s = withQuickPlayGame(s, poor);
    expect(s.quickplay.over800Run).toBe(0);
    expect(s.quickplay.bestOver800Run).toBe(2);
    expect(s.daily.gamesPlayed).toBe(0);
    expect(averageScore(s.quickplay)).toBe(Math.round((1000 + 1000 + 190) / 3));
  });

  it('adds lifetime and continents', () => {
    let s = withDailyGame(emptyStats(), game([10, 10, 10, 10, 10], [100, 100, 100, 100, 100]), '2026-12-01');
    s = withQuickPlayGame(s, game([3, 400, 400, 400, 400], [100, 88, 88, 88, 88]));
    const life = lifetimeStats(s);
    expect(life.gamesPlayed).toBe(2);
    expect(life.closestKm).toBe(3);
    expect(s.continents).toEqual(['Africa', 'Asia', 'Europe', 'Oceania', 'South America']);
  });

  it('shows a broken streak as 0', () => {
    const s = withDailyGame(emptyStats(), game([1, 1, 1, 1, 1], [100, 100, 100, 100, 100]), '2026-12-01');
    expect(liveStreak(s, '2026-12-02')).toBe(1);
    expect(liveStreak(s, '2026-12-03')).toBe(0);
  });

  it('records a finished daily once, with history', async () => {
    const rounds = game([10, 10, 10, 10, 10], [100, 100, 100, 100, 100]);
    await recordFinishedGame('daily', rounds, '2026-12-01');
    await recordFinishedGame('daily', rounds, '2026-12-01');
    const stats = await loadMapGameStats();
    expect(stats.daily.gamesPlayed).toBe(1);
    const history = await loadDailyHistory();
    expect(history['2026-12-01']).toEqual(historyEntry('2026-12-01', rounds));
  });
});

describe('Perfect Day grace period', () => {
  it('requires the map game after the first daily', () => {
    expect(mapGameRequiredForPerfectDay('2026-12-01', true, '2026-12-01')).toBe(true);
  });
  it('waits 7 days from first seeing the map game otherwise', () => {
    expect(mapGameRequiredForPerfectDay('2026-12-01', false, '2026-12-07')).toBe(false);
    expect(mapGameRequiredForPerfectDay('2026-12-01', false, '2026-12-08')).toBe(true);
    expect(mapGameRequiredForPerfectDay('2026-12-28', false, '2027-01-04')).toBe(true);
  });
  it('is not required before the first-seen date is known', () => {
    expect(mapGameRequiredForPerfectDay(null, false, '2026-12-01')).toBe(false);
  });
});

describe('mapGameRequiredFrom', () => {
  it('is the earlier of the first daily and the end of the grace week', () => {
    expect(mapGameRequiredFrom('2026-12-01', '2026-12-03')).toBe('2026-12-03');
    expect(mapGameRequiredFrom('2026-12-01', '2026-12-20')).toBe('2026-12-08');
    expect(mapGameRequiredFrom('2026-12-01', null)).toBe('2026-12-08');
    expect(mapGameRequiredFrom(null, '2026-12-05')).toBe('2026-12-05');
    expect(mapGameRequiredFrom(null, null)).toBeNull();
  });
});

describe('Phase 3 stats', () => {
  it('counts right-country pins, the longest miss, countries and the score band', () => {
    const rounds = game([10, 50, 100, 300, 12000], [100, 98, 97, 90, 2]);
    const s = withDailyGame(emptyStats(), rounds, '2026-12-01', [true, true, false, true, false]);
    expect(s.daily.rightCountryPins).toBe(3);
    expect(s.daily.longestMissKm).toBe(12000);
    expect(s.countries).toEqual(['AU', 'BR', 'GB', 'JP', 'ZA']);
    expect(s.daily.scoreBuckets[scoreBucket(100 + 98 + 194 + 270 + 6)]).toBe(1);
    expect(averageMissKm(s.daily)).toBe(Math.round((10 + 50 + 100 + 300 + 12000) / 5));
    expect(rightCountryPercent(s.daily)).toBe(60);
  });

  it('puts scores in the 8 bands', () => {
    expect([0, 299, 300, 399, 400, 799, 800, 899, 900, 1000].map(scoreBucket)).toEqual([0, 0, 1, 1, 2, 5, 6, 6, 7, 7]);
    expect(SCORE_BUCKETS).toHaveLength(8);
  });

  it('rebuilds the daily distribution from history', () => {
    const s = withDailyBucketsFromHistory(emptyStats(), {
      a: { dateISO: 'a', score: 669, rounds: [] },
      b: { dateISO: 'b', score: 250, rounds: [] },
      c: { dateISO: 'c', score: 612, rounds: [] },
    });
    expect(s.daily.scoreBuckets).toEqual([1, 0, 0, 0, 2, 0, 0, 0]);
  });

  it('loads stats saved before Phase 3 with defaults and a rebuilt daily distribution', async () => {
    await AsyncStorage.setItem(
      'mapgame_stats_v1',
      JSON.stringify({ daily: { gamesPlayed: 1, totalScore: 669, lastPlayedDate: '2026-12-01' }, quickplay: {}, continents: ['Asia'] }),
    );
    await AsyncStorage.setItem('mapgame_daily_history_v1', JSON.stringify({ '2026-12-01': { dateISO: '2026-12-01', score: 669, rounds: [] } }));
    const s = await loadMapGameStats();
    expect(s.countries).toEqual([]);
    expect(s.daily.rightCountryPins).toBe(0);
    expect(s.daily.scoreBuckets[scoreBucket(669)]).toBe(1);
    expect(s.quickplay.scoreBuckets).toHaveLength(8);
  });
});
