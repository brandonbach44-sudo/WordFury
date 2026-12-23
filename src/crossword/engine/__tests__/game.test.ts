import { buildGrid } from '../grid';
import {
  GameState,
  cellDescription,
  checkPuzzle,
  checkWord,
  correctWordCount,
  deleteLetter,
  goToSlot,
  isUsableState,
  newGame,
  revealLetter,
  revealPuzzle,
  revealWord,
  revealWordCost,
  stepClue,
  tapCell,
  toggleDirection,
  totalAssists,
  typeLetter,
} from '../game';
import { finalSeconds } from '../scoring';

// cw-0001:
//   C A P # #      0  1  2  3  4
//   A X I S #      5  6  7  8  9
//   T E X A S     10 11 12 13 14
//   # S E M I     15 16 17 18 19
//   # # L E T     20 21 22 23 24
const ROWS = ['CAP##', 'AXIS#', 'TEXAS', '#SEMI', '##LET'];
const grid = buildGrid(ROWS);
const ON = { skipFilled: true, jumpToNextClue: true };
const OFF = { skipFilled: false, jumpToNextClue: false };

function typeAll(s: GameState, letters: string, settings = ON): GameState {
  for (const ch of letters) s = typeLetter(s, grid, settings, ch).state;
  return s;
}

describe('numbering', () => {
  it('numbers the grid from the rows', () => {
    expect(grid.size).toBe(5);
    expect(grid.slots.filter((s) => s.dir === 'across').map((s) => `${s.num}${s.answer}`)).toEqual([
      '1CAP',
      '4AXIS',
      '6TEXAS',
      '8SEMI',
      '9LET',
    ]);
    expect(grid.slots.filter((s) => s.dir === 'down').map((s) => `${s.num}${s.answer}`)).toEqual([
      '1CAT',
      '2AXES',
      '3PIXEL',
      '5SAME',
      '7SIT',
    ]);
    expect(grid.numbers.slice(0, 5)).toEqual([1, 2, 3, 0, 0]);
  });

  it('works on a 7x7 grid with no symmetry', () => {
    const g = buildGrid(['###PEP#', '##MARES', '#PINATA', 'SON#SEW', 'CINDERS', 'ASIA###', 'REED###']);
    expect(g.size).toBe(7);
    expect(g.slots.find((s) => s.dir === 'down' && s.num === 7)?.answer).toBe('SCAR');
    expect(g.slots.find((s) => s.dir === 'across' && s.num === 9)?.answer).toBe('CINDERS');
  });
});

describe('typing', () => {
  it('starts on the first square of 1-Across', () => {
    const s = newGame(grid);
    expect(s.cursor).toBe(0);
    expect(s.dir).toBe('across');
  });

  it('moves to the next empty square in the word', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 1).state; // A
    s = typeAll(s, 'A');
    expect(s.cursor).toBe(2);
    // Fill P, then the empty C at the start of the word is next.
    s = typeAll(s, 'P');
    expect(s.cursor).toBe(0);
  });

  it('skips filled squares, but moves one square when typing over a letter', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 6).state; // X in AXIS
    s = typeAll(s, 'X'); // cursor to 7
    s = tapCell(s, grid, 5).state; // A
    s = typeAll(s, 'A'); // 6 is filled, skip to 7
    expect(s.cursor).toBe(7);
    // Typing over the filled X moves one square, to 7, even though it is empty
    // and it would anyway; check from a filled square with a filled next one.
    s = typeAll(s, 'IS'); // AXIS full -> jumps to next unfinished clue (6 Across)
    expect(s.cursor).toBe(10);
    s = tapCell(s, grid, 5).state;
    s = typeAll(s, 'Q'); // overwrite A: moves one square to 6 (filled)
    expect(s.cursor).toBe(6);
  });

  it('with Skip Filled off moves one square at a time', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 7).state;
    s = typeAll(s, 'I', OFF);
    s = tapCell(s, grid, 5).state;
    s = typeAll(s, 'A', OFF);
    expect(s.cursor).toBe(6);
  });

  it('at the end of a word goes back to its empty square, else the next unfinished clue', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 6).state;
    s = typeAll(s, 'XIS'); // 8 is the end; 5 still empty
    expect(s.cursor).toBe(5);
    s = typeAll(s, 'A'); // AXIS full: next unfinished clue is 6 Across
    expect(s.cursor).toBe(10);
    expect(s.dir).toBe('across');
  });

  it('jumps from the last Across to the first unfinished Down', () => {
    let s = newGame(grid);
    s = goToSlot(s, grid, 4).state; // 9 Across
    s = typeAll(s, 'LET');
    expect(s.dir).toBe('down');
    expect(s.cursor).toBe(0); // 1 Down
  });

  it('with Jump to Next Clue off stays at the end of a full word', () => {
    let s = newGame(grid);
    s = typeAll(s, 'CAP', OFF);
    expect(s.cursor).toBe(2);
  });

  it('ignores anything but A to Z', () => {
    const s = newGame(grid);
    expect(typeLetter(s, grid, ON, '1').events.changed).toBe(false);
    expect(typeLetter(s, grid, ON, 'c').state.letters[0]).toBe('C');
  });
});

describe('delete', () => {
  it('clears the square, or steps back one and clears that', () => {
    let s = newGame(grid);
    s = typeAll(s, 'CA'); // cursor at 2
    s = deleteLetter(s, grid).state; // 2 is empty: back to 1, clear A
    expect(s.cursor).toBe(1);
    expect(s.letters[1]).toBe('');
    s = typeAll(s, 'A'); // cursor 2
    s = tapCell(s, grid, 1).state;
    s = deleteLetter(s, grid).state; // 1 has A: clear it, stay
    expect(s.cursor).toBe(1);
    expect(s.letters[1]).toBe('');
  });

  it('does nothing at the start of a word with nothing to clear', () => {
    const s = newGame(grid);
    expect(deleteLetter(s, grid).events.changed).toBe(false);
  });
});

describe('selection', () => {
  it('switches direction when the selected square is tapped again', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 0).state;
    expect(s.dir).toBe('down');
    s = toggleDirection(s, grid).state;
    expect(s.dir).toBe('across');
  });

  it('ignores black squares', () => {
    const s = newGame(grid);
    expect(tapCell(s, grid, 3).events.changed).toBe(false);
  });

  it('keeps the direction when the new square has a word in it', () => {
    let s = newGame(grid);
    s = toggleDirection(s, grid).state; // down
    s = tapCell(s, grid, 12).state;
    expect(s.dir).toBe('down');
  });

  it('steps to the next and previous clue, wrapping round', () => {
    let s = newGame(grid);
    s = stepClue(s, grid, -1).state; // from 1 Across back to 7 Down
    expect(s.dir).toBe('down');
    expect(s.cursor).toBe(14);
    s = stepClue(s, grid, 1).state;
    expect(s.dir).toBe('across');
    expect(s.cursor).toBe(0);
  });

  it('lands on the first empty square of a clue, or its first square if full', () => {
    let s = newGame(grid);
    s = typeAll(s, 'C'); // 0 filled
    s = goToSlot(s, grid, 0).state;
    expect(s.cursor).toBe(1);
    s = typeAll(s, 'AP');
    s = goToSlot(s, grid, 0).state;
    expect(s.cursor).toBe(0);
  });
});

describe('full grid', () => {
  it('says "almost" once per fill when the grid is full but wrong', () => {
    let s = newGame(grid);
    let almost = 0;
    const answer = grid.solution.map((l, i) => (i === 24 ? 'Z' : l));
    for (let k = 0; k < 40 && s.letters.some((l, i) => !grid.black[i] && l === ''); k++) {
      const r = typeLetter(s, grid, ON, answer[s.cursor]);
      s = r.state;
      if (r.events.almost) almost++;
    }
    expect(almost).toBe(1);
    // Typing the same wrong letter again is not a new fill.
    s = tapCell(s, grid, 24).state;
    const same = typeLetter(s, grid, ON, 'Z');
    expect(same.events.almost).toBeUndefined();
    // Changing a letter is.
    const changed = typeLetter(same.state, grid, ON, 'Y');
    expect(changed.events.almost).toBe(true);
    const fixed = typeLetter(tapCell(changed.state, grid, 24).state, grid, ON, 'T');
    expect(fixed.events.solved).toBe(true);
  });
});

describe('help', () => {
  it('Check Word marks wrong letters in the word only, one assist', () => {
    let s = newGame(grid);
    s = typeAll(s, 'CXP'); // 1 wrong
    s = goToSlot(s, grid, 1).state; // 4 Across
    s = typeAll(s, 'QXIS');
    s = goToSlot(s, grid, 0).state;
    const r = checkWord(s, grid);
    expect(r.state.wrong).toEqual([1]);
    expect(r.events.wrongMarked).toBe(1);
    expect(totalAssists(r.state.assists)).toBe(1);
    // A changed letter loses its mark.
    const t = typeLetter(tapCell(r.state, grid, 1).state, grid, ON, 'A').state;
    expect(t.wrong).toEqual([]);
  });

  it('Check Puzzle marks every wrong letter, one assist', () => {
    let s = newGame(grid);
    s = typeAll(s, 'CXP');
    s = goToSlot(s, grid, 1).state;
    s = typeAll(s, 'QXIS');
    const r = checkPuzzle(s, grid);
    expect(r.state.wrong.sort((a, b) => a - b)).toEqual([1, 5]);
    expect(r.state.assists.checkPuzzle).toBe(1);
  });

  it('Reveal Letter fills and locks one square, one assist; typing skips it', () => {
    let s = newGame(grid);
    s = tapCell(s, grid, 1).state;
    s = revealLetter(s, grid).state;
    expect(s.letters[1]).toBe('A');
    expect(s.revealed[1]).toBe(true);
    expect(s.assists.revealLetter).toBe(1);
    // Revealing it again does nothing.
    expect(revealLetter(s, grid).events.changed).toBe(false);
    s = tapCell(s, grid, 0).state; // a new square keeps the direction: Across
    s = typeAll(s, 'C', OFF); // across: 0 -> skips locked 1 -> 2
    expect(s.cursor).toBe(2);
    // Delete from 2 (empty) steps back over the locked square to 0.
    s = deleteLetter(s, grid).state;
    expect(s.cursor).toBe(0);
    expect(s.letters[1]).toBe('A');
  });

  it('Reveal Word is one assist per letter it fills in', () => {
    let s = newGame(grid);
    s = typeAll(s, 'C'); // 1 of 3 already right
    s = goToSlot(s, grid, 0).state;
    expect(revealWordCost(s, grid)).toBe(2);
    const r = revealWord(s, grid);
    expect(r.state.assists.revealWord).toBe(2);
    expect(r.state.revealed.slice(0, 3)).toEqual([false, true, true]);
    expect(revealWord(r.state, grid).events.changed).toBe(false);
  });

  it('Reveal Puzzle fills everything and marks only what was not right', () => {
    let s = newGame(grid);
    s = typeAll(s, 'CAP');
    const done = revealPuzzle(s, grid);
    expect(done.letters).toEqual(grid.solution);
    expect(done.revealed.slice(0, 3)).toEqual([false, false, false]);
    expect(done.revealed[5]).toBe(true);
    expect(correctWordCount(grid, s)).toBe(1);
  });
});

describe('scoring and helpers', () => {
  it('adds 15 seconds per assist', () => {
    expect(finalSeconds(102, 2)).toBe(132);
    expect(finalSeconds(10, 0)).toBe(10);
    expect(finalSeconds(99990, 5)).toBe(99999);
  });

  it('describes a square for VoiceOver', () => {
    const s = newGame(grid);
    expect(cellDescription(grid, s, 6)).toBe('4 Across, letter 2 of 4, blank');
    expect(cellDescription(grid, s, 6, 'down')).toBe('2 Down, letter 2 of 4, blank');
  });

  it('accepts only a saved state that fits the grid', () => {
    expect(isUsableState(newGame(grid), grid)).toBe(true);
    expect(isUsableState({ letters: [] }, grid)).toBe(false);
    expect(isUsableState(newGame(buildGrid(['###PEP#', '##MARES', '#PINATA', 'SON#SEW', 'CINDERS', 'ASIA###', 'REED###'])), grid)).toBe(false);
  });
});
