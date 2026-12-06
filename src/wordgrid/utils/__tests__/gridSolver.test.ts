import { longestWordLength } from '../gridSolver';
import { isValidWord } from '../validator';

const g = (rows: string[]) => rows.map((r) => r.split(''));

describe('longestWordLength', () => {
  it('finds an 8-letter word snaking through the grid', () => {
    // PAINTERS: P A I N along the top, then T E R S back along row 2.
    expect(isValidWord('painters')).toBe(true);
    expect(longestWordLength(g(['PAIN', 'SRET', 'QQQQ', 'QQQQ']))).toBe(8);
  });

  it('finds the expected length for a fixed grid with no long word', () => {
    // C A T in a corner (CAT, ACT) plus Q filler, which spells nothing.
    expect(longestWordLength(g(['CAQQ', 'TQQQ', 'QQQQ', 'QQQQ']))).toBe(3);
  });

  it('never uses a tile twice', () => {
    // NOON needs two Os and two Ns; this grid has one of each.
    expect(isValidWord('noon')).toBe(true);
    expect(longestWordLength(g(['NOQQ', 'QQQQ', 'QQQQ', 'QQQQ']))).toBeLessThan(4);
  });

  it('needs neighbouring tiles', () => {
    // C A T spread so no two letters touch.
    expect(longestWordLength(g(['CQAQ', 'QQQQ', 'TQQQ', 'QQQQ']))).toBe(0);
  });

  it('returns 0 for a grid with no words', () => {
    expect(longestWordLength(g(['QQQQ', 'QQQQ', 'QQQQ', 'QQQQ']))).toBe(0);
  });
});
