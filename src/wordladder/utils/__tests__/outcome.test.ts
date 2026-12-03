// Word Ladder says "Gave up" only when the player tapped Give Up.
import { ladderOutcome, notWonLabel } from '../outcome';

describe('Word Ladder outcome labels', () => {
  it('a tapped Give Up says Gave up', () => {
    expect(ladderOutcome('gave_up')).toBe('gave_up');
    expect(notWonLabel(ladderOutcome('gave_up'))).toBe('Gave up');
  });

  it('a win is a win', () => {
    expect(ladderOutcome('won')).toBe('won');
  });

  it('anything else is Not finished, never Gave up', () => {
    for (const r of ['playing', undefined, null, '', 'lost', 42]) {
      expect(ladderOutcome(r)).toBe('unfinished');
      expect(notWonLabel(ladderOutcome(r))).toBe('Not finished');
    }
  });
});
