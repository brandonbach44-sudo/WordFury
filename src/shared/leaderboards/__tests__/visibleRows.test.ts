import type { BoardRow } from '../entries';
import { DAILY_BOARD_TOP, topThenYou, WEEKLY_BOARD_TOP } from '../visibleRows';

const row = (place: number, playerId = `p${place}`): BoardRow =>
  ({ playerId, alias: playerId, value: 1000 - place, rank: place, place, context: 0 }) as unknown as BoardRow;
const board = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));
const ids = (rows: BoardRow[]) => rows.map((r) => r.playerId);

describe('leaderboards list the top rows, then your row', () => {
  it('daily boards: top 3, then you at 12th, nothing in between', () => {
    const { top, you } = topThenYou(board(25), row(12), DAILY_BOARD_TOP);
    expect(ids(top)).toEqual(['p1', 'p2', 'p3']);
    expect(you?.playerId).toBe('p12');
  });

  it('weekly board: top 5, then you at 8th', () => {
    const { top, you } = topThenYou(board(25), row(8), WEEKLY_BOARD_TOP);
    expect(ids(top)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(you?.playerId).toBe('p8');
  });

  it('you below the 25 rows fetched still show', () => {
    expect(topThenYou(board(25), row(400), DAILY_BOARD_TOP).you?.playerId).toBe('p400');
  });

  it('you in the top rows are not repeated below', () => {
    expect(topThenYou(board(25), row(2), DAILY_BOARD_TOP).you).toBeNull();
    expect(topThenYou(board(25), row(5), WEEKLY_BOARD_TOP).you).toBeNull();
    // 4th is outside the daily top 3 but inside the weekly top 5.
    expect(topThenYou(board(25), row(4), DAILY_BOARD_TOP).you?.playerId).toBe('p4');
    expect(topThenYou(board(25), row(4), WEEKLY_BOARD_TOP).you).toBeNull();
  });

  it('short boards and no score of your own', () => {
    expect(ids(topThenYou(board(2), null, DAILY_BOARD_TOP).top)).toEqual(['p1', 'p2']);
    expect(topThenYou(board(2), null, DAILY_BOARD_TOP).you).toBeNull();
    expect(topThenYou([], row(1), DAILY_BOARD_TOP)).toEqual({ top: [], you: row(1) });
  });
});
