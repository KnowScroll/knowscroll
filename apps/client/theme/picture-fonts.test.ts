import { loadAsync } from 'expo-font';
import { setLivePictureFontSource, setPictureFontLoader, type PictureFontFamily } from '@knowscroll/ui';
import { registerPictureFonts } from './picture-fonts';

jest.mock('expo-font', () => ({ loadAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@knowscroll/ui', () => ({ setPictureFontLoader: jest.fn(), setLivePictureFontSource: jest.fn() }));

/** The weights each family of the picture styles is registered at: what the styles' font strings ask for must be in them. */
const WEIGHTS: Record<PictureFontFamily, readonly (number | string)[]> = {
  'Source Serif 4': ['200 900'],
  'Patrick Hand': [400],
  'Barlow Condensed': [500, 600],
  Schoolbell: [400],
  'Bricolage Grotesque': ['200 800'],
  'Old Standard TT': [400, 700],
  Nunito: ['500 800'],
  Fredoka: ['400 700'],
  'Edu SA Beginner': ['400 700'],
};

describe('the loader of the picture styles fonts', () => {
  it('is registered once and loads nothing until a picture asks', () => {
    registerPictureFonts();
    expect(setPictureFontLoader).toHaveBeenCalledTimes(1);
    expect(loadAsync).not.toHaveBeenCalled();
  });

  it('brings in each family under its own name, from bundled files, at the weights the styles draw with', async () => {
    registerPictureFonts();
    const load = jest.mocked(setPictureFontLoader).mock.calls.at(-1)?.[0];
    if (load === undefined) throw new Error('no loader was registered');
    for (const [family, weights] of Object.entries(WEIGHTS)) {
      jest.mocked(loadAsync).mockClear();
      await load(family as PictureFontFamily);
      expect(loadAsync).toHaveBeenCalledTimes(1);
      const [definitions] = jest.mocked(loadAsync).mock.calls[0] ?? [];
      const only = Array.isArray(definitions) ? definitions : [];
      expect(only).toHaveLength(1);
      expect(only[0]?.fontFamily).toBe(family);
      const faces = only[0]?.fontDefinitions ?? [];
      expect(faces.map((face) => face.weight)).toEqual(weights);
      // a bundled file is a Metro asset id
      for (const face of faces) expect(face.path).toBeDefined();
    }
  });

  it('also registers the source of the live pictures’ fonts, which reads nothing where there is no page', async () => {
    registerPictureFonts();
    const source = jest.mocked(setLivePictureFontSource).mock.calls.at(-1)?.[0];
    if (source === undefined) throw new Error('no source was registered');
    jest.mocked(loadAsync).mockClear();
    // Jest's native project has no document: nothing is loaded and nothing is sent.
    expect(await source()).toEqual([]);
    expect(loadAsync).not.toHaveBeenCalled();
  });
});
