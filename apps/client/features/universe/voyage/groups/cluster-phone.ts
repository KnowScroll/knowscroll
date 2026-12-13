import { smooth } from '../../space/paint';

/**
 * What a cluster's stop does differently on a phone, so its stars stand out of the scenery round them (owner, 12 December: "in
 * cluster in mobile stars/planets are very less visible due to bg"). Pure and three-free, so the stage can read the same width
 * to lift the names' contrast while the group layer dims the scenery and the driver lights the stars. The mock's cluster is
 * kept: only how much of it shows on a small screen changes, and nothing from a tablet's width up. Every effect eases over the same widths, the halo's switch at half way.
 */

/** A phone is this wide or less (a 440 point stage); the change is gone by a tablet's width. */
const PHONE_UP_TO = 440;
const TABLET_FROM = 700;
/** How far into a tablet's width a stage is: 0 on a phone, 1 on a tablet or wider; smooth between. */
const phoneness = (width: number): number => 1 - smooth(PHONE_UP_TO, TABLET_FROM, width);

/** The cluster's scenery (the smudges round its stars, the rest of the structure, the threads' dots) keeps this share of its light on a phone. */
export const SCENERY_ON_PHONE = 0.5;
/** The share of the cluster scenery's light to show on a stage `width` points wide. */
export const sceneryShare = (width: number): number => 1 - (1 - SCENERY_ON_PHONE) * phoneness(width);

/** A cluster's stars are lit this much more, standing, on a phone (a finger on one lights it from here to full). */
export const STARS_LIT_ON_PHONE = 0.7;
/** The share of standing light a cluster's stars take on a stage `width` points wide. */
export const starsLitShare = (width: number): number => STARS_LIT_ON_PHONE * phoneness(width);

/** The names of a cluster's stars have a wider dark halo on a phone, where the sky behind them is busy. */
export const strongNameHalo = (width: number): boolean => phoneness(width) > 0.5;
