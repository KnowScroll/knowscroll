import { describe, expect, it } from 'vitest';
import {
  PURGE_EXPIRED_COMPOSER_BUFFER,
  READ_COMPOSER_BUFFER,
  RELEASE_COMPOSER_BUFFER,
  REQUEST_BUFFER_PREPARATION,
} from '../../composer/public.js';
import { LOCK_REGION_ENCOUNTER_CANDIDATES, READ_REGION_ENCOUNTER_CANDIDATES } from '../../content/public.js';
import { READ_ACTIVITY_STATISTICS } from '../../evidence/public.js';
import { READ_OWN_REGION_CONSTRAINT } from '../../geography/public.js';
import type { NavigationPorts } from '../application/navigation-ports.js';
import { NAVIGATION_PORTS, navigationProviders } from './navigation-providers.js';

// The compiler cannot check that an `inject` list and its factory's parameters are in the same order. This does.

const region = {
  readRegionConstraint: READ_OWN_REGION_CONSTRAINT,
  readRegionCandidates: READ_REGION_ENCOUNTER_CANDIDATES,
  lockRegionCandidates: LOCK_REGION_ENCOUNTER_CANDIDATES,
  readTopicStatistics: READ_ACTIVITY_STATISTICS,
};
const buffers = {
  read: READ_COMPOSER_BUFFER,
  release: RELEASE_COMPOSER_BUFFER,
  purgeExpired: PURGE_EXPIRED_COMPOSER_BUFFER,
  requestPreparation: REQUEST_BUFFER_PREPARATION,
};
const EFFECTS = Symbol('test.recordingEffects');
const effects = Object.fromEntries(
  ['applyChannels', 'startSession', 'enqueueActivity', 'enqueueActionEvidence'].map((name) => [name, () => undefined]),
);

/** One stand-in per token, so a port shows which token it was given. */
function build(options: Parameters<typeof navigationProviders>[1], recordingEffects: unknown = effects) {
  const providers = navigationProviders({ withPersonalScope: Symbol('scope'), enqueueJob: Symbol('enqueue') }, options);
  const values = new Map<symbol, unknown>([[EFFECTS, recordingEffects]]);
  const resolve = (token: symbol): unknown => {
    if (values.has(token)) return values.get(token);
    const provider = providers.find((candidate) => candidate.provide === token);
    const value = provider
      ? (provider.useFactory as (...args: unknown[]) => unknown)(...provider.inject.map(resolve))
      : Object.assign(() => undefined, { token });
    values.set(token, value);
    return value;
  };
  return resolve(NAVIGATION_PORTS) as NavigationPorts;
}

const given = (port: unknown) => (port as { token?: symbol }).token;

describe('what each navigation option puts behind the ports', () => {
  const combinations = [false, true].flatMap((withRegion) =>
    [false, true].flatMap((withBuffers) =>
      [false, true].map((recording) => ({ region: withRegion, buffers: withBuffers, recording })),
    ),
  );

  it.each(combinations)('region $region, buffers $buffers, recording $recording', async (option) => {
    const ports = build({
      region: option.region,
      buffers: option.buffers,
      ...(option.recording ? { recordingEffects: EFFECTS } : {}),
    });
    if (option.region) {
      for (const [port, token] of Object.entries(region)) expect(given(ports[port as keyof typeof region])).toBe(token);
    } else {
      await expect(ports.readRegionConstraint({} as never, {} as never)).resolves.toEqual({ kind: 'refused' });
      await expect(ports.readRegionCandidates({} as never, {} as never)).resolves.toEqual({ kind: 'unsupported' });
      await expect(ports.lockRegionCandidates({} as never, {} as never)).resolves.toBe(false);
      await expect(ports.readTopicStatistics({} as never, {} as never)).resolves.toEqual([]);
    }
    if (option.buffers) {
      expect(Object.keys(ports.buffers ?? {})).toEqual(Object.keys(buffers));
      for (const [port, token] of Object.entries(buffers))
        expect(given(ports.buffers?.[port as keyof typeof buffers])).toBe(token);
    } else expect(ports).not.toHaveProperty('buffers');
  });

  it('refuses to start when recording effects are asked for and are not there', () => {
    expect(() => build({ recordingEffects: EFFECTS }, {})).toThrow('EXPERIENCE_RECORDING_EFFECTS_REQUIRED');
  });
});
