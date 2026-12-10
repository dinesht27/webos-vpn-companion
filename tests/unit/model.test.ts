import { describe, expect, it } from 'vitest';
import { createProfile, validateObservation, type Observation } from '../../packages/domain/src/model.js';

describe('domain model', () => {
  it('accepts a single-region profile with nonnegative integral revision', () => {
    expect(createProfile({ id: 'one', region: 'South India', desiredState: 'disconnected', revision: 0 }).revision).toBe(0);
    expect(() => createProfile({ id: 'one', region: 'North India', desiredState: 'connected', revision: -1 })).toThrow();
  });
  it('rejects stale revision and connected state without evidence', () => {
    const observation: Observation = { profileId: 'one', revision: 2, state: 'connected', gatewayHealth: 'healthy', tunnelProbeSucceeded: true, configuredRegion: 'South India', geolocationRegion: 'South India', databaseVersion: 'v1', databaseUpdatedAt: 100, observedAt: 200 };
    expect(validateObservation(observation, 2)).toBe(true);
    expect(validateObservation(observation, 3)).toBe(false);
    expect(validateObservation({ ...observation, geolocationRegion: null }, 2)).toBe(false);
    expect(validateObservation({ ...observation, databaseUpdatedAt: 0, observedAt: 7 * 86400_000 + 1 }, 2)).toBe(false);
  });
});
