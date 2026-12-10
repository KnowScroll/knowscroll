import { readGalaxyParams } from './galaxy-gallery-params';

describe('what the galaxy gallery reads from its address', () => {
  it('opens at the galaxy stop, playing, at the proposed scale, by default', () => {
    expect(readGalaxyParams({})).toEqual({
      stop: 'galaxy',
      star: null,
      scale: 'a',
      t: null,
      turn: 0,
      card: false,
      gl: true,
      readout: false,
      flight: null,
    });
  });

  it('reads every choice', () => {
    expect(
      readGalaxyParams({
        stop: 'star',
        star: 'Attention',
        scale: 'b',
        t: '4.5',
        turn: '-0.8',
        card: '1',
        gl: '0',
        readout: '1',
      }),
    ).toEqual({
      stop: 'star',
      star: 'Attention',
      scale: 'b',
      t: 4.5,
      turn: -0.8,
      card: true,
      gl: false,
      readout: true,
      flight: null,
    });
  });

  it('reads a still part way through a flight, held between 0 and 1', () => {
    expect(readGalaxyParams({ from: 'star:Training', q: '0.4' }).flight).toEqual({
      from: 'star',
      star: 'Training',
      q: 0.4,
    });
    expect(readGalaxyParams({ from: 'cluster', q: '3' }).flight).toEqual({ from: 'cluster', star: null, q: 1 });
    expect(readGalaxyParams({ from: 'cluster' }).flight).toBeNull();
    expect(readGalaxyParams({ from: 'void', q: '0.5' }).flight).toBeNull();
  });

  it('falls back on anything it does not know', () => {
    const read = readGalaxyParams({ stop: 'nebula', scale: 'z', t: 'soon', turn: '', star: '' });
    expect(read.stop).toBe('galaxy');
    expect(read.scale).toBe('a');
    expect(read.t).toBeNull();
    expect(read.turn).toBe(0);
    expect(read.star).toBeNull();
  });

  it('takes the first of a name given twice', () => {
    expect(readGalaxyParams({ stop: ['heart', 'cluster'] }).stop).toBe('heart');
  });
});
