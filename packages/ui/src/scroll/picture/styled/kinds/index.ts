import type { Picture } from '@knowscroll/scroll-model';
import type { DrawEnv, StateList, StyledDrawing } from '../types';
import { drawChart } from './chart';
import { drawCurve } from './curve';
import { drawCycle } from './cycle';
import { drawFlow } from './flow';
import { drawGrid } from './grid';
import { drawScatter } from './scatter';
import { drawStatement } from './statement';
import { drawTimeline } from './timeline';

/**
 * The drawers of the styled picture engine, one per kind. Builds the drawing of a picture into an empty `<svg>`: once, at the plate's own size (360 wide, `height` tall), with
 * every state of `states` ready to be moved between by `update`. Throws when the drawing cannot be made (the host then
 * falls back). `plan`, and the seven kinds added in #895 until their drawers land, have no drawer here (`canDrawStyled` says so, and the caller keeps today's renderer).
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
    case 'curve':
      return drawCurve(svg, picture, states, env);
    case 'scatter':
      return drawScatter(svg, picture, states, env);
    case 'timeline':
      return drawTimeline(svg, picture, states, env);
    case 'links':
    case 'slots':
    case 'exchange':
    case 'amounts':
      throw new Error(`a ${picture.kind} has no styled drawer yet`);
  }
}
