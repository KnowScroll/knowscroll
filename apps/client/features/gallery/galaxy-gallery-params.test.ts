import { readGalaxyParams } from './galaxy-gallery-params';

describe('what the galaxy gallery reads from its address', () => {
  it('opens at the galaxy stop, playing, at the kept scale, by default', () => {
    expect(readGalaxyParams({})).toEqual({
      at: { stop: 'galaxy', star: null, planet: null },
      scale: 'a',
      t: null,
      turn: 0,
      card: false,
      gl: true,
      readout: false,
      from: null,
      q: null,
      film: false,
      again: false,
    });
  });

  it('reads every choice', () => {
    expect(
      readGalaxyParams({
        stop: 'ground',
        star: 'Attention',
        planet: 'Self-attention',
        scale: 'b',
        t: '4.5',
        turn: '-0.8',
        card: '1',
        gl: '0',
        readout: '1',
        from: 'star:Training',
        q: '0.4',
        film: '1',
        again: '1',
      }),
    ).toEqual({
      at: { stop: 'ground', star: 'Attention', planet: 'Self-attention' },
      scale: 'b',
      t: 4.5,
      turn: -0.8,
      card: true,
      gl: false,
      readout: true,
      from: { stop: 'star', star: 'Training', planet: null },
      q: 0.4,
      film: true,
      again: true,
    });
  });

  it('reads where a flight leaves from, down to a planet, and holds q between 0 and 1', () => {
    expect(readGalaxyParams({ from: 'planet:Attention:Self-attention' }).from).toEqual({
      stop: 'planet',
      star: 'Attention',
      planet: 'Self-attention',
    });
    expect(readGalaxyParams({ q: '3' }).q).toBe(1);
    expect(readGalaxyParams({ q: '-1' }).q).toBe(0);
    expect(readGalaxyParams({ from: 'void' }).from).toBeNull();
  });

  it('falls back on anything it does not know, and takes the first of a name given twice', () => {
    const read = readGalaxyParams({ stop: 'nebula', scale: 'z', t: 'soon', turn: '', star: '' });
    expect(read.at).toEqual({ stop: 'galaxy', star: null, planet: null });
    expect(read.scale).toBe('a');
    expect(read.t).toBeNull();
    expect(read.turn).toBe(0);
    expect(readGalaxyParams({ stop: ['heart', 'cluster'] }).at.stop).toBe('heart');
  });

  it('reads `hole` as the heart stop: the black hole is the hole stop of the fall', () => {
    expect(readGalaxyParams({ stop: 'hole' }).at.stop).toBe('heart');
    expect(readGalaxyParams({ stop: 'heart' }).at.stop).toBe('heart');
  });
});
