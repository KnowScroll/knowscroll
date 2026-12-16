import { act, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { asha, at, devi, kenji, meera, one, part, places, ravi, standingOf, three } from './thread-test-people';
import { WorldCluster, type WorldClusterProps } from './world-cluster';

const hidden = { includeHiddenElements: true };
const cluster = (props: Partial<WorldClusterProps> = {}) => (
  <WorldCluster standing={standingOf(three, places)} places={places} others={[ravi, meera]} middle={54} {...props} />
);
const side = (name: 'before' | 'middle' | 'after') => screen.queryByTestId(`world-${name}`, hidden);
const facesOn = (name: 'before' | 'middle' | 'after') =>
  within(side(name)!)
    .queryAllByTestId(/^face-/, hidden)
    .map((face) => String(face.props['testID']).slice('face-'.length));

describe('the worlds over a thread’s name (D-509)', () => {
  it('has the part before yours, yours, and the next one, with the friends who are there', async () => {
    await render(cluster());
    expect(within(side('before')!).getByTestId(`world-${three[0]!.assetId}`, hidden)).toBeTruthy();
    expect(within(side('middle')!).getByTestId(`world-${three[1]!.assetId}`, hidden)).toBeTruthy();
    expect(within(side('after')!).getByTestId(`world-${three[2]!.assetId}`, hidden)).toBeTruthy();
    expect([facesOn('before'), facesOn('middle'), facesOn('after')]).toEqual([[meera.personId], [ravi.personId], []]);
  });

  it('never shows your own face: your part is the one with the ring', async () => {
    await render(cluster());
    expect(screen.queryByTestId(`face-${asha.personId}`, hidden)).toBeNull();
    expect(screen.getAllByTestId('world-here', hidden)).toHaveLength(1);
    expect(within(side('middle')!).getByTestId('world-here', hidden)).toBeTruthy();
  });

  it('checks what you finished, and nothing else', async () => {
    await render(cluster());
    expect(screen.getAllByTestId('world-done', hidden)).toHaveLength(1);
    expect(within(side('before')!).getByTestId('world-done', hidden)).toBeTruthy();
  });

  it('leaves a side without a part empty', async () => {
    const first = [at(asha, 1)];
    const view = await render(cluster({ standing: standingOf(three, first), places: first }));
    expect([side('before'), side('after')].map((world) => world === null)).toEqual([true, false]);
    const last = [at(asha, 3, 'finished')];
    await view.rerender(cluster({ standing: standingOf(three, last), places: last }));
    expect([side('before'), side('after')].map((world) => world === null)).toEqual([false, true]);
  });

  it('counts the faces that do not fit', async () => {
    const four = [at(asha, 1, 'finished'), ...[ravi, meera, kenji, devi].map((who) => at(who, 2))];
    await render(cluster({ standing: standingOf(three, four), places: four }));
    expect(facesOn('middle')).toEqual([ravi.personId, meera.personId]);
    expect(within(side('middle')!).getByText('+2', hidden)).toBeTruthy();
  });

  it('has one world with the others on it, in a thread about one thing', async () => {
    const alone = one();
    await render(cluster({ standing: standingOf([alone]), places: [], others: [ravi] }));
    expect([side('before'), side('after')]).toEqual([null, null]);
    expect(facesOn('middle')).toEqual([ravi.personId]);
  });

  it('gives a part that is gone its number', async () => {
    const gone = [part(1, { state: 'unavailable' }), part(2), part(3)];
    await render(cluster({ standing: standingOf(gone, places) }));
    expect(within(side('before')!).getByText('1', hidden)).toBeTruthy();
    expect(within(side('before')!).queryByTestId('painted-world', hidden)).toBeNull();
  });

  it('gives the yellow ring an edge where yellow alone would not show', async () => {
    const edge = () =>
      (StyleSheet.flatten(screen.getByTestId('world-here', hidden).props['style'] as object) as ViewStyle).boxShadow;
    const view = await render(cluster());
    expect(edge()).toBeUndefined();
    await view.rerender(cluster({ paper: true }));
    expect(edge()).toBeDefined();
    await view.rerender(<TalkThemeProvider name="daylight">{cluster()}</TalkThemeProvider>);
    expect(edge()).toBeDefined();
  });

  it('is a picture only: a screen reader passes over it', async () => {
    await render(cluster());
    expect(screen.queryByTestId('world-cluster')).toBeNull();
  });
});

describe('what moves when somebody’s part changes (D-509)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const moving = (props: Partial<WorldClusterProps>, reducedMotion = false) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>{cluster(props)}</DisplayProvider>
  );
  const pass = async (time: number) => {
    for (let spent = 0; spent < time; spent += 50) await act(() => jest.advanceTimersByTime(50));
  };
  const hop = () => screen.queryByTestId(`hop-${ravi.personId}`, hidden);
  const moved = [places[0]!, at(ravi, 3), places[2]!];

  it('lets the face of a friend hop from their old world to the new one, and lands it there', async () => {
    const view = await render(moving({}));
    expect(hop()).toBeNull();
    await view.rerender(moving({ places: moved }));
    expect(hop()).toBeTruthy();
    expect([facesOn('middle'), facesOn('after')]).toEqual([[], []]);
    await pass(700);
    expect(hop()).toBeNull();
    expect(facesOn('after')).toEqual([ravi.personId]);
  });

  it('is calm about places that were only read again', async () => {
    const view = await render(moving({}));
    await view.rerender(moving({ places: places.map((place) => ({ ...place })) }));
    expect(hop()).toBeNull();
    expect(facesOn('middle')).toEqual([ravi.personId]);
  });

  it('has a friend who is on no world here simply there, or gone', async () => {
    const first = [at(asha, 1), at(ravi, 3)];
    const view = await render(moving({ standing: standingOf(three, first), places: first }));
    const now = [at(asha, 1), at(ravi, 2)];
    await view.rerender(moving({ standing: standingOf(three, now), places: now }));
    expect(hop()).toBeNull();
    expect(facesOn('after')).toEqual([ravi.personId]);
  });

  it('keeps every world the same one when your part changes, and the faces on them', async () => {
    const view = await render(moving({}));
    const second = side('middle');
    const now = [at(asha, 2, 'finished'), ...places.slice(1)];
    await view.rerender(moving({ standing: standingOf(three, now), places: now }));
    await pass(700);
    expect(within(side('before')!).getByTestId(`world-${three[1]!.assetId}`, hidden)).toBeTruthy();
    expect(second).not.toBeNull();
    expect(within(side('middle')!).getByTestId(`world-${three[2]!.assetId}`, hidden)).toBeTruthy();
    expect(within(side('middle')!).getByTestId('world-here', hidden)).toBeTruthy();
    expect(within(side('before')!).getByTestId('world-done', hidden)).toBeTruthy();
    expect(facesOn('before')).toEqual([ravi.personId]);
    expect(hop()).toBeNull();
  });
});
