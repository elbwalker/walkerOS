import type { Flow } from '@walkeros/core';
import { collectKnownSecrets, secretNames } from '../known-secrets.js';

function flowWith(...refs: string[]): Flow.Json {
  return {
    version: 4,
    flows: {
      default: {
        config: { platform: 'server' },
        destinations: {
          api: {
            package: '@walkeros/server-destination-api',
            config: { settings: { keys: refs, nested: { key: refs[0] } } },
          },
        },
      },
    },
  };
}

describe('collectKnownSecrets', () => {
  it('returns the value of each referenced secret', () => {
    expect(
      collectKnownSecrets(flowWith('$secret.GCP_SA'), { GCP_SA: 'value-123' }),
    ).toEqual(['value-123']);
  });

  it('ignores unset and empty names and unreferenced env values', () => {
    expect(
      collectKnownSecrets(
        flowWith('$secret.GCP_SA', '$secret.UNSET', '$secret.EMPTY'),
        { GCP_SA: 'value-123', EMPTY: '', OTHER: 'not-referenced' },
      ),
    ).toEqual(['value-123']);
  });

  it('only counts whole-value references', () => {
    expect(
      collectKnownSecrets(flowWith('prefix $secret.GCP_SA'), {
        GCP_SA: 'value-123',
      }),
    ).toEqual([]);
  });
});

describe('secretNames', () => {
  it('names each secret the flow references as a whole value, once', () => {
    expect(
      secretNames(
        flowWith('$secret.GA4_API_SECRET', '$secret.GCP_SA', 'x $secret.NOT'),
      ),
    ).toEqual(['GA4_API_SECRET', 'GCP_SA']);
  });
});
