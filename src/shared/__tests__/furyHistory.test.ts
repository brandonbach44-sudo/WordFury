import { ALL_GAME_IDS, type GameId } from '../dailyReminders';
import { isPerfectHistoryDay, neededClearedOn, perfectDayCountFor, summariseFuryHistory, type FuryDay } from '../furyHistory';

const WORD_GAMES = ALL_GAME_IDS.filter((id) => id !== 'mapgame' && id !== 'sudoku');

function day(dateISO: string, ids: GameId[]): FuryDay {
  const games: FuryDay['games'] = {};
  for (const id of ids) games[id] = { result: 'played', detail: '' };
  return { dateISO, count: ids.length, games };
}

describe('Perfect Day per date with the map game', () => {
  const requiredFrom = { mapgame: '2026-12-08' };

  it('keeps 8-game Perfect Days from before the map game counted', () => {
    expect(isPerfectHistoryDay(day('2026-11-20', WORD_GAMES), requiredFrom)).toBe(true);
    expect(perfectDayCountFor('2026-11-20', requiredFrom)).toBe(8);
  });

  it('treats a map game in the grace week as a bonus, not a requirement', () => {
    const sevenPlusMap = day('2026-12-03', [...WORD_GAMES.slice(1), 'mapgame']);
    expect(isPerfectHistoryDay(sevenPlusMap, requiredFrom)).toBe(false);
    expect(neededClearedOn(sevenPlusMap, requiredFrom)).toBe(7);
    expect(isPerfectHistoryDay(day('2026-12-03', [...WORD_GAMES, 'mapgame']), requiredFrom)).toBe(true);
  });

  it('needs all 9 once the map game counts', () => {
    expect(isPerfectHistoryDay(day('2026-12-08', WORD_GAMES), requiredFrom)).toBe(false);
    expect(isPerfectHistoryDay(day('2026-12-08', [...WORD_GAMES, 'mapgame']), requiredFrom)).toBe(true);
    expect(perfectDayCountFor('2026-12-08', requiredFrom)).toBe(9);
  });

  it('never requires the map game before its date is known', () => {
    expect(isPerfectHistoryDay(day('2027-03-01', WORD_GAMES), {})).toBe(true);
  });

  it('counts Perfect Days in the summary the same way', () => {
    const history = {
      '2026-11-20': day('2026-11-20', WORD_GAMES),
      '2026-12-08': day('2026-12-08', WORD_GAMES),
      '2026-12-09': day('2026-12-09', [...WORD_GAMES, 'mapgame']),
    };
    expect(summariseFuryHistory(history, requiredFrom).perfectDaysInHistory).toBe(2);
  });
});
