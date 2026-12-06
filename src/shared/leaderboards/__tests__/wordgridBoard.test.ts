import AsyncStorage from '@react-native-async-storage/async-storage';
import { BOARDS, gameForBoard } from '../boards';
import { dailySubmissionState, pendingValueFor, SUBMITTED_KEY } from '../submit';

const OLD = 'wf.daily.wordgrid';
const NEW = 'wf.daily.wordgrid2';
const DAY = '2026-12-10';

describe('Word Grid daily board (1.2.1)', () => {
  beforeEach(() => AsyncStorage.clear());

  it('uses the new board id, and the old one belongs to no game', () => {
    expect(BOARDS.wordgrid.boardId).toBe(NEW);
    expect(gameForBoard(NEW)).toBe('wordgrid');
    expect(gameForBoard(OLD)).toBeNull();
  });

  it('a score 1.2.0 queued for the old board is not read as the new one', async () => {
    await AsyncStorage.setItem(
      'leaderboard_pending_v1',
      JSON.stringify([{ boardId: OLD, value: 2400, context: 0, puzzleDateISO: DAY }])
    );
    expect(await pendingValueFor('wordgrid', DAY)).toBeNull();
    expect(await dailySubmissionState('wordgrid', DAY)).toBe('none');
  });

  it('a score posted to the old board is not counted as posted to the new one', async () => {
    await AsyncStorage.setItem(SUBMITTED_KEY, JSON.stringify({ [OLD]: { date: DAY, mine: true } }));
    expect(await dailySubmissionState('wordgrid', DAY)).toBe('none');
  });
});
