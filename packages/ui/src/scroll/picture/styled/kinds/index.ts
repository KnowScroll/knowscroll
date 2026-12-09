import type { Picture } from '@knowscroll/scroll-model';
import type { DrawEnv, StateList, StyledDrawing } from '../types';
import { drawChart } from './chart';
import { drawCycle } from './cycle';
import { drawFlow } from './flow';
import { drawGrid } from './grid';
import { drawStatement } from './statement';

/**
 * The drawers of the styled picture engine, one per kind. Builds the drawing of a picture into an empty `<svg>`: once, at the plate's own size (360 wide, `height` tall), with
 * every state of `states` ready to be moved between by `update`. Throws when the drawing cannot be made (the host then
 * falls back). `plan` has no drawer here (`canDrawStyled` says so, and the caller keeps today's renderer).
 */
export function drawPicture(svg: SVGSVGElement, picture: Picture, states: StateList, env: DrawEnv): StyledDrawing {
  switch (picture.kind) {
    case 'flow':
      return drawFlow(svg, picture, states, env);
    case 'cycle':
      return drawCycle(svg, picture, states, env);
    case 'grid':
      return drawGrid(svg, picture, states, env);
    case 'chart':
      return drawChart(svg, picture, states, env);
    case 'statement':
      return drawStatement(svg, picture, states, env);
    case 'plan':
      throw new Error('a plan has no styled drawer');
  }
}
