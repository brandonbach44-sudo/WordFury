// Sudoku achievements: intentionally empty (SUDOKU_PLAN.md 10.3).
//
// The list is written after the build has been tested, from real times and
// habits (Brandon, December 15, 2026). The data the first ideas need is
// already saved: whether auto candidates was used (history and level stats)
// and whether the hidden word was spotted early (history and lifetime
// stats). Same shape as the other games, so the list drops in here; keep the
// map game rule that a typical first game unlocks exactly one achievement.

export type AchievementCategory = 'streak' | 'skill' | 'milestone' | 'mastery';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
}

export const SUDOKU_ACHIEVEMENTS: Achievement[] = [];
