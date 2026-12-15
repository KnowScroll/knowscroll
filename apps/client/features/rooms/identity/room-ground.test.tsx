import type { ReactNode } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ROOM_SWATCHES } from '@knowscroll/contracts';
import { focusHalo, focusRing, talkThemes } from '@knowscroll/design-tokens';
import { Button, DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { RoomGround, contrastOf, focusHaloFor, useGroundInk, useListGround } from './room-ground';

const wrap = (node: ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the room’s ground', () => {
  function Probe() {
    return (
      <NativeText testID="probe">{`${useListGround('fallback-ground')}|${useGroundInk('fallback-ink')}`}</NativeText>
    );
  }

  it.each([
    ['Dark', 'sky'],
    ['Light', 'daylight'],
  ] as const)(
    'is the conversation ground of %s, and what stands on it reads that ground’s words (#666)',
    async (_appearance, theme) => {
      await wrap(
        <TalkThemeProvider name={theme}>
          <RoomGround testID="ground">
            <Probe />
          </RoomGround>
        </TalkThemeProvider>,
      );
      expect(screen.getByTestId('talk-ground', { includeHiddenElements: true })).toHaveStyle({
        backgroundColor: talkThemes[theme].ground[1],
      });
      // A list over it paints nothing, so the sky shows through it.
      expect(screen.getByTestId('probe').props.children).toBe(`transparent|${talkThemes[theme].text}`);
    },
  );

  it('draws no ground off a room’s page: a plain page keeps its own colours', async () => {
    await wrap(<Probe />);
    expect(screen.getByTestId('probe').props.children).toBe('fallback-ground|fallback-ink');
  });

  it('gives the cobalt focus ring a halo on every ground it cannot be seen on alone, so no ground leaves it under 3:1', () => {
    for (const ground of Object.values(ROOM_SWATCHES)) {
      const halo = focusHaloFor(ground);
      const seen =
        halo === undefined
          ? contrastOf(focusRing.onLight.color, ground)
          : Math.min(contrastOf(focusHalo[halo], ground), contrastOf(focusRing.onLight.color, focusHalo[halo]));
      expect(seen).toBeGreaterThanOrEqual(3);
    }
    expect(focusHaloFor(ROOM_SWATCHES.midnight)).toBe('light');
    expect(focusHaloFor(ROOM_SWATCHES.paper)).toBeUndefined();
  });

  it.each([['sky'], ['daylight']] as const)(
    'draws a control’s ring with no halo on the %s ground, where the ring reads at 3:1 alone',
    async (theme) => {
      for (const ground of talkThemes[theme].ground) {
        expect(contrastOf(focusRing.onLight.color, ground)).toBeGreaterThanOrEqual(3);
        expect(focusHaloFor(ground, talkThemes[theme].focus)).toBeUndefined();
      }
      await wrap(
        <TalkThemeProvider name={theme}>
          <RoomGround>
            <Button label="Post" testID="control" />
          </RoomGround>
        </TalkThemeProvider>,
      );
      await fireEvent(screen.getByTestId('control'), 'focus');
      const ring = StyleSheet.flatten(screen.getByTestId('control').props.style as object) as {
        outlineColor?: string;
        boxShadow?: unknown;
      };
      expect(ring.outlineColor).toBe(focusRing.onLight.color);
      expect(JSON.stringify(ring.boxShadow ?? null)).not.toContain(focusHalo.light);
    },
  );
});
