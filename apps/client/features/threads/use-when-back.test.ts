import { renderHook } from '@testing-library/react-native';
import { useWhenBack } from './use-when-back';

describe('a screen that is in front again', () => {
  it('says so each time another one was in front of it, and not when it opens', async () => {
    const first = jest.fn();
    const later = jest.fn();
    const { rerender } = await renderHook(
      ({ front, back }: { front: boolean; back: () => void }) => useWhenBack(front, back),
      { initialProps: { front: true, back: first } },
    );
    expect(first).not.toHaveBeenCalled();
    await rerender({ front: false, back: first });
    await rerender({ front: false, back: later });
    expect(later).not.toHaveBeenCalled();
    await rerender({ front: true, back: later });
    expect(later).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    await rerender({ front: true, back: first });
    expect(first).not.toHaveBeenCalled();
    await rerender({ front: false, back: first });
    await rerender({ front: true, back: first });
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('says it for a screen that opened behind another one', async () => {
    const back = jest.fn();
    const { rerender } = await renderHook(({ front }: { front: boolean }) => useWhenBack(front, back), {
      initialProps: { front: false },
    });
    await rerender({ front: true });
    expect(back).toHaveBeenCalledTimes(1);
  });
});
