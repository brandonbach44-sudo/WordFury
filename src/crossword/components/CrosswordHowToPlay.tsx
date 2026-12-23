// How to Play for the crossword (CROSSWORD_PLAN.md 9.2): the intro cards and
// the short rules list, shared by the menu and the play screen's (?) button.

import React from 'react';
import { Text, View } from 'react-native';
import GameIntro from '../../shared/GameIntro';
import { useTheme } from '../../shared/ThemeContext';
import { crosswordAccent } from '../../shared/gameColors';
import { withOpacity } from '../../shared/ResultsScreen';

export const CROSSWORD_RULES = [
  'Tap a square and read its clue.',
  'Type your answer. Tap the square again to switch between Across and Down.',
  'Every letter belongs to two words, so one answer helps the next.',
  'Stuck? Check or reveal from the menu. Each one adds 15 seconds.',
];

export function CrosswordHowToPlay({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { background, colorBlindMode } = useTheme();
  const { accent, onAccent } = crosswordAccent(background.isDark, colorBlindMode);
  return (
    <GameIntro
      visible={visible}
      onClose={onClose}
      accentColor={accent}
      onAccentColor={onAccent}
      cards={[
        {
          heading: 'Tap a square, read the clue',
          body: 'The clue for the highlighted word shows under the grid. Tap the same square again, or the clue, to switch between Across and Down.',
        },
        {
          heading: 'One answer helps the next',
          body: 'Every letter belongs to an Across word and a Down word. Fill in 1 Across and you have the first letters of 1, 2 and 3 Down.',
          visual: <MiniCorner accent={accent} text={background.textColor} line={background.secondaryText} />,
        },
        {
          heading: 'A new crossword every day',
          body: 'A quick 5x5 Monday to Saturday, and a bigger themed 7x7 on Sunday. Stuck? Check or reveal from the menu; each one adds 15 seconds to your time.',
        },
      ]}
    />
  );
}

/** A 3x3 corner with 1 Across filled in and the Down words it starts. */
function MiniCorner({ accent, text, line }: { accent: string; text: string; line: string }) {
  const rows = ['CAT', '   ', '   '];
  const nums: Record<number, string> = { 0: '1', 1: '2', 2: '3', 3: '4', 6: '5' };
  return (
    <View style={{ borderWidth: 2, borderColor: text }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.split('').map((ch, c) => {
            const i = r * 3 + c;
            return (
              <View
                key={c}
                style={{
                  width: 40,
                  height: 40,
                  borderWidth: 0.5,
                  borderColor: line,
                  backgroundColor: r === 0 ? withOpacity(accent, 0.25) : c === 0 ? withOpacity(accent, 0.1) : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {nums[i] ? (
                  <Text style={{ position: 'absolute', top: 1, left: 3, fontSize: 10, fontWeight: '600', color: text }}>
                    {nums[i]}
                  </Text>
                ) : null}
                <Text style={{ fontSize: 20, fontWeight: '800', color: text }}>{ch.trim()}</Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
