import type { Picture } from '@knowscroll/scroll-model';
import type { DrawEnv, StateList, StyledDrawing } from '../types';
import { drawAmounts } from './amounts';
import { drawChart } from './chart';
import { drawCurve } from './curve';
import { drawCycle } from './cycle';
import { drawExchange } from './exchange';
import { drawFlow } from './flow';
import { drawGrid } from './grid';
import { drawLinks } from './links';
import { drawScatter } from './scatter';
import { drawSlots } from './slots';
import { drawStatement } from './statement';
import { drawTimeline } from './timeline';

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
    case 'links':
      return drawLinks(svg, picture, states, env);
    case 'slots':
      return drawSlots(svg, picture, states, env);
    case 'exchange':
      return drawExchange(svg, picture, states, env);
    case 'amounts':
      return drawAmounts(svg, picture, states, env);
    case 'plan':
      throw new Error('a plan has no styled drawer');
    case 'curve':
      return drawCurve(svg, picture, states, env);
    case 'scatter':
      return drawScatter(svg, picture, states, env);
    case 'timeline':
      return drawTimeline(svg, picture, states, env);
  }
}
