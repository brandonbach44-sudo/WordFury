// src/shared/leaveToMenu.ts
//
// Main Menu from a results screen, for the games whose results sit on their
// own play route (Anagrams, Hex Hive, Word Ladder, Word Search, Map Fury).
//
// The results are a native Modal presented by the play screen, and iOS will
// not pop a screen until the modal it presents has gone. With a plain
// router.back() the modal slid down first, showing the finished game (or an
// empty screen) for about a second, and only then did the stack pop.
//
// ResultsScreen now closes itself without animation before it calls
// onMainMenu. This hook does the other half: it turns off this screen's pop
// animation, then pops back to the game's menu one frame later, once the
// option has reached the native screen. Results to menu is a single cut.
import { router, useNavigation, type Href } from 'expo-router';
import { useCallback } from 'react';

export function useLeaveToMenu(menu: Href): () => void {
  const navigation = useNavigation();
  return useCallback(() => {
    navigation.setOptions({ animation: 'none' });
    requestAnimationFrame(() => {
      if (router.canDismiss()) router.dismissTo(menu);
      else router.replace(menu);
    });
  }, [navigation, menu]);
}
