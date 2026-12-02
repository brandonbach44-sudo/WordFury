// Report a word (home row and Settings): the form's prefill and the row's
// subtitle. The row itself is always shown, whatever is pending.
import { REPORT_WORD_PREFILL, reportWordMessage } from '../ReportWordForm';
import { reportWordSubtitle } from '../ReportWordRow';

jest.mock('../../../FeedbackForm', () => () => null);
jest.mock('expo-router', () => ({ useFocusEffect: () => {} }));

describe('Report a word', () => {
  it('prefills the plain sentence when nothing is pending', () => {
    expect(reportWordMessage([])).toBe(REPORT_WORD_PREFILL);
    expect(REPORT_WORD_PREFILL).toBe('Words I think should be accepted: ');
  });

  it('prefills the pending words by game when there are some', () => {
    const msg = reportWordMessage([
      { word: 'FLORP', gameId: 'hexhive', dateISO: '2026-12-02' },
      { word: 'GRUMBO', gameId: 'wordgrid', dateISO: '2026-12-02' },
    ]);
    expect(msg).toContain('Hex Hive: FLORP');
    expect(msg).toContain('Word Grid: GRUMBO');
  });

  it('the subtitle mentions pending words, and still reads well with none', () => {
    expect(reportWordSubtitle(0)).toBe("A real word a game didn't accept");
    expect(reportWordSubtitle(1)).toBe("1 word you tried wasn't accepted");
    expect(reportWordSubtitle(2)).toBe("2 words you tried weren't accepted");
  });
});
