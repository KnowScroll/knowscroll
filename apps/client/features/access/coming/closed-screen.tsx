import { useQuery } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shouldRetryQuery } from '@knowscroll/client-core';
import type { FeatureName, FeatureSight } from '@knowscroll/contracts';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { StateBlock } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../../providers/account-scope';
import { useAsking } from '../../../providers/use-asking';
import { useRecordingOnIn } from '../../../providers/use-recording-paused';
import { NotFoundScreen } from '../../not-found/not-found-screen';
import { SpaceFrame } from '../../shell/space-frame';
import { useLeadsTo } from '../shown';
import { UnansweredScreen } from '../unanswered-screen';
import { ComingPage } from './coming-page';
import { BACK_TO, COMING_WORDS, type ComingWords } from './coming-words';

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

type ScrollOfReel =
  | { readonly status: 'asking' }
  /** The server can't be reached. It is asked again by itself too. */
  | { readonly status: 'unanswered'; readonly askAgain: () => void }
  /** `null`: the Reel has no Scroll, or it can't be asked for. */
  | { readonly status: 'answered'; readonly scroll: string | null };

function useScrollOfReel(reelId: string | undefined): ScrollOfReel {
  const { state, manager } = useAccountScopeIfPresent();
  const scope = state.status === 'signed_in' ? state.scope : undefined;
  const { data, failureCount, errorUpdateCount, isPaused, refetch } = useQuery({
    queryKey: scope?.queryKey('scroll-of-reel', reelId ?? '') ?? ['signed-out'],
    enabled: scope !== undefined && reelId !== undefined,
    queryFn: async ({ signal }) => {
      if (scope === undefined || reelId === undefined) throw new Error('nothing to ask');
      try {
        const { scroll } = await scope.api.experience.scrollOfReel({ assetId: reelId }, { signal });
        return scroll?.assetId ?? null;
      } catch (error) {
        if (shouldRetryQuery(0, error)) throw error;
        return null;
      }
    },
    // `useAsking` does both, on a phone as on the web.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const unanswered = scope !== undefined && data === undefined && (isPaused || failureCount + errorUpdateCount > 0);
  useAsking(() => {
    if (unanswered) void refetch({ cancelRefetch: false });
  }, unanswered);
  if (data !== undefined) return { status: 'answered', scroll: data };
  if (reelId === undefined) return { status: 'answered', scroll: null };
  if (state.status === 'unavailable') return { status: 'unanswered', askAgain: () => void manager?.refresh() };
  return unanswered ? { status: 'unanswered', askAgain: () => void refetch() } : { status: 'asking' };
}

/** What stands at the address of a screen that the person does not have. */
export default function ClosedScreen(props: ClosedScreenProps) {
  const { feature, named } = props;
  return feature === 'reels' ? <ClosedReel {...props} reelId={named} /> : <Closed {...props} />;
}

/** A Reel link leads to the Scroll of that Reel. */
function ClosedReel({ reelId, ...props }: ClosedScreenProps & { readonly reelId: string | undefined }) {
  const asked = useScrollOfReel(reelId);
  const scroll = asked.status === 'answered' ? asked.scroll : undefined;
  if (props.sight === 'hidden') {
    if (asked.status === 'asking') return <View style={styles.ground} />;
    if (asked.status === 'unanswered') return <UnansweredScreen onRetry={asked.askAgain} />;
    if (typeof scroll === 'string') return <Redirect href={`/scroll/${scroll}`} />;
  }
  return <Closed {...props} scroll={asked.status === 'unanswered' ? null : scroll} />;
}

/** The way back from a page, to something the person has: Explore when the page's own way is closed too. */
function useWayBack(to: ComingWords['to']) {
  const open = useLeadsTo()(to) ? to : 'explore';
  return { label: BACK_TO[open], href: `/${open}` } as const;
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
  const { scene, title, line: words, whileRecording, go, to, tab } = COMING_WORDS[feature];
  const back = useWayBack(to);
  const { state } = useAccountScopeIfPresent();
  const recording = useRecordingOnIn(state.status === 'signed_in' ? state.scope : undefined);
  if (sight === 'hidden') return wasOpen ? <Redirect href="/explore" /> : <NotFoundScreen />;
  const line = whileRecording === true && !recording ? undefined : words;
  const open = sight === 'on';
  if (scene === undefined) return <QuietPage feature={feature} open={open} onIn={onIn} onGone={onGone} />;
  // Only a Reel leads on, to its Scroll. Without one there is nothing to read instead, so nothing says so.
  const ways =
    go === undefined
      ? { line, go: back }
      : scroll === undefined
        ? {}
        : scroll === null
          ? { go: back }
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
  const { title, line, to } = COMING_WORDS[feature];
  const back = useWayBack(to);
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
        actions={[{ ...back, variant: 'primary', role: 'link', onPress: () => router.navigate(back.href) }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { ...StyleSheet.absoluteFill, backgroundColor: content.paper },
  quiet: { paddingHorizontal: layout.gutter, alignItems: 'center' },
});
