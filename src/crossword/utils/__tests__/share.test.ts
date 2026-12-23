import { buildShareText, clueReportMessage, shareDate, timeBreakdown } from '../share';

describe('crossword share text', () => {
  it('formats the date like "Sun, Mar 28"', () => {
    expect(shareDate('2027-03-28')).toBe('Sun, Mar 28');
  });

  it('shows the time and no help, with the theme on Sundays only', () => {
    expect(buildShareText({ dateISO: '2027-03-28', title: 'Pizza Night', solved: true, finalSeconds: 102, assists: 0 })).toBe(
      'Word Fury Crossword · Sun, Mar 28\nPizza Night\n⏱ 1:42 · no help',
    );
    expect(buildShareText({ dateISO: '2027-03-29', title: null, solved: true, finalSeconds: 132, assists: 2 })).toBe(
      'Word Fury Crossword · Mon, Mar 29\n⏱ 2:12 · 2 assists',
    );
    expect(buildShareText({ dateISO: '2027-03-29', title: null, solved: true, finalSeconds: 60, assists: 1 })).toMatch(/1 assist$/);
  });

  it('says Revealed for a reveal, and never shows letters', () => {
    expect(buildShareText({ dateISO: '2027-03-29', title: null, solved: false, finalSeconds: null, assists: 4 })).toBe(
      'Word Fury Crossword · Mon, Mar 29\nRevealed',
    );
  });

  it('breaks down a time with assists', () => {
    expect(timeBreakdown(102, 2, 132)).toBe('1:42 + 2 assists = 2:12');
    expect(timeBreakdown(102, 0, 102)).toBe('1:42');
  });

  it('fills the clue report with the puzzle and the clue', () => {
    const m = clueReportMessage({ puzzleId: 'cw-0001', dateISO: '2027-02-01', label: '1 Across', clue: 'Captain America, for short', answer: 'CAP' });
    expect(m).toContain('cw-0001');
    expect(m).toContain('1 Across: "Captain America, for short" (CAP)');
  });
});
