import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAPGAME_ACHIEVEMENTS,
  achievementsEarned,
  achievementsFromStats,
  checkGameAchievements,
  getUnlockedAchievements,
  syncAchievementsFromStats,
} from '../achievements';
import { CITIES, City } from '../generator';
import { roundPoints } from '../scoring';
import { MapGameStats, RoundResult, emptyStats, withDailyGame, withQuickPlayGame } from '../storage';

const MULT = [1, 1, 2, 3, 3];
const city = (n: string) => {
  const c = CITIES.find((x) => x.name === n);
  if (!c) throw new Error(`no city ${n}`);
  return c;
};

/** A game from five cities and five miss distances, scored on the final curve. */
function game(cities: City[], kms: number[]): RoundResult[] {
  return cities.map((c, i) => {
    const points = roundPoints(kms[i]);
    return { cityId: c.id, pin: { lat: 0, lng: 0 }, km: kms[i], points, score: points * MULT[i] };
  });
}

// Brandon's December 1, 2026 games (plan 11.1 and 11.2).
const DEC1_DAILY_CITIES = ['Casablanca', 'Liverpool', 'Zhangjiajie', 'Crotone', 'Gurúè'].map(city);
const DEC1_DAILY_KM = [2924, 50, 1964, 171, 2166]; // 669
const DEC1_QUICK_CITIES = ['Lviv', 'Kyoto', 'Misratah', 'Macaé', 'Korba'].map(city);
const DEC1_QUICK_KM = [2753, 582, 4129, 2532, 935]; // 520

const WORLD = ['Tokyo', 'Cape Town', 'London', 'Rio de Janeiro', 'Sydney'].map(city);

function earned(rounds: RoundResult[], stats: MapGameStats, cities: City[] = WORLD, allInRightCountry = false) {
  return achievementsEarned({ mode: 'daily', rounds, cities, stats, allInRightCountry });
}

beforeEach(() => AsyncStorage.clear());

describe('the final list', () => {
  it('has 38 achievements with unique ids, all difficulties set, no em dashes', () => {
    expect(MAPGAME_ACHIEVEMENTS).toHaveLength(38);
    expect(new Set(MAPGAME_ACHIEVEMENTS.map((a) => a.id)).size).toBe(38);
    for (const a of MAPGAME_ACHIEVEMENTS) {
      expect(a.difficulty).toBeGreaterThanOrEqual(1);
      expect(a.difficulty).toBeLessThanOrEqual(5);
      expect(a.name + a.description).not.toContain(String.fromCharCode(0x2014));
    }
  });
});

describe('a typical first game unlocks exactly one', () => {
  it("Brandon's December 1 daily as a first daily: First Flight only", () => {
    const rounds = game(DEC1_DAILY_CITIES, DEC1_DAILY_KM);
    const stats = withDailyGame(emptyStats(), rounds, '2026-12-01');
    expect(stats.daily.totalScore).toBe(669);
    expect(earned(rounds, stats, DEC1_DAILY_CITIES)).toEqual(['mg_first_daily']);
  });

  it("Brandon's December 1 Quick Play as a first Quick Play: Warm-Up Lap only", () => {
    const rounds = game(DEC1_QUICK_CITIES, DEC1_QUICK_KM);
    const stats = withQuickPlayGame(emptyStats(), rounds);
    expect(stats.quickplay.totalScore).toBe(520);
    expect(
      achievementsEarned({ mode: 'practice', rounds, cities: DEC1_QUICK_CITIES, stats, allInRightCountry: false }),
    ).toEqual(['mg_first_quick']);
  });
});

describe('big games and sharp rounds', () => {
  const play = (kms: number[], allInRightCountry = false) => {
    const rounds = game(WORLD, kms);
    return earned(rounds, withDailyGame(emptyStats(), rounds, '2026-12-01'), WORLD, allInRightCountry);
  };

  it('700, 800, 900 and 1,000 at their edges', () => {
    // Scores built from round points: [p1, p2, p3 (x2), p4 (x3), p5 (x3)].
    const scoreOf = (kms: number[]) => game(WORLD, kms).reduce((s, r) => s + r.score, 0);
    const k700 = [0, 0, 0, 2050, 2050];
    const k699 = [26, 0, 0, 2050, 2050]; // the first pin 99 instead of 100
    expect(scoreOf(k700)).toBe(700);
    expect(scoreOf(k699)).toBe(699);
    expect(play(k699)).not.toContain('mg_score_700');
    expect(play(k700)).toContain('mg_score_700');
    expect(play([0, 0, 0, 0, 0])).toEqual(expect.arrayContaining(['mg_score_800', 'mg_first_900', 'mg_first_1000']));
  });

  it('All Green needs 90 on every round (332 km is green, 333 is not)', () => {
    expect(play([332, 332, 332, 332, 332])).toContain('mg_all_green');
    expect(play([332, 332, 332, 332, 333])).not.toContain('mg_all_green');
  });

  it('Never Lost: every round within 1,000 km', () => {
    expect(play([1000, 1000, 1000, 1000, 1000])).toContain('mg_all_1000km');
    expect(play([1000, 1000, 1000, 1000, 1001])).not.toContain('mg_all_1000km');
  });

  it('Needle in a Haystack: a perfect pin on a x3 round, not on a x1', () => {
    expect(play([5000, 5000, 5000, 10, 5000])).toContain('mg_triple_25');
    expect(play([10, 5000, 5000, 5000, 5000])).not.toContain('mg_triple_25');
  });

  it('Double Bullseye: two perfect pins in one game', () => {
    expect(play([10, 20, 5000, 5000, 5000])).toContain('mg_double_perfect');
    expect(play([10, 30, 5000, 5000, 5000])).not.toContain('mg_double_perfect');
  });

  it('Border Patrol: all five in the right country', () => {
    expect(play([500, 500, 500, 500, 500], true)).toContain('mg_right_country_5');
    expect(play([500, 500, 500, 500, 500], false)).not.toContain('mg_right_country_5');
  });

  it('spectacular misses: more than 10,000 and 18,000 km', () => {
    expect(play([10000, 100, 100, 100, 100])).not.toContain('mg_miss_10000');
    expect(play([10001, 100, 100, 100, 100])).toContain('mg_miss_10000');
    expect(play([18000, 100, 100, 100, 100])).not.toContain('mg_miss_18000');
    expect(play([18001, 100, 100, 100, 100])).toEqual(expect.arrayContaining(['mg_miss_10000', 'mg_miss_18000']));
  });
});

describe('from stats over time', () => {
  const base = () => emptyStats();

  it('counts of dailies, Quick Play games and perfect pins', () => {
    const s = base();
    s.daily.gamesPlayed = 365;
    s.quickplay.gamesPlayed = 500;
    s.daily.perfectPins = 60;
    s.quickplay.perfectPins = 40;
    expect(achievementsFromStats(s)).toEqual(
      expect.arrayContaining([
        'mg_daily_10', 'mg_daily_50', 'mg_daily_100', 'mg_daily_365',
        'mg_quick_25', 'mg_quick_100', 'mg_quick_500',
        'mg_perfect_10', 'mg_perfect_50', 'mg_perfect_100',
      ]),
    );
    s.daily.gamesPlayed = 9;
    expect(achievementsFromStats(s)).not.toContain('mg_daily_10');
  });

  it('streaks 3, 7, 30, 100 and 365', () => {
    const s = base();
    s.daily.bestStreak = 364;
    const ids = achievementsFromStats(s);
    expect(ids).toEqual(expect.arrayContaining(['mg_streak_3', 'mg_streak_7', 'mg_streak_30', 'mg_streak_100']));
    expect(ids).not.toContain('mg_streak_365');
    s.daily.bestStreak = 365;
    expect(achievementsFromStats(s)).toContain('mg_streak_365');
  });

  it('Hot Streak: 3 Quick Play games of 800+ in a row', () => {
    const great = game(WORLD, [0, 0, 0, 0, 0]);
    let s = base();
    s = withQuickPlayGame(s, great);
    s = withQuickPlayGame(s, great);
    expect(achievementsFromStats(s)).not.toContain('mg_quick_800_x3');
    s = withQuickPlayGame(s, great);
    expect(achievementsFromStats(s)).toContain('mg_quick_800_x3');
  });

  it('lifetime score tiers, daily plus Quick Play', () => {
    const s = base();
    s.daily.totalScore = 6000;
    s.quickplay.totalScore = 3999;
    expect(achievementsFromStats(s)).not.toContain('mg_lifetime_10000');
    s.quickplay.totalScore = 4000;
    expect(achievementsFromStats(s)).toContain('mg_lifetime_10000');
    s.daily.totalScore = 500000;
    expect(achievementsFromStats(s)).toEqual(
      expect.arrayContaining(['mg_lifetime_50000', 'mg_lifetime_100000', 'mg_lifetime_250000', 'mg_lifetime_500000']),
    );
  });

  it('World Tour needs all 6 continents; passports 50 and 100 countries', () => {
    const s = base();
    s.continents = ['Africa', 'Asia', 'Europe', 'North America', 'South America'];
    expect(achievementsFromStats(s)).not.toContain('mg_six_continents');
    s.continents.push('Oceania');
    expect(achievementsFromStats(s)).toContain('mg_six_continents');
    s.countries = Array.from({ length: 49 }, (_, i) => `C${i}`);
    expect(achievementsFromStats(s)).not.toContain('mg_countries_50');
    s.countries = Array.from({ length: 100 }, (_, i) => `C${i}`);
    expect(achievementsFromStats(s)).toEqual(expect.arrayContaining(['mg_countries_50', 'mg_countries_100']));
  });
});

describe('unlocking', () => {
  it('shows at most 2 popups, hardest first; the rest unlock quietly', async () => {
    const rounds = game(WORLD, [0, 0, 0, 0, 0]); // a perfect 1,000
    const stats = withDailyGame(emptyStats(), rounds, '2026-12-01');
    const { popups, quiet } = await checkGameAchievements({
      mode: 'daily',
      rounds,
      cities: WORLD,
      stats,
      allInRightCountry: true,
    });
    expect(popups.map((a) => a.id)).toEqual(['mg_first_1000', 'mg_first_900']);
    expect(quiet.length).toBeGreaterThan(3);
    // Nothing twice.
    const again = await checkGameAchievements({ mode: 'daily', rounds, cities: WORLD, stats, allInRightCountry: true });
    expect(again.popups).toEqual([]);
    expect(again.quiet).toEqual([]);
    expect(await getUnlockedAchievements()).toHaveLength(popups.length + quiet.length);
  });

  it('a normal first game shows one popup', async () => {
    const rounds = game(DEC1_DAILY_CITIES, DEC1_DAILY_KM);
    const stats = withDailyGame(emptyStats(), rounds, '2026-12-01');
    const { popups, quiet } = await checkGameAchievements({
      mode: 'daily',
      rounds,
      cities: DEC1_DAILY_CITIES,
      stats,
      allInRightCountry: false,
    });
    expect(popups.map((a) => a.id)).toEqual(['mg_first_daily']);
    expect(quiet).toEqual([]);
  });

  it('unlocks what saved stats already earn, quietly, on update', async () => {
    const s = emptyStats();
    s.daily.gamesPlayed = 12;
    s.daily.bestStreak = 4;
    s.daily.bestScore = 712;
    await syncAchievementsFromStats(s);
    expect((await getUnlockedAchievements()).map((a) => a.id).sort()).toEqual(
      ['mg_daily_10', 'mg_first_daily', 'mg_score_700', 'mg_streak_3'].sort(),
    );
  });
});
