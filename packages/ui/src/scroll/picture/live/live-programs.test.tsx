import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { LiveProgramsProvider, useLiveProgram } from './live-programs';

const program = (pictureId: string, code = 'kit.finish(300);') => ({
  pictureId,
  program: code,
  kitVersion: 'ink-sketch-r6.1',
});

function Asks({ pictureId }: { readonly pictureId: string }) {
  const found = useLiveProgram(pictureId);
  return <Text testID={`asks-${pictureId}`}>{found === undefined ? 'none' : found.program}</Text>;
}

describe('the live programs a picture asks for', () => {
  it('are found by the id of the picture they are for, and a picture with none gets none', async () => {
    await render(
      <LiveProgramsProvider programs={[program('orbit', 'A'), program('sky', 'B')]}>
        <Asks pictureId="orbit" />
        <Asks pictureId="sky" />
        <Asks pictureId="leans" />
      </LiveProgramsProvider>,
    );
    expect(screen.getByTestId('asks-orbit')).toHaveTextContent('A');
    expect(screen.getByTestId('asks-sky')).toHaveTextContent('B');
    expect(screen.getByTestId('asks-leans')).toHaveTextContent('none');
  });

  it('are nobody’s without a provider, with none sent, or with an empty list: every picture is drawn as always', async () => {
    await render(<Asks pictureId="orbit" />);
    expect(screen.getByTestId('asks-orbit')).toHaveTextContent('none');
    await render(
      <LiveProgramsProvider programs={undefined}>
        <Asks pictureId="orbit" />
      </LiveProgramsProvider>,
    );
    expect(screen.getAllByTestId('asks-orbit').at(-1)).toHaveTextContent('none');
    await render(
      <LiveProgramsProvider programs={[]}>
        <Asks pictureId="orbit" />
      </LiveProgramsProvider>,
    );
    expect(screen.getAllByTestId('asks-orbit').at(-1)).toHaveTextContent('none');
  });
});
