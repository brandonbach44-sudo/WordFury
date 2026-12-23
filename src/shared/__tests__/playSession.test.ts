import { acceptsPlayInput, createFinishLatch, showPausePanel, shouldLoadNewDay } from '../playSession';

describe('finishing a game once', () => {
  it('lets only the first claim through', () => {
    const latch = createFinishLatch();
    expect(latch.done).toBe(false);
    expect(latch.claim()).toBe(true);
    // A second solve event, or a reveal racing a solve, is refused.
    expect(latch.claim()).toBe(false);
    expect(latch.done).toBe(true);
  });

  it('starts closed for a game that was already finished', () => {
    expect(createFinishLatch(true).claim()).toBe(false);
  });
});

describe('the Paused panel', () => {
  it('shows only while a game is being played', () => {
    expect(showPausePanel(true, false)).toBe(true);
    expect(showPausePanel(false, false)).toBe(false);
    // Reveal from the menu left paused on: the finished board stays visible.
    expect(showPausePanel(true, true)).toBe(false);
  });
});

describe('input after the game ends', () => {
  it('is refused as soon as the game ends, before the state catches up', () => {
    expect(acceptsPlayInput({ paused: false, finishedState: false, finishedNow: false })).toBe(true);
    // The tap in the same frame as the solve: state not updated yet, latch set.
    expect(acceptsPlayInput({ paused: false, finishedState: false, finishedNow: true })).toBe(false);
    expect(acceptsPlayInput({ paused: false, finishedState: true, finishedNow: true })).toBe(false);
    expect(acceptsPlayInput({ paused: true, finishedState: false, finishedNow: false })).toBe(false);
  });
});

describe('coming back after midnight', () => {
  it('keeps a finished daily on its results, even one finished in this session', () => {
    expect(shouldLoadNewDay('2027-02-01', '2027-02-02', true)).toBe(false);
  });

  it('moves a game still in progress to the new day', () => {
    expect(shouldLoadNewDay('2027-02-01', '2027-02-02', false)).toBe(true);
  });

  it('does nothing on the same day', () => {
    expect(shouldLoadNewDay('2027-02-02', '2027-02-02', false)).toBe(false);
  });
});
