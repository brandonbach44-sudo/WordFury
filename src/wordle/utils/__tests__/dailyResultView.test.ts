// Furdle's menu View Result reads today's saved lock and leaves the live game
// (a Quick Play especially) alone.
import { lockEvaluationRows, savedDailyBoard, showBoardAfterViewResult } from '../dailyResultView';

describe('Furdle View Result', () => {
  it('closing reveals the board only when it is the finished Daily', () => {
    expect(showBoardAfterViewResult('daily', 'won')).toBe(true);
    expect(showBoardAfterViewResult('daily', 'lost')).toBe(true);
    // A Quick Play in memory, in progress or finished: stay on the menu.
    expect(showBoardAfterViewResult('practice', 'playing')).toBe(false);
    expect(showBoardAfterViewResult('practice', 'won')).toBe(false);
    // A daily board still being played is not today's finished Daily.
    expect(showBoardAfterViewResult('daily', 'playing')).toBe(false);
  });

  it("reads the saved Daily's letter colors", () => {
    const evaluations = [
      [
        { letter: 'C', state: 'absent' },
        { letter: 'R', state: 'present' },
        { letter: 'A', state: 'correct' },
      ],
    ];
    expect(lockEvaluationRows(evaluations)).toEqual([['absent', 'present', 'correct']]);
  });

  it('a lock without saved rows (or with odd ones) gives none, never a crash', () => {
    expect(lockEvaluationRows(undefined)).toEqual([]);
    expect(lockEvaluationRows('nope')).toEqual([]);
    expect(lockEvaluationRows([[null, { state: 'weird' }], 'x'])).toEqual([['empty', 'empty']]);
  });
});

describe('Furdle View Puzzle from a saved Daily', () => {
  const row = (states: string[]) => states.map((state) => ({ letter: 'A', state }));

  it('rebuilds the finished board from the lock', () => {
    const lock = {
      result: 'won',
      guesses: ['crane', 'stalk'],
      evaluations: [row(['absent', 'absent', 'present', 'absent', 'absent']), row(['correct', 'correct', 'correct', 'correct', 'correct'])],
    };
    expect(savedDailyBoard(lock)).toEqual({
      guesses: ['crane', 'stalk'],
      rows: [
        ['absent', 'absent', 'present', 'absent', 'absent'],
        ['correct', 'correct', 'correct', 'correct', 'correct'],
      ],
      won: true,
    });
  });

  it('a lost Daily is not won', () => {
    expect(savedDailyBoard({ result: 'lost', guesses: ['crane'], evaluations: [row(['absent'])] })?.won).toBe(false);
  });

  it('no board for a lock from an older build, or one that does not line up', () => {
    expect(savedDailyBoard(null)).toBeNull();
    expect(savedDailyBoard({ result: 'won' })).toBeNull();
    expect(savedDailyBoard({ result: 'won', guesses: [] })).toBeNull();
    expect(savedDailyBoard({ result: 'won', guesses: ['crane', 'stalk'], evaluations: [row(['absent'])] })).toBeNull();
    expect(savedDailyBoard({ result: 'won', guesses: ['crane', 7], evaluations: [row(['a']), row(['b'])] })).toBeNull();
  });
});
