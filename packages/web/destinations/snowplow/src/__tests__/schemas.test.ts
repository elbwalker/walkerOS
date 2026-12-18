import { isObject } from '@walkeros/core';
import { mapping, settings, SettingsSchema } from '../schemas';
import { SCHEMAS } from '../types';

describe('schemas', () => {
  it('describes the rule settings the destination reads', () => {
    const properties = isObject(mapping.properties) ? mapping.properties : {};
    expect(Object.keys(properties).sort()).toEqual(
      ['context', 'data', 'snowplow', 'struct'].sort(),
    );
  });

  it('lists the browser context', () => {
    const contexts =
      isObject(settings.properties) && isObject(settings.properties.contexts)
        ? settings.properties.contexts.properties
        : undefined;
    expect(isObject(contexts) && Object.keys(contexts)).toContain('browser');
  });

  it('states the appId init falls back to', () => {
    const appId =
      isObject(settings.properties) && isObject(settings.properties.appId)
        ? settings.properties.appId.description
        : undefined;
    expect(appId).toMatch(/Default: walkerOS\./);
  });

  const control = {
    collectorUrl: 'https://collector.example.com',
    activityTracking: { minimumVisitLength: 30, heartbeatDelay: 10 },
    snowplow: { actionSchema: SCHEMAS.ACTION },
    contexts: { webPage: true, session: true, browser: true },
  };

  it('takes integer pings, the action schema and the tracker contexts', () => {
    expect(SettingsSchema.safeParse(control).success).toBe(true);
  });

  it.each([
    { activityTracking: { minimumVisitLength: 2.5, heartbeatDelay: 10 } },
    { activityTracking: { minimumVisitLength: 30, heartbeatDelay: 0.5 } },
    { snowplow: { unknownKey: 'x' } },
    { contexts: { unknownKey: true } },
  ])('refuses %j', (change) => {
    expect(SettingsSchema.safeParse({ ...control, ...change }).success).toBe(
      false,
    );
  });
});
