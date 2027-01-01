import { family, space } from '@knowscroll/design-tokens';
import type { ScenePalette } from '@knowscroll/scene-core';

/** Colours of a planet's disc: ocean gradient, the land's tone and the rim. */
export interface BodyColours {
  readonly oceanLight: string;
  readonly oceanMid: string;
  readonly oceanDeep: string;
  readonly glow: string;
  readonly land: string;
  readonly stroke: string;
}

/**
 * The scene's three palettes. The projector picks the palette from the silhouette family, so these
 * are cosmetic families (teal with green land, cobalt with pale strata, amber with dune ridges)
 * and never say anything about how much was read.
 */
export const BODY_COLOURS: Readonly<Record<ScenePalette, BodyColours>> = {
  sage: {
    oceanLight: '#5FE0CF',
    oceanMid: '#22A99E',
    oceanDeep: '#11706B',
    glow: '#5FE0CF',
    land: family.learningMachines.pattern,
    stroke: family.learningMachines.stroke,
  },
  cobalt: {
    oceanLight: '#9CB0FF',
    oceanMid: family.systems.base,
    oceanDeep: '#3A4FC4',
    glow: '#9CB0FF',
    land: family.systems.pattern,
    stroke: '#1F2A7A',
  },
  ochre: {
    oceanLight: '#FFD98A',
    oceanMid: family.past.base,
    oceanDeep: '#B87A12',
    glow: '#FFD98A',
    land: '#C27B1C',
    stroke: family.past.stroke,
  },
};

export const STAR_COLOUR = space.star;
