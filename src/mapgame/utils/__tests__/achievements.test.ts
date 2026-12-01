import { MAPGAME_ACHIEVEMENTS, achievementsEarned, checkGameAchievements, getUnlockedAchievements } from '../achievements';
import { CITIES, City } from '../generator';
import { RoundResult, emptyStats, withDailyGame, withQuickPlayGame } from '../storage';

const MULT = [1, 1, 2, 3, 3];
const byName = (n: string) => CITIES.find((c) => c.name === n)!;
const WORLD = ['Tokyo', 'Cape Town', 'London', 'Rio de Janeiro', 'New York City'].map(byName);
const EUROPE = ['London', 'Paris', 'Berlin', 'Madrid', 'Rome'].map(byName);

function game(cities: City[], kms: number[], points: number[]): RoundResult[] {
  return cities.map((c, i) => ({ cityId: c.id, pin: { lat: 0, lng: 0 }, km: kms[i], points: points[i], score: points[i] * MULT[i] }));
}

describe('map game achievements', () => {
  it('has unique ids and no em dashes', () => {
    expect(new Set(MAPGAME_ACHIEVEMENTS.map((a) => a.id)).size).toBe(MAPGAME_ACHIEVEMENTS.length);
    expect(MAPGAME_ACHIEVEMENTS.filter((a) => (a.name + a.description).includes(String.fromCharCode(0x2014)))).toEqual([]);
  });

  it('a strong first daily', () => {
    const rounds = game(WORLD, [10, 200, 300, 15, 450], [100, 94, 90, 100, 86]);
    const stats = withDailyGame(emptyStats(), rounds, '2026-12-01');
    const ids = achievementsEarned({ mode: 'daily', rounds, cities: WORLD, stats, allInRightCountry: true });
    expect(ids).toEqual(
      expect.arrayContaining(['mg_first_daily', 'mg_first_perfect', 'mg_all_500', 'mg_triple_25', 'mg_right_country_5', 'mg_five_continents']),
    );
    expect(ids).not.toContain('mg_first_quick');
    expect(ids).not.toContain('mg_first_1000');
  });

  it('one continent is not a world tour; a far pin is not "never lost"', () => {
    const rounds = game(EUROPE, [100, 100, 100, 100, 900], [97, 97, 97, 97, 74]);
    const stats = withQuickPlayGame(emptyStats(), rounds);
    const ids = achievementsEarned({ mode: 'practice', rounds, cities: EUROPE, stats, allInRightCountry: false });
    expect(ids).toContain('mg_first_quick');
    expect(ids).not.toContain('mg_five_continents');
    expect(ids).not.toContain('mg_all_500');
    expect(ids).not.toContain('mg_right_country_5');
  });

  it('three Quick Play games over 800 in a row', () => {
    const great = game(WORLD, [1, 1, 1, 1, 1], [100, 100, 100, 100, 100]);
    let stats = emptyStats();
    for (let i = 0; i < 3; i++) stats = withQuickPlayGame(stats, great);
    const ids = achievementsEarned({ mode: 'practice', rounds: great, cities: WORLD, stats, allInRightCountry: true });
    expect(ids).toEqual(expect.arrayContaining(['mg_quick_800_x3', 'mg_first_1000', 'mg_first_900']));
  });

  it('only returns what is newly unlocked', async () => {
    const rounds = game(WORLD, [10, 10, 10, 10, 10], [100, 100, 100, 100, 100]);
    const stats = withDailyGame(emptyStats(), rounds, '2026-12-01');
    const g = { mode: 'daily' as const, rounds, cities: WORLD, stats, allInRightCountry: true };
    const first = await checkGameAchievements(g);
    expect(first.length).toBeGreaterThan(3);
    expect(await checkGameAchievements(g)).toEqual([]);
    expect((await getUnlockedAchievements()).map((a) => a.id).sort()).toEqual(first.map((a) => a.id).sort());
  });
});
