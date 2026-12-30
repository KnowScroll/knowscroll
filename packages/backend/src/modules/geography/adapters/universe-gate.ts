import { READ_OWN_STANDING, type ReadOwnStanding } from '../../access/public.js';
import {
  GEOGRAPHY_MATERIAL_CHANGE,
  MATERIAL_CHANGE_WITH_UNIVERSE,
  MAY_BUILD_MAP,
  type MaterialGeographyChange,
  type MayBuildMap,
} from '../public.js';

/**
 * What the Universe being off means for a map (feature control, D-522): reading starts no run and a finished run starts no other.
 * The reading itself is kept and its topics are marked as before, so `geography.build-waiting-maps` can build the map later.
 */
export function universeGateProviders() {
  return [
    {
      provide: MAY_BUILD_MAP,
      inject: [READ_OWN_STANDING],
      useFactory:
        (readOwnStanding: ReadOwnStanding): MayBuildMap =>
        async (scope) =>
          (await readOwnStanding(scope)).features.universe === 'on',
    },
    {
      provide: MATERIAL_CHANGE_WITH_UNIVERSE,
      inject: [GEOGRAPHY_MATERIAL_CHANGE, MAY_BUILD_MAP],
      useFactory:
        (change: MaterialGeographyChange, mayBuild: MayBuildMap): MaterialGeographyChange =>
        async (cap, input) => {
          if (await mayBuild(cap.personal)) await change(cap, input);
        },
    },
  ];
}
