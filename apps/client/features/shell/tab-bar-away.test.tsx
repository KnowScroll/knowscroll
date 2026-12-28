import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useIsTabBarAway, useTabBarAway } from './tab-bar-away';

function Reader({ whole }: { readonly whole: boolean }) {
  useTabBarAway(whole);
  return null;
}
const Bar = () => <Text>{useIsTabBarAway() ? 'away' : 'there'}</Text>;

it('is away while any screen wants the whole phone, and comes back when the last one is gone', async () => {
  const tree = (first: boolean, second: boolean) => (
    <>
      <Bar />
      {first ? <Reader key="first" whole /> : null}
      <Reader key="second" whole={second} />
    </>
  );
  await render(tree(false, false));
  expect(screen.getByText('there')).toBeOnTheScreen();
  await screen.rerender(tree(true, true));
  expect(screen.getByText('away')).toBeOnTheScreen();
  await screen.rerender(tree(false, true));
  expect(screen.getByText('away')).toBeOnTheScreen();
  await screen.rerender(tree(false, false));
  expect(screen.getByText('there')).toBeOnTheScreen();
});
