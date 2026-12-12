import type { RoomKit, RoomKitDraft } from '@knowscroll/contracts';

/** One look a person may give a private room: a word for it, and the kit it stands for. */
export interface PrivateRoomLook {
  readonly name: string;
  readonly kit: RoomKitDraft;
}

/**
 * The looks the "New private room" sheet and "Name and look" offer (V6_P09): five worlds, each a whole kit chosen from the closed
 * vocabulary. A person picks a name for a world, never a colour code, so every look passes the server's contrast rule (a test holds
 * them to it). The two residents' skins are part of a kit but a private room has no residents, so they are the same in every look.
 */
export const PRIVATE_ROOM_LOOKS: readonly PrivateRoomLook[] = [
  {
    name: 'Lilac planet',
    kit: {
      palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'ringed-planet' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
  },
  {
    name: 'Gold sun',
    kit: {
      palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'star' },
      motif: 'rays',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
  },
  {
    name: 'Blue world',
    kit: {
      palette: { ground: 'navy', accent: 'sea', ink: 'mist' },
      emblem: { frame: 'circle', glyph: 'globe' },
      motif: 'waves',
      motion: 'ripple',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
  },
  {
    name: 'Red giant',
    kit: {
      palette: { ground: 'ember', accent: 'coral', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'flame' },
      motif: 'rings',
      motion: 'blink',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
  },
  {
    name: 'White dwarf',
    kit: {
      palette: { ground: 'mist', accent: 'cobalt', ink: 'soot' },
      emblem: { frame: 'circle', glyph: 'atom' },
      motif: 'grid',
      motion: 'draw',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
  },
];

/**
 * The look a room's kit is, by its palette and emblem (the parts a person sees), or `undefined` for a kit that is none of them, such
 * as a room made before looks were chosen by name. A look that is none of the five is simply not marked in the picker.
 */
export function lookOfKit(kit: Pick<RoomKit, 'palette' | 'emblem'>): PrivateRoomLook | undefined {
  return PRIVATE_ROOM_LOOKS.find(
    (look) =>
      look.kit.palette.ground === kit.palette.ground &&
      look.kit.palette.accent === kit.palette.accent &&
      look.kit.palette.ink === kit.palette.ink &&
      look.kit.emblem.frame === kit.emblem.frame &&
      look.kit.emblem.glyph === kit.emblem.glyph,
  );
}
