import { describe, expect, it } from 'vitest';
import { ConfigurationError } from './environment.js';
import { readCutroomV2Config } from './cutroom-v2.js';

const secretUrl = 'postgres://ks_api:hunter2-very-secret@127.0.0.1:5432/knowscroll_v2_dev';
const token = 'Tok3n_for-tests-0123456789abcdefgh';
const inputs = {
  DATABASE_URL: secretUrl,
  KS_WORLD: 'dev',
  KS_MEDIA_ROOT: '/srv/knowscroll/dev/media-v2',
  KS_CUTROOM_V2_URL: 'http://127.0.0.1:8798',
  KS_CUTROOM_V2_TOKEN: token,
};

function problemsOf(env: Record<string, string | undefined>): readonly string[] {
  try {
    readCutroomV2Config(env);
  } catch (error) {
    if (error instanceof ConfigurationError) return error.problems;
    throw error;
  }
  throw new Error('expected a ConfigurationError');
}

describe('the cutroom2 operator commands’ configuration', () => {
  it('reads the world, the media folder, the loopback address and the token', () => {
    expect(readCutroomV2Config(inputs)).toMatchObject({
      world: 'dev',
      mediaRoot: '/srv/knowscroll/dev/media-v2',
      ffprobePath: '/usr/bin/ffprobe',
      origin: 'http://127.0.0.1:8798',
      token,
      publishUnapproved: false,
    });
  });

  it('reads the switch that publishes a cut the engine did not approve (D-517), off unless it is 1', () => {
    expect(readCutroomV2Config({ ...inputs, KS_REELS_PUBLISH_UNAPPROVED: '1' }).publishUnapproved).toBe(true);
    expect(readCutroomV2Config({ ...inputs, KS_REELS_PUBLISH_UNAPPROVED: '0' }).publishUnapproved).toBe(false);
    expect(problemsOf({ ...inputs, KS_REELS_PUBLISH_UNAPPROVED: 'yes' })).toEqual([
      expect.stringMatching(/^KS_REELS_PUBLISH_UNAPPROVED: /),
    ]);
  });

  it('refuses a live world, an address that is not plain loopback http, a short or odd token, and names no value', () => {
    expect(problemsOf({ ...inputs, KS_WORLD: 'live' })).toContain('KS_WORLD: operator_command_refused_in_this_world');
    for (const address of [
      'http://remote.example',
      'https://127.0.0.1',
      'http://user:secret@127.0.0.1',
      'http://127.0.0.1/path',
    ])
      expect(problemsOf({ ...inputs, KS_CUTROOM_V2_URL: address })).toEqual([
        expect.stringMatching(/^KS_CUTROOM_V2_URL: invalid_/),
      ]);
    for (const bad of ['short', `${token} with space`, 'x'.repeat(257)])
      expect(problemsOf({ ...inputs, KS_CUTROOM_V2_TOKEN: bad })).toEqual([
        expect.stringMatching(/^KS_CUTROOM_V2_TOKEN: invalid_/),
      ]);
    // The worker may run with neither setting; these commands refuse that, and one without the other.
    expect(problemsOf({ ...inputs, KS_CUTROOM_V2_URL: undefined, KS_CUTROOM_V2_TOKEN: undefined })).toEqual([
      expect.stringMatching(/^KS_CUTROOM_V2_URL: /),
      expect.stringMatching(/^KS_CUTROOM_V2_TOKEN: /),
    ]);
    const missing = problemsOf({ ...inputs, KS_CUTROOM_V2_URL: undefined }).join(' ');
    expect(missing).not.toContain(token);
    expect(missing).not.toContain('hunter2');
  });
});
