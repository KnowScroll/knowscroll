/** Your landmarks and a system's finds: the card over the map, the sheets it opens and the side panel's list. */
import type { ReactNode } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import { CollectionSection, CollectionSheet, LandmarkCard } from '../collection/collection-parts';
import type { CollectionView } from '../collection/collection-view';
import { SystemFindsSheet } from '../system-finds-sheet';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';

/**
 * Below this height a screen cannot hold the full landmark card under the map's sun and above its chips (Safari on a
 * 390 x 664 phone, Android Chrome at 360 x 640), so the card is one line there.
 */
const FULL_CARD_MIN_HEIGHT = 760;

export function sheetsOf({
  session,
  state,
  index,
  visitor,
  scope,
  collection,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  /** Given on a friend's universe, which has no landmarks and no finds. */
  readonly visitor: object | undefined;
  readonly scope: AccountScope | undefined;
  readonly collection: CollectionView;
}) {
  const findsTarget = state.overlay === 'finds' && state.findsFor ? index.byId.get(state.findsFor) : undefined;
  const findsSystem = !visitor && findsTarget?.kind === 'system' ? findsTarget : undefined;
  const findsSheet =
    findsSystem && scope ? (
      <SystemFindsSheet
        scope={scope}
        systemId={findsSystem.objectId}
        systemName={findsSystem.label}
        onClose={() => session.showOverlay(null)}
      />
    ) : null;
  const sheet =
    !visitor && state.overlay === 'collection' ? (
      <CollectionSheet
        view={collection}
        onClose={() => session.showOverlay(null)}
        onPlanet={(planetId) => void session.focus(planetId)}
      />
    ) : (
      findsSheet
    );
  const collectionPanel = visitor ? null : (
    <CollectionSection view={collection} onPlanet={(planetId) => void session.focus(planetId)} />
  );
  return { findsSheet, sheet, collectionPanel };
}

/** Where the landmark card stands for a view: over the chips, or, on a globe, under Back. */
export function landmarksOf({
  session,
  collection,
  seenLandmark,
  visitor,
  wide,
  card,
  sheet,
  searching,
  atOuter,
  simple,
  windowHeight,
  focusInSurface,
}: {
  readonly session: UniverseMapSession;
  readonly collection: CollectionView;
  readonly seenLandmark: UniverseViewState['seenLandmark'];
  readonly visitor: object | undefined;
  readonly wide: boolean;
  readonly card: ReactNode;
  readonly sheet: ReactNode;
  readonly searching: boolean;
  readonly atOuter: boolean;
  readonly simple: boolean;
  readonly windowHeight: number;
  /** Gives the keyboard to the pill that replaces the card. */
  readonly focusInSurface: (testId: string) => void;
}) {
  // The landmark card (D-089, D-319). On the desktop the panel lists the collection, so the map carries none, and a card or
  // the list in front of it takes its place. It is one line wherever a long card would reach the picture: on a globe (under
  // Back, above the globe, clear of its name and hint, which fill the lower half) and on a short screen, where a full card
  // would reach the sun.
  const openCollection = () => session.showOverlay('collection');
  const landmarkAllowed = !visitor && !wide && !card && !sheet && !searching && !atOuter;
  const onGlobe = (shown: UniverseView) => shown.kind === 'planet' && !shown.landed && !simple;
  // See it and the close button both put the large card away for this landmark (#694). See it then shows the landmark
  // where it stands: its planet's globe, which paints the pennant. A landmark that waits has no place, so the list says so.
  const [newest] = collection.rows;
  const seen = newest !== undefined && seenLandmark === newest.id;
  // The button pressed is gone once the card folds, so keyboard and screen-reader focus moves to the pill that replaced it.
  const focusLandmarkPill = () => focusInSurface('universe-landmark-chip');
  const dismissLandmark = () => {
    if (newest) session.seeLandmark(newest.id);
    focusLandmarkPill();
  };
  const seeLandmark = () => {
    if (newest) session.seeLandmark(newest.id);
    if (newest?.planet && session.focus(newest.planet.id)) return focusLandmarkPill();
    openCollection();
  };
  const landmarkCardOf = (folded: boolean): ReactNode => (
    <LandmarkCard
      view={collection}
      folded={folded}
      seen={seen}
      onList={openCollection}
      onSee={seeLandmark}
      onDismiss={dismissLandmark}
    />
  );
  const landmarkOf = (shown: UniverseView): ReactNode =>
    landmarkAllowed && !onGlobe(shown)
      ? landmarkCardOf(shown.kind === 'planet' || windowHeight < FULL_CARD_MIN_HEIGHT)
      : null;
  const globeLandmarkOf = (shown: UniverseView): ReactNode =>
    landmarkAllowed && onGlobe(shown) ? landmarkCardOf(true) : null;
  return { landmarkOf, globeLandmarkOf };
}
