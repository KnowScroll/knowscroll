import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { three } from './thread-test-people';
import { World } from './world';

const hidden = { includeHiddenElements: true };

describe('a part as its painted world (D-509)', () => {
  // The header's side worlds, a row of the card, the header's and the card's middle world, and the part's own sheet.
  it.each([28, 36, 54, 78, 116])('has its check on the edge of a world of %i px', async (size) => {
    await render(<World episode={three[0]!} size={size} done />);
    const check = StyleSheet.flatten(screen.getByTestId('world-done', hidden).props['style'] as object) as ViewStyle & {
      readonly top: number;
      readonly left: number;
      readonly width: number;
      readonly height: number;
    };
    const across = check.left + check.width / 2 - size / 2;
    const down = check.top + check.height / 2 - size / 2;
    const fromEdge = Math.hypot(across, down) - size / 2;
    expect(across).toBeLessThan(0);
    expect(down).toBeLessThan(0);
    expect(Math.abs(fromEdge)).toBeLessThan(5);
  });
});
