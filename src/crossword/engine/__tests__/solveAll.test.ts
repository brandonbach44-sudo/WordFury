// Every puzzle in the bank, solved by typing (the "type in the full solution
// and confirm it is accepted" check). Two ways: following the cursor from
// 1-Across with the default settings, and clue by clue with both cursor
// settings off.
import { PUZZLES, puzzleById } from '../puzzles';
import { GameState, isSolved, newGame, goToSlot, typeLetter } from '../game';

describe('every puzzle accepts its solution', () => {
  it('following the cursor from the first square (default settings)', () => {
    for (const data of PUZZLES) {
      const { grid } = puzzleById(data.id);
      let s: GameState = newGame(grid);
      const open = grid.black.filter((b) => !b).length;
      let solved = false;
      let keys = 0;
      while (!solved && keys < open) {
        const r = typeLetter(s, grid, { skipFilled: true, jumpToNextClue: true }, grid.solution[s.cursor]);
        s = r.state;
        solved = r.events.solved;
        keys++;
      }
      // One key per square: the cursor reached every square exactly once.
      expect([data.id, solved, keys]).toEqual([data.id, true, open]);
      expect(isSolved(grid, s)).toBe(true);
    }
  });

  it('clue by clue, with Skip Filled and Jump to Next Clue off', () => {
    const settings = { skipFilled: false, jumpToNextClue: false };
    for (const data of PUZZLES) {
      const { grid } = puzzleById(data.id);
      let s: GameState = newGame(grid);
      let solved = false;
      grid.slots.forEach((slot, si) => {
        s = goToSlot(s, grid, si).state;
        // goToSlot lands on the first empty square; type the rest of the word from there.
        const start = slot.cells.indexOf(s.cursor);
        for (let k = start; k < slot.cells.length; k++) {
          expect(s.cursor).toBe(slot.cells[k]);
          const r = typeLetter(s, grid, settings, slot.answer[k]);
          s = r.state;
          if (r.events.solved) solved = true;
          if (s.letters.every((l, i) => grid.black[i] || l !== '')) break;
        }
      });
      expect([data.id, solved]).toEqual([data.id, true]);
    }
  });
});
