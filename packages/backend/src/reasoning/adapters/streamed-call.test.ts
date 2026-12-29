import { describe, expect, it } from 'vitest';
import { readScrollProductionOperatorConfig } from '../../infrastructure/config/index.js';
import { configuredStoryPort, dispatchStaleAfterSeconds } from './streamed-call.js';

const base = {
  KS_WORLD: 'dev',
  DATABASE_URL: 'postgres://ks_api:fixture-secret@127.0.0.1:5432/knowscroll_v2_dev',
  KS_REASONING_PROVIDER: 'minimax',
  MINIMAX_API_KEY: 'sk-cp-FIXTUREfixtureFIXTUREfixture0000',
};
const withStories = {
  ...base,
  KS_REASONING_STORY_REQUESTS_PER_DAY: '36',
  KS_REASONING_STORY_TOKENS_PER_DAY: '1200000',
};
const settingsOf = (env: Record<string, string>) => readScrollProductionOperatorConfig(env).reasoning;
const request = { system: 's', user: 'u', maxOutputTokens: 256 };

describe('the streamed calls of the steps that write a story (D-485, D-526)', () => {
  it('asks the provider for a stream', () => {
    const port = configuredStoryPort(settingsOf(withStories));
    const body = JSON.parse(new TextDecoder().decode(port?.encode(request))) as Record<string, unknown>;
    expect(body['stream']).toBe(true);
  });

  it('is not built without the steps’ cap or without MiniMax', () => {
    expect(configuredStoryPort(settingsOf(base))).toBeUndefined();
    const { KS_REASONING_PROVIDER: _provider, MINIMAX_API_KEY: _key, ...noProvider } = withStories;
    expect(configuredStoryPort(settingsOf(noProvider))).toBeUndefined();
  });

  it('keeps the orphan sweep behind the longest streamed call, and unchanged where nothing streams', () => {
    // 240 s default request deadline + 120 s.
    expect(dispatchStaleAfterSeconds(settingsOf(base))).toBe(360);
    // 900 s ceiling + 120 s: a streamed attempt still being read is never swept to `unknown` under the answer's feet.
    expect(dispatchStaleAfterSeconds(settingsOf(withStories))).toBe(1_020);
  });
});
