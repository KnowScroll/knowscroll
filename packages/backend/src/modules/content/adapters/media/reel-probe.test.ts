import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { probeReel as probeWith } from './reel-probe.js';

/** CI and the servers have it in /usr/bin, a Mac where Homebrew puts it. */
const ffprobePath = ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) =>
  existsSync(path),
);
const probeReel = (path: string) => probeWith(path, ffprobePath);

// Allow the existing 30s generation + 15s probe budgets and fixture I/O under one suite watchdog.
describe('staged MP4 conformance (generated CI fixture, no provider)', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'ks-probe-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  async function generate(
    name: string,
    size = '144x256',
    seconds = '20',
    codec = 'libx264',
    faststart = true,
    rate = '24',
  ) {
    const path = join(root, `${name}.mp4`);
    await promisify(execFile)(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=navy:s=${size}:r=${rate}:d=${seconds}`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=440:sample_rate=48000:duration=${seconds}`,
        '-c:v',
        codec,
        ...(codec === 'libx264' ? ['-preset', 'ultrafast'] : []),
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ar',
        '48000',
        '-ac',
        '2',
        ...(faststart ? ['-movflags', '+faststart'] : []),
        '-shortest',
        path,
      ],
      { timeout: 30000, maxBuffer: 131072 },
    );
    return path;
  }
  it('accepts H264/AAC stereo 24fps 48kHz faststart portrait', async () => {
    expect(await probeReel(await generate('valid'))).toMatchObject({
      durationMs: 20000,
      width: 144,
      height: 256,
      faststart: true,
    });
  });
  it('accepts 30 fps and records the measured rate (D-468)', async () => {
    expect(await probeReel(await generate('thirty', '144x256', '20', 'libx264', true, '30'))).toMatchObject({
      v: 1,
      fps: 30,
    });
  });
  it('accepts a rate within 0.01 of 30, as a real cutroom-v2 cut reports it, and returns the measured rate', async () => {
    // 10882560/362747 = 30.0004: ffmpeg writes the frame rate as the rational it is given.
    expect(
      await probeReel(await generate('thirty-ish', '144x256', '20', 'libx264', true, '10882560/362747')),
    ).toMatchObject({
      fps: 30,
    });
  });
  it('still reports 24 for a 24 fps clip', async () => {
    expect(await probeReel(await generate('twenty-four'))).toMatchObject({ fps: 24 });
  });
  it('refuses 25 fps', async () => {
    await expect(probeReel(await generate('twenty-five', '144x256', '20', 'libx264', true, '25'))).rejects.toThrow(
      'media_profile_refused',
    );
  });
  it('accepts 30.009 fps and refuses 30.02 and 23.98, the edges of the 0.01 tolerance', async () => {
    expect(await probeReel(await generate('edge-in', '144x256', '20', 'libx264', true, '30009/1000'))).toMatchObject({
      fps: 30.009,
    });
    for (const [name, rate] of [
      ['edge-high', '3002/100'],
      ['edge-low', '2398/100'],
    ] as const)
      await expect(probeReel(await generate(name, '144x256', '20', 'libx264', true, rate))).rejects.toThrow(
        'media_profile_refused',
      );
  });
  it('accepts a Reel up to 120 s and refuses one over it (D-486)', async () => {
    expect((await probeReel(await generate('long-ok', '144x256', '100'))).durationMs).toBeGreaterThan(60000);
    await expect(probeReel(await generate('too-long', '144x256', '121'))).rejects.toThrow('media_profile_refused');
  });
  it.each([
    ['wrong-aspect', '256x144', '20', 'libx264', true],
    ['short', '144x256', '2', 'libx264', true],
    ['wrong-codec', '144x256', '20', 'mpeg4', true],
    ['late-moov', '144x256', '20', 'libx264', false],
  ] as const)('refuses %s', async (name, size, seconds, codec, faststart) => {
    await expect(probeReel(await generate(name, size, seconds, codec, faststart))).rejects.toThrow();
  });
}, 60000);
