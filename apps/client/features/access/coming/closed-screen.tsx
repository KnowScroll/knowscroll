import { useQuery } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FeatureName, FeatureSight } from '@knowscroll/contracts';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { StateBlock } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../../providers/account-scope';
import { NotFoundScreen } from '../../not-found/not-found-screen';
import { SpaceFrame } from '../../shell/space-frame';
import { ComingPage } from './coming-page';
import { COMING_WORDS, NO_SCROLL_GO } from './coming-words';

export interface ClosedScreenProps {
  readonly feature: FeatureName;
  /** `on`: it was coming, and has just been switched on. */
  readonly sight: FeatureSight;
  /** The person had the screen open before it was taken away: they are led on instead of told that it does not exist. */
  readonly wasOpen: boolean;
  /** Inside the tab navigator, which draws the bar. */
  readonly inTabs: boolean;
  /** What the address names. */
  readonly named: string | undefined;
  readonly onIn: () => void;
  readonly onGone: () => void;
}

/** The Scroll of a Reel: its ID, `null` when there is none (or it can't be asked for), `undefined` while that is not known. */
function useScrollOfReel(reelId: string | undefined): string | null | undefined {
  const { state } = useAccountScopeIfPresent();
  const scope = state.status === 'signed_in' ? state.scope : undefined;
  const { data, isError } = useQuery({
    queryKey: scope?.queryKey('scroll-of-reel', reelId ?? '') ?? ['signed-out'],
    enabled: scope !== undefined && reelId !== undefined,
    queryFn: async ({ signal }) => {
      if (scope === undefined || reelId === undefined) throw new Error('nothing to ask');
      const { scroll } = await scope.api.experience.scrollOfReel({ assetId: reelId }, { signal });
      return scroll?.assetId ?? null;
    },
  });
  return isError ? null : data;
}

/** What stands at the address of a screen that the person does not have. */
export default function ClosedScreen(props: ClosedScreenProps) {
  const { feature, named } = props;
  return feature === 'reels' ? <ClosedReel {...props} reelId={named} /> : <Closed {...props} />;
}

/** A Reel link leads to the Scroll of that Reel. */
function ClosedReel({ reelId, ...props }: ClosedScreenProps & { readonly reelId: string | undefined }) {
  const scroll = useScrollOfReel(reelId);
  if (props.sight === 'hidden') {
    if (scroll === undefined) return <View style={styles.ground} />;
    if (scroll !== null) return <Redirect href={`/scroll/${scroll}`} />;
  }
  return <Closed {...props} scroll={scroll} />;
}

function Closed({
  feature,
  sight,
  wasOpen,
  inTabs,
  onIn,
  onGone,
  scroll,
}: ClosedScreenProps & { readonly scroll?: string | null | undefined }) {
  if (sight === 'hidden') return wasOpen ? <Redirect href="/explore" /> : <NotFoundScreen />;
  const { scene, title, line, go, to, tab } = COMING_WORDS[feature];
  const open = sight === 'on';
  if (scene === undefined) return <QuietPage feature={feature} open={open} onIn={onIn} onGone={onGone} />;
  const home = { label: go, href: `/${to}` } as const;
  const ways =
    feature !== 'reels'
      ? { line, go: home }
      : scroll === undefined
        ? {}
        : scroll === null
          ? { go: { ...home, label: NO_SCROLL_GO } }
          : { line, go: { label: go, href: `/scroll/${scroll}` } as const };
  const page: ReactNode = <ComingPage scene={scene} title={title} {...ways} open={open} onIn={onIn} onGone={onGone} />;
  return inTabs ? page : <SpaceFrame tab={tab}>{page}</SpaceFrame>;
}

/** Threads have no page of their own, only this for an address somebody still has. */
function QuietPage({
  feature,
  open,
  onIn,
  onGone,
}: Pick<ClosedScreenProps, 'feature' | 'onIn' | 'onGone'> & { open: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { title, line, go, to } = COMING_WORDS[feature];
  useEffect(() => {
    if (!open) return;
    onIn();
    onGone();
  }, [open, onIn, onGone]);
  return (
    <View role="main" style={[styles.ground, styles.quiet, { paddingTop: insets.top + spacing[24] }]}>
      <StateBlock
        title={title}
        body={line}
        actions={[
          { label: go, variant: 'primary', role: 'link', href: `/${to}`, onPress: () => router.navigate(`/${to}`) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { ...StyleSheet.absoluteFill, backgroundColor: content.paper },
  quiet: { paddingHorizontal: layout.gutter, alignItems: 'center' },
});
