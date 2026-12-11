import { livePictureFonts, setLivePictureFontSource, type LiveFontFace } from './live-fonts';

const face = (family: string): LiveFontFace => ({ family, weight: '400', data: new ArrayBuffer(4) });

afterEach(() => setLivePictureFontSource(undefined));

describe('the fonts a live picture is sent as bytes', () => {
  it('are none when the app registered no source: the frame draws with the pen’s fallback fonts', async () => {
    expect(await livePictureFonts()).toEqual([]);
  });

  it('come from the app’s source, once: the bytes do not change, so every frame is sent the same read', async () => {
    const source = jest.fn(() => Promise.resolve([face('Patrick Hand'), face('Source Serif 4')]));
    setLivePictureFontSource(source);
    const first = await livePictureFonts();
    const second = await livePictureFonts();
    expect(first.map((f) => f.family)).toEqual(['Patrick Hand', 'Source Serif 4']);
    expect(second).toBe(first);
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('are never a failure: a source that throws gives none, and the next frame asks again', async () => {
    const source = jest
      .fn<Promise<readonly LiveFontFace[]>, []>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([face('Patrick Hand')]);
    setLivePictureFontSource(source);
    expect(await livePictureFonts()).toEqual([]);
    expect((await livePictureFonts()).map((f) => f.family)).toEqual(['Patrick Hand']);
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('start again when the app registers another source', async () => {
    setLivePictureFontSource(() => Promise.resolve([face('Patrick Hand')]));
    await livePictureFonts();
    setLivePictureFontSource(() => Promise.resolve([face('Source Serif 4')]));
    expect((await livePictureFonts()).map((f) => f.family)).toEqual(['Source Serif 4']);
  });
});
