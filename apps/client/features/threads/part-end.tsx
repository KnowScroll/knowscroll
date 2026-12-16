import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { openPartWords, partEndWords, partTitle } from '@knowscroll/client-core';
import type { ThreadEpisode, ThreadPlace } from '@knowscroll/contracts';
import { borderWidth, radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  Icon,
  linkPress,
  linkSemantics,
  PressScale,
  Text,
  useFocusOnMount,
  useFocusRing,
  type IconName,
} from '@knowscroll/ui';
import { World } from './world';

const WORLD = 42;

export interface PartEndProps {
  readonly assetId: string;
  readonly part: number;
  /** The thread's parts. Nothing until they are read, or when they could not be. */
  readonly episodes: readonly ThreadEpisode[] | undefined;
  readonly places: readonly ThreadPlace[];
  /** The person's own "Hide where I am". */
  readonly hidden: boolean;
  /** Where a part is read. Nothing for a Reel, which plays in the thread. */
  readonly hrefOf: (episode: ThreadEpisode) => string | undefined;
  /** The person says that they finished it. */
  readonly onFinished: () => void;
  readonly onNext: (episode: ThreadEpisode) => void;
  readonly onBack: () => void;
}

/**
 * The end of a Scroll that is a part of a thread (D-509). A Scroll cannot tell that it was read to the end, so the person
 * says so (D-153, D-235). Then it says who else is here and what the thread can see, and offers the next part and the way
 * back. It is the same dark card on a light and on a dark page.
 */
export function PartEnd(end: PartEndProps) {
  const { assetId, part, episodes, places, hidden, hrefOf, onFinished, onNext, onBack } = end;
  const own = places.find(({ you }) => you);
  const [told, setTold] = useState(false);
  const finished = told || (own?.part === part && own.state === 'finished');
  const episode = episodes?.find((each) => each.assetId === assetId) ?? {
    assetId,
    assetRevision: 1,
    kind: 'scroll' as const,
    part,
    title: '',
    state: 'ready' as const,
    visited: true,
  };
  const next = episodes?.find((each) => (each.part ?? 0) > part && each.state !== 'unavailable');
  const others = places.filter((place) => !place.you && place.part === part && place.state === 'on');
  const { title } = episode;
  return (
    <View style={styles.card} testID="part-end">
      <View style={styles.head}>
        <World key={String(finished)} episode={episode} size={WORLD} done={finished} />
        <View style={styles.grows}>
          <Text variant="monoXs" color={QUIET} style={styles.label}>
            {finished ? 'You finished' : `Finished Part ${String(part)}?`}
          </Text>
          <Text variant="title" color={universe.paper}>
            {finished ? (title === '' ? `Part ${String(part)}` : partTitle(episode)) : title}
          </Text>
        </View>
      </View>
      {finished ? (
        <Told fresh={told}>
          <Text variant="notice" color={QUIET}>
            {partEndWords({
              part,
              others: others.map(({ person }) => person.displayName),
              hidden,
              last: episodes !== undefined && next === undefined,
            })}
          </Text>
          {next === undefined ? null : (
            <EndButton
              main
              icon={next.kind === 'reel' ? 'play' : 'book'}
              label={openPartWords(next)}
              href={hrefOf(next)}
              onPress={() => onNext(next)}
            />
          )}
        </Told>
      ) : (
        <EndButton
          main
          icon="check"
          label="I’ve finished this part"
          onPress={() => {
            setTold(true);
            onFinished();
          }}
        />
      )}
      <EndButton label="Back to the thread" onPress={onBack} />
    </View>
  );
}

/** What follows once the part is finished. The button that was pressed is gone, so this has the focus. */
function Told({ fresh, children }: { readonly fresh: boolean; readonly children: ReactNode }) {
  const place = useRef<HostInstance>(null);
  useFocusOnMount(place, fresh);
  return (
    <View ref={place} tabIndex={-1} accessibilityLiveRegion="polite" style={styles.told}>
      {children}
    </View>
  );
}

function EndButton({
  label,
  icon,
  href,
  main = false,
  onPress,
}: {
  readonly label: string;
  readonly icon?: IconName;
  readonly href?: string | undefined;
  readonly main?: boolean;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onDark');
  const tint = main ? universe.ink : universe.paper;
  return (
    <PressScale
      row
      {...focus.props}
      {...(href === undefined
        ? { accessibilityRole: 'button' as const, onPress }
        : { ...linkSemantics(true), ...linkPress({ href, onNavigate: onPress }) })}
      accessibilityLabel={label}
      style={[styles.button, main ? styles.main : null, focus.style]}
    >
      {icon === undefined ? null : <Icon name={icon} size={18} color={tint} />}
      <Text variant="ui" color={tint} align="center">
        {label}
      </Text>
    </PressScale>
  );
}

const QUIET = 'rgba(255,253,242,0.8)';

const styles = StyleSheet.create({
  card: {
    gap: spacing[2],
    padding: 18,
    borderRadius: radius.panel,
    backgroundColor: universe.ink,
    boxShadow: '0px 0px 0px 1px rgba(255,253,242,0.16)',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing['1.5'] },
  grows: { flex: 1 },
  label: { textTransform: 'uppercase' },
  told: { gap: spacing[3] },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: universe.paper,
  },
  main: { backgroundColor: universe.paper, boxShadow: '0px 3px 0px 0px rgba(0,0,0,0.28)' },
});
