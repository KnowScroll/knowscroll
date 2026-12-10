import { render, screen } from '@testing-library/react-native';
import type { Picture } from '@knowscroll/scroll-model';
import { DisplayProvider } from '../../display/display';
import { LiveProgramsProvider } from './live/live-programs';
import { PictureDrawing, styledPlateOf, type PictureDrawingProps } from './picture-figure';

const flow: Picture = {
  id: 'road',
  kind: 'flow',
  title: 'A road',
  caption: 'No sign, no gate',
  steps: [
    { id: 'a', label: 'First' },
    { id: 'b', label: 'Second' },
    { id: 'c', label: 'Third' },
  ],
};

async function draw(props: Partial<PictureDrawingProps>) {
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <PictureDrawing picture={flow} state={{}} reducedMotion {...props} />
    </DisplayProvider>,
  );
}

describe('the box a picture is drawn in (room)', () => {
  it("is the box today's renderer is drawn in when no style is asked for, whatever room a styled drawing would have", async () => {
    await draw({ room: { height: 240, most: 520 } });
    expect(screen.getByTestId('picture-box')).toHaveStyle({ height: 240 });
    expect(screen.getByLabelText(/A road/)).toBeOnTheScreen();
  });

  it('is the same box when a style is asked for but the platform draws none (native): the renderer a reader has today', async () => {
    await draw({ room: { height: 240, most: 520 }, pictureStyle: 'ink' });
    expect(screen.getByTestId('picture-box')).toHaveStyle({ height: 240 });
  });

  it('gives the words at least that height, and lets them grow', async () => {
    await draw({ room: { height: 240, most: 520 }, textVersion: true });
    expect(screen.getByTestId('picture-box')).toHaveStyle({ minHeight: 240 });
    expect(screen.getByText(/A road/)).toBeOnTheScreen();
  });

  it('fills whatever box holds it when it is given no room (a cover)', async () => {
    await draw({});
    expect(screen.queryByTestId('picture-box')).not.toBeOnTheScreen();
    expect(screen.getByLabelText(/A road/)).toBeOnTheScreen();
  });
});

describe('what the engine has found of a picture', () => {
  it('is nothing for a picture the engine does not draw: no style, a style not ported, or the platform draws none', () => {
    expect(styledPlateOf(flow, undefined, 1)).toBeUndefined();
    expect(styledPlateOf(flow, 'chalk', 1)).toBeUndefined();
    expect(styledPlateOf(flow, 'ink', 1)).toBeUndefined();
  });
});

describe('a picture that has a live code program (#895)', () => {
  const program = { pictureId: 'road', program: 'kit.finish(300);', kitVersion: 'ink-sketch-r6.1', title: 'A road' };

  it('is drawn exactly as before where the platform has no frame (native): no frame, no live attribute, no fallback attribute', async () => {
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <LiveProgramsProvider programs={[program]}>
          <PictureDrawing
            picture={flow}
            state={{}}
            reducedMotion
            room={{ height: 240, most: 520 }}
            pictureStyle="ink"
          />
        </LiveProgramsProvider>
      </DisplayProvider>,
    );
    expect(screen.getByTestId('picture-box')).toHaveStyle({ height: 240 });
    expect(screen.getByLabelText(/A road/)).toBeOnTheScreen();
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn).not.toContain('live-fallback');
    expect(drawn).not.toContain('"live"');
    expect(screen.queryByTestId('live-now')).not.toBeOnTheScreen();
  });
});

describe('a picture of a kind added in #895', () => {
  const curve: Picture = {
    id: 'loss',
    kind: 'curve',
    title: 'Two step sizes',
    x: { label: 'Step size' },
    y: { label: 'Loss' },
    curves: [{ id: 'main', shape: 'bowl' }],
    items: [
      { id: 'small', label: 'Too small', at: 1 },
      { id: 'large', label: 'Too large', at: 9 },
    ],
    lines: [],
    reveal: 'all',
  };

  it('is drawn as a list, named by its text version, even when a style is asked for', async () => {
    await draw({ picture: curve, room: { height: 240, most: 520 }, pictureStyle: 'chalk' });
    expect(screen.getByTestId('picture-box')).toHaveStyle({ height: 240 });
    expect(screen.getByLabelText(/A curve of Loss against Step size, a bowl/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/A sketch, not to scale/)).toBeOnTheScreen();
  });

  it('gives its words under the text chip', async () => {
    await draw({ picture: curve, room: { height: 240, most: 520 }, textVersion: true });
    expect(screen.getByText(/Marked: Too small; Too large/)).toBeOnTheScreen();
  });
});
