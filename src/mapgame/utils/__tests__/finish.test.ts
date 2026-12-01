// jest.mock calls are hoisted above the imports by babel-jest.
import { submitDaily } from '../../../shared/leaderboards/submit';
import { finishDaily } from '../finish';
import { RoundResult } from '../storage';

jest.mock('../../../shared/leaderboards/submit', () => ({ submitDaily: jest.fn() }));
jest.mock('../../../shared/dailyReminders', () => ({
  maybeFlagReminderOptIn: jest.fn(),
  syncDailyReminder: jest.fn(),
}));
jest.mock('../../../shared/reviewPrompt', () => ({ maybeRequestReview: jest.fn() }));
jest.mock('../../globe/countryMap', () => ({ loadCountryMap: jest.fn(() => Promise.reject(new Error('no map in tests'))) }));


const rounds: RoundResult[] = [1850147, 3369157, 2643743, 3451190, 2147714].map((cityId, i) => ({
  cityId,
  pin: { lat: 0, lng: 0 },
  km: 100,
  points: 97,
  score: 97 * [1, 1, 2, 3, 3][i],
}));

describe('finishDaily', () => {
  it('posts the score once per date', async () => {
    const first = await finishDaily(rounds, [], '2026-12-05');
    expect(first.firstTime).toBe(true);
    expect(submitDaily).toHaveBeenCalledWith('mapgame', { score: 970 }, '2026-12-05');
    const again = await finishDaily(rounds, [], '2026-12-05');
    // A 970: the two hardest pop up, the rest (First Flight among them) unlock quietly.
    expect(first.newAchievements.map((a) => a.id)).toEqual(['mg_first_900', 'mg_all_green']);
    expect(first.quietAchievements.map((a) => a.id)).toContain('mg_first_daily');
    expect(again.firstTime).toBe(false);
    expect(again.newAchievements).toEqual([]);
    expect(again.quietAchievements).toEqual([]);
    expect(submitDaily).toHaveBeenCalledTimes(1);
  });
});
