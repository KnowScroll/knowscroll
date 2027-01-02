import { byFeature, type FeatureName, type FeatureSight } from '@knowscroll/contracts';
import type { AccountAccess } from '../../providers/account-access';

/** Somebody who has everything but what is named here. */
export const without = (sights: Partial<Record<FeatureName, FeatureSight>>): AccountAccess => ({
  status: 'known',
  admin: false,
  features: byFeature((feature) => sights[feature] ?? 'on'),
});
