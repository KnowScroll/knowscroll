import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { NameFadeIn, type FadedNames } from './name-fade';

/** A name that has just come in is faint: the animation may already have taken a frame on a slow machine, so "faint" is under 0.001. */
const faint = (opacity: unknown): void => expect(opacity as number).toBeLessThan(0.001);
const opacityOfName = (): unknown => {
  for (let node = screen.getByText('Region').parent; node !== null; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style) as Record<string, unknown> | undefined;
    if (style !== undefined && 'opacity' in style) return style['opacity'];
  }
  throw new Error('no fading box');
};
const name = (faded: FadedNames, reducedMotion = false, id = 'r1') => (
  <NameFadeIn id={id} faded={faded} reducedMotion={reducedMotion}>
    <Text>Region</Text>
  </NameFadeIn>
);

describe('a region’s name coming in', () => {
  it('starts faint the first time it is drawn in a visit, and is noted as faded', async () => {
    const faded: FadedNames = new Set();
    await render(name(faded));
    faint(opacityOfName());
    expect(faded.has('r1')).toBe(true);
  });

  it('is whole at once when the placer drops it and draws it again in the same visit', async () => {
    const faded: FadedNames = new Set();
    await render(name(faded));
    await screen.unmount();
    await render(name(faded));
    expect(opacityOfName()).toBe(1);
  });

  it('fades another name of the same visit, and the same name again in a new visit', async () => {
    const faded: FadedNames = new Set(['r1']);
    await render(name(faded, false, 'r2'));
    faint(opacityOfName());
    await screen.unmount();
    await render(name(new Set()));
    faint(opacityOfName());
  });

  it('is there at once under reduced motion', async () => {
    await render(name(new Set(), true));
    expect(opacityOfName()).toBe(1);
  });
});
