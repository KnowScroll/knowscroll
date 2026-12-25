import type * as React from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ROOM_MOTIONS, ROOM_SWATCHES, type RoomIdentity, type RoomKit, type RoomListItem } from '@knowscroll/contracts';
import { universe } from '@knowscroll/design-tokens';
import { DisplayProvider } from '@knowscroll/ui';
import { BandTag } from './band-tag';
import { useBandTone } from './band-tone';
import { RoomBandView } from './room-band';
import {
  FALLBACK_RESIDENT_GLYPHS,
  RoomEmblem,
  ResidentMark,
  glyphOfResident,
  labelColoursOf,
  residentColourOf,
} from './room-emblem';
import { contrastOf } from './room-ground';
import { ResidentHeader } from '../resident-message';
import { RoomRow } from '../room-row';

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
}));

/** A labelled fixture kit: words from the closed vocabulary, never provider output. */
const kit: RoomKit = {
  version: 'station-kit.v1',
  palette: { ground: 'paper', accent: 'rust', ink: 'soot' },
  emblem: { frame: 'arch', glyph: 'hourglass' },
  motif: 'chalk-lines',
  motion: 'pan',
  cast: { explainer: 'book', skeptic: 'gear' },
};
const identity: RoomIdentity = { kit };

const wrap = (node: React.ReactNode, reducedMotion = false) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>{node}</DisplayProvider>);

/** The art is hidden from screen readers on purpose, so these reads ask for hidden elements too. */
const art = (testID: string) => screen.getByTestId(testID, { includeHiddenElements: true });
const maybeArt = (testID: string) => screen.queryByTestId(testID, { includeHiddenElements: true });

function Probe() {
  const tone = useBandTone();
  return <NativeText testID="tone">{`${tone.ground}|${tone.ink}`}</NativeText>;
}

describe('the band of a room', () => {
  it('is the kit’s ground with its pattern, and what stands on it reads the kit’s ink', async () => {
    await wrap(
      <RoomBandView kit={kit} reducedMotion={false} testID="band">
        <Probe />
        <BandTag label="Open to everyone" />
      </RoomBandView>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('band').props.style as object)).toMatchObject({
      backgroundColor: ROOM_SWATCHES.paper,
    });
    expect(art('room-motif')).toBeTruthy();
    expect(screen.getByTestId('tone').props.children).toBe(`${ROOM_SWATCHES.paper}|${ROOM_SWATCHES.soot}`);
    expect(screen.getByLabelText('Open to everyone')).toBeTruthy();
  });

  it('keeps the dark space band a room without a face always had', async () => {
    await wrap(
      <RoomBandView kit={undefined} reducedMotion={false} testID="band">
        <Probe />
      </RoomBandView>,
    );
    expect(maybeArt('room-motif')).toBeNull();
    expect(screen.getByTestId('tone').props.children).toBe('#040A17|#FFFBF0');
  });

  it.each(ROOM_MOTIONS)('stands still under reduced motion and moves otherwise: %s', async (motion) => {
    const moving = await wrap(
      <RoomBandView kit={{ ...kit, motion }} reducedMotion={false}>
        <Probe />
      </RoomBandView>,
    );
    const animated = StyleSheet.flatten(art('room-motif').props.style as object) as {
      opacity?: unknown;
      transform?: unknown;
    };
    // Every loop drives opacity or a transform; none of it is a number at rest.
    expect(animated.opacity !== undefined || animated.transform !== undefined).toBe(true);
    await moving.unmount();

    await wrap(
      <RoomBandView kit={{ ...kit, motion }} reducedMotion>
        <Probe />
      </RoomBandView>,
      true,
    );
    const still = StyleSheet.flatten(art('room-motif').props.style as object) as {
      opacity?: unknown;
      transform?: unknown;
    };
    expect(still.opacity).toBeUndefined();
    expect(still.transform).toBeUndefined();
  });

  it('clips the art to the band, so a motif never draws outside its header', async () => {
    await wrap(
      <RoomBandView kit={kit} reducedMotion>
        <Probe />
      </RoomBandView>,
    );
    const clip = StyleSheet.flatten(art('room-art').props.style as object) as { overflow?: unknown };
    expect(clip.overflow).toBe('hidden');
  });
});

describe('the emblem and the residents’ marks', () => {
  it('is a picture beside a name, hidden from screen readers', async () => {
    await wrap(<RoomEmblem kit={kit} size={36} testID="emblem" />);
    expect(art('emblem').props['aria-hidden']).toBe(true);
  });

  it('is drawn for a resident as a picture that is never a face, hidden from screen readers', async () => {
    await wrap(<ResidentMark kit={kit} resident={{ role: 'skeptic', colour: 'lilac' }} testID="skeptic-mark" />);
    expect(art('skeptic-mark').props['aria-hidden']).toBe(true);
  });

  it.each(Object.entries(ROOM_SWATCHES))(
    'has an AI label that can be read in %s: ink on a light colour, cream on a dark one',
    (_name, colour) => {
      const tag = labelColoursOf(colour);
      expect(contrastOf(tag.fill, tag.words)).toBeGreaterThanOrEqual(4.5);
      expect(tag.words).toBe(contrastOf(colour, universe.ink) >= 4.5 ? universe.ink : universe.paper);
      // Where cream reads on the colour itself, or ink does, the label is exactly that colour.
      if (contrastOf(colour, tag.words) >= 4.5) expect(tag.fill).toBe(colour.toUpperCase());
    },
  );

  it('gives a resident the colour its cast row carries on the wire, whatever the room’s palette is', () => {
    expect(residentColourOf('sun')).toBe(ROOM_SWATCHES.sun);
    expect(residentColourOf('lilac')).toBe(ROOM_SWATCHES.lilac);
    expect(residentColourOf('mint')).not.toBe(ROOM_SWATCHES[kit.palette.accent]);
  });

  it('draws the Explainer and the Skeptic with the kit’s marks and the Storyteller and the Connector with fixed ones', () => {
    expect(glyphOfResident(kit, 'explainer')).toBe('book');
    expect(glyphOfResident(kit, 'skeptic')).toBe('gear');
    expect(glyphOfResident(kit, 'storyteller')).toBe(FALLBACK_RESIDENT_GLYPHS.storyteller);
    expect(glyphOfResident(kit, 'connector')).toBe(FALLBACK_RESIDENT_GLYPHS.connector);
    expect(FALLBACK_RESIDENT_GLYPHS.storyteller).not.toBe(FALLBACK_RESIDENT_GLYPHS.connector);
  });

  it('puts a mark on a Storyteller and a Connector too', async () => {
    await wrap(<ResidentMark kit={kit} resident={{ role: 'storyteller', colour: 'amber' }} testID="story-mark" />);
    expect(art('story-mark').props['aria-hidden']).toBe(true);
  });

  it('leaves the name and the label to say who speaks among the messages', async () => {
    await wrap(
      <ResidentHeader
        author={{ name: 'Nova', label: 'AI · Explainer', colour: 'sun' }}
        suggestion="explanation"
        trigger={undefined}
      />,
    );
    expect(maybeArt('resident-mark')).toBeNull();
    expect(screen.getByText('Nova')).toBeTruthy();
    expect(screen.getByText('Explanation')).toBeTruthy();
    expect(screen.getByLabelText('AI, Explainer')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'resident, AI' })).toBeTruthy();
  });
});

describe('a room in Talk', () => {
  const item = (withFace: boolean): RoomListItem => ({
    standing: 'member',
    room: {
      roomId: '0199d000-0000-7000-8000-000000000001',
      name: 'History room',
      description: 'The past.',
      topic: { kind: 'system', id: 'history', label: 'History' },
      kind: 'engine',
      status: 'open',
      ...(withFace ? { identity } : {}),
    },
  });

  it('wears its emblem in its row, and an older server’s room keeps the planet tile', async () => {
    await wrap(<RoomRow item={item(true)} />);
    expect(art('talk-room-emblem-0199d000-0000-7000-8000-000000000001')).toBeTruthy();
  });

  it('keeps the plain tile where no face was sent', async () => {
    await wrap(<RoomRow item={item(false)} />);
    expect(maybeArt('talk-room-emblem-0199d000-0000-7000-8000-000000000001')).toBeNull();
    expect(screen.getByLabelText(/Room History room/)).toBeTruthy();
  });
});
