import { useCallback, type ReactNode } from 'react';
import type { FeatureName } from '@knowscroll/contracts';
import type { AccountScope } from '@knowscroll/client-core';
import { destinations, type Destination, type DestinationEntry } from '@knowscroll/ui';
import { useAccountAccess, type AccountAccess } from '../../providers/account-access';
import { featureOfPart, featureOfTab, type Part } from './feature-parts';

const has = (access: AccountAccess, feature: FeatureName): boolean =>
  access.status === 'known' && access.features[feature] === 'on';

/** Whether a part of the app is there for this person. Until the server has said so, a part that belongs to a feature is not. */
export function useShows(): (part: Part) => boolean {
  const access = useAccountAccess();
  return useCallback(
    (part) => {
      const feature = featureOfPart(part);
      return feature === undefined || has(access, feature);
    },
    [access],
  );
}

/** Whether the server has said that a part is not there for this person: what of it is open now has to go. */
export function useIsGone(part: Part): boolean {
  const { status } = useAccountAccess();
  return !useShows()(part) && status === 'known';
}

/** What a sentence calls the things a person opens here. */
export const useFormatWords = (): string => (useShows()('words:reel') ? 'Reel or Scroll' : 'Scroll');

/** Draws its children only while their part is there. */
export function Shown({ part, children }: { readonly part: Part; readonly children: ReactNode }) {
  return useShows()(part) ? children : null;
}

/** The scope a repeated read runs under, or none, which leaves the read idle: a person without its feature asks nothing. */
export function useReadScope(part: Part, scope: AccountScope | undefined): AccountScope | undefined {
  return useShows()(part) ? scope : undefined;
}

/**
 * The tabs of this person, or `undefined` for the moment before the first answer on a device: the bar comes once, whole, instead
 * of losing a tab. If the answer can't be had, every tab is there and its page says that it can't be reached.
 */
export function useTabs(): readonly DestinationEntry[] | undefined {
  const access = useAccountAccess();
  switch (access.status) {
    case 'unknown':
      return undefined;
    case 'failed':
      return destinations;
    case 'known':
      return destinations.filter(({ id }) => {
        const feature = featureOfTab(id);
        return feature === undefined || access.features[feature] !== 'hidden';
      });
  }
}

/** Whether a tab opens the page that says it is on its way, which is dark whatever the tab's own screens are. */
export function useTabWaits(): (tab: Destination) => boolean {
  const access = useAccountAccess();
  return (tab) => {
    const feature = featureOfTab(tab);
    return feature !== undefined && access.status === 'known' && access.features[feature] === 'coming';
  };
}
