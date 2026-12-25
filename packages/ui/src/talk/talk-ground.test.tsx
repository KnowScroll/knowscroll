import { renderOn } from '../test-support/render';
import { TalkGround } from './talk-ground';
import { TalkThemeProvider } from './talk-theme';

async function ground(name: 'sky' | 'daylight', width = 390) {
  const view = await renderOn(
    <TalkThemeProvider name={name}>
      <TalkGround />
    </TalkThemeProvider>,
    { width },
  );
  return { view, drawing: JSON.stringify(view.toJSON()) };
}

describe('TalkGround', () => {
  it.each(['sky', 'daylight'] as const)('%s is a picture: nobody can touch it and no reader hears it', async (name) => {
    const { view } = await ground(name);
    const picture = view.getByTestId('talk-ground', { includeHiddenElements: true });
    expect(picture).toHaveProp('aria-hidden', true);
    expect(picture).toHaveProp('pointerEvents', 'none');
  });

  it('draws the same stars every time, so going back to a chat doesn’t move them', async () => {
    expect((await ground('sky')).drawing).toBe((await ground('sky')).drawing);
  });

  it('paints one flat colour first, so nothing shows through before the picture is drawn', async () => {
    const { view } = await ground('daylight');
    expect(view.getByTestId('talk-ground', { includeHiddenElements: true })).toHaveStyle({
      backgroundColor: '#D8E5FF',
    });
  });

  it('can be the sky’s colours alone, for a narrow strip like the rail', async () => {
    const view = await renderOn(
      <TalkThemeProvider name="daylight">
        <TalkGround bare />
      </TalkThemeProvider>,
    );
    expect(view.queryAllByTestId('cloud', { includeHiddenElements: true })).toHaveLength(0);
    expect(view.queryByTestId('sun', { includeHiddenElements: true })).toBeNull();
    expect(await (await ground('daylight')).view.findByTestId('sun', { includeHiddenElements: true })).toBeTruthy();
  });

  it('spreads more clouds over a wide window than a phone', async () => {
    const clouds = async (width: number) =>
      (await ground('daylight', width)).view.getAllByTestId('cloud', { includeHiddenElements: true }).length;
    expect(await clouds(390)).toBe(4);
    expect(await clouds(1440)).toBe(6);
  });
});
